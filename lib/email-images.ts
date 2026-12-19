// Product photos in emails. Mail clients show JPEG and PNG reliably but not WebP or AVIF, and Gmail
// blocks SVG and base64, so every photo is an absolute https link that serves JPEG or PNG. A JPEG or PNG
// original is linked directly. Anything else goes through /api/email-image, which returns a small
// cached JPEG.

const DIRECT = /\.(jpe?g|png)$/i;

// natlovers.com forwards to www.natlovers.com, so both count as the site.
export function isSiteHost(hostname: string, siteHostname: string): boolean {
  const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
  return bare(hostname) === bare(siteHostname);
}

// Fetches a photo from the shop's own hosts only. A forward is followed once, and only when it leads to
// another of those hosts, so this can never be pointed anywhere else.
export async function downloadImage(url: URL, siteHostname: string, timeoutMs: number): Promise<Buffer> {
  const maxBytes = 15 * 1024 * 1024;
  const signal = AbortSignal.timeout(timeoutMs);
  let target = url;
  for (let hop = 0; hop < 2; hop += 1) {
    if (!/^https?:$/.test(target.protocol) || !isAllowedImageHost(target.hostname, siteHostname)) throw new Error("Picture host not allowed");
    const response = await fetch(target, {signal, redirect: "manual"});
    const location = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
    if (location) {
      target = new URL(location, target);
      continue;
    }
    if (!response.ok || Number(response.headers.get("content-length") ?? 0) > maxBytes) throw new Error("Picture not available");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes) throw new Error("Picture too large");
    return bytes;
  }
  throw new Error("Picture forwarded too many times");
}

// Hosts the image route may fetch from. It is not an open proxy.
export function isAllowedImageHost(hostname: string, siteHostname: string): boolean {
  const host = hostname.toLowerCase();
  return isSiteHost(host, siteHostname) || host === "images.unsplash.com" || host.endsWith(".public.blob.vercel-storage.com");
}

// Turns a stored image address (a full https URL or a path on the site) into an absolute address.
function toAbsolute(src: string, baseUrl: string): string | null {
  const value = src.trim();
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return `${baseUrl.replace(/\/$/, "")}${value}`;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

// The address to put in an email's <img>, or null when the stored value is unusable.
export function emailImageUrl(src: string | null | undefined, baseUrl: string, width = 240): string | null {
  if (!src) return null;
  const absolute = toAbsolute(src, baseUrl);
  if (!absolute) return null;
  let pathname = "";
  try {
    pathname = new URL(absolute).pathname;
  } catch {
    return null;
  }
  if (DIRECT.test(pathname)) return absolute;
  return `${baseUrl.replace(/\/$/, "")}/api/email-image?src=${encodeURIComponent(absolute)}&w=${width}`;
}
