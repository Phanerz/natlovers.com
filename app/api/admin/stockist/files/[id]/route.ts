import {NextResponse} from "next/server";
import {asAdmin} from "@/lib/sales-api";
import {getFile} from "@/lib/stockist/read";

export const dynamic = "force-dynamic";

// PDFs and pictures open in the browser; tables are downloaded.
export function GET(_request: Request, {params}: {params: Promise<{id: string}>}) {
  return asAdmin("Opening a stockist document failed", async () => {
    const file = await getFile((await params).id);
    if (!file) return NextResponse.json({error: "File not found."}, {status: 404});
    const opens = file.contentType === "application/pdf" || file.contentType.startsWith("image/");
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
