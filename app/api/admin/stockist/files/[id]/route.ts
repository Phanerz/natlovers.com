import {NextResponse} from "next/server";
import sharp from "sharp";
import {asAdmin} from "@/lib/sales-api";
import {getFile} from "@/lib/stockist/read";

export const dynamic = "force-dynamic";

// PDFs and pictures open in the browser; tables are downloaded, and so is anything with ?download.
// ?thumb gives a small picture for the documents page.
export function GET(request: Request, {params}: {params: Promise<{id: string}>}) {
  return asAdmin("Opening a stockist document failed", async () => {
    const file = await getFile((await params).id);
    if (!file) return NextResponse.json({error: "File not found."}, {status: 404});
    const query = new URL(request.url).searchParams;
    const isPicture = file.contentType.startsWith("image/");
    if (query.has("thumb") && isPicture) {
      const small = await sharp(file.data).rotate().resize(400, 300, {fit: "cover"}).webp({quality: 70}).toBuffer();
      return new Response(new Uint8Array(small), {headers: {"Content-Type": "image/webp", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"}});
    }
    const opens = !query.has("download") && (file.contentType === "application/pdf" || isPicture);
    return new Response(new Uint8Array(file.data), {
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `${opens ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  });
}
