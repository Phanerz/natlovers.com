// Packs an email's pictures into the message, so the logo and the bag photo show even in mail apps that
// hold back pictures from the web. Anything that cannot be packed keeps its web address: a picture must
// never stop an email from being sent.
import {readFile} from "node:fs/promises";
import path from "node:path";
import {downloadImage, isSiteHost} from "@/lib/email-images";
import {logFailure} from "@/lib/safe-log";

export type EmbeddedImage = {filename: string; content: Buffer; contentType: string; contentId: string};

// The shop's own artwork, read from disk (next.config.ts ships these files with the server code).
async function artwork(pathname: string): Promise<Buffer | null> {
  const name = /^\/email\/([a-z0-9-]+\.png)$/.exec(pathname)?.[1];
  if (!name) return null;
  return readFile(path.join(process.cwd(), "public", "email", name)).catch(() => null);
}

async function pack(src: string, siteHostname: string, index: number): Promise<EmbeddedImage | null> {
  try {
    let url = new URL(src);
    const own = isSiteHost(url.hostname, siteHostname);
    const contentId = `natlovers-${index}`;
    if (own && url.pathname.startsWith("/email/")) {
      const content = (await artwork(url.pathname)) ?? (await downloadImage(url, siteHostname, 6000));
      return {filename: path.posix.basename(url.pathname), content, contentType: "image/png", contentId};
    }
    // A photo that goes through our converter is taken from its original instead.
    if (own && url.pathname === "/api/email-image") url = new URL(url.searchParams.get("src") ?? "");
    const {default: sharp} = await import("sharp");
    // Shown at 156px, so twice that stays sharp without making the email heavy.
    const content = await sharp(await downloadImage(url, siteHostname, 6000)).rotate().resize({width: 320, withoutEnlargement: true}).flatten({background: "#fbfaf6"}).jpeg({quality: 82, mozjpeg: true}).toBuffer();
    return {filename: `photo-${index}.jpg`, content, contentType: "image/jpeg", contentId};
  } catch (error) {
    logFailure("A picture could not be packed into an email", error);
    return null;
  }
}

export async function embedImages(html: string, siteUrl: string): Promise<{html: string; attachments: EmbeddedImage[]}> {
  const siteHostname = new URL(siteUrl).hostname;
  const sources = [...new Set([...html.matchAll(/<img\b[^>]*?\ssrc="(https?:[^"]+)"/g)].map((match) => match[1]))];
  const packed = await Promise.all(sources.map((src, index) => pack(src.replace(/&amp;/g, "&"), siteHostname, index + 1)));
  let out = html;
  packed.forEach((image, index) => {
    if (image) out = out.split(`src="${sources[index]}"`).join(`src="cid:${image.contentId}"`);
  });
  return {html: out, attachments: packed.filter((image): image is EmbeddedImage => image !== null)};
}
