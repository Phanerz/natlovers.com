import {NextResponse} from "next/server";
import {asAdmin} from "@/lib/sales-api";
import {deleteSaleDocument, getSaleDocument} from "@/lib/sales";

type Params = {params: Promise<{id: string; documentId: string}>};

export const dynamic = "force-dynamic";

export function GET(_request: Request, {params}: Params) {
  return asAdmin("Opening a proof file failed", async () => {
    const {id, documentId} = await params;
    const document = await getSaleDocument(id, documentId);
    if (!document) return NextResponse.json({error: "File not found."}, {status: 404});
    return new Response(new Uint8Array(document.data), {
      headers: {
        "Content-Type": document.contentType,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(document.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  });
}

export function DELETE(_request: Request, {params}: Params) {
  return asAdmin("Removing a proof file failed", async (adminEmail) => {
    const {id, documentId} = await params;
    if (!(await deleteSaleDocument(id, documentId, adminEmail))) return NextResponse.json({error: "File not found."}, {status: 404});
    return NextResponse.json({ok: true});
  });
}
