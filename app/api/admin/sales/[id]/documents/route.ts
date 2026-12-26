import {NextResponse} from "next/server";
import {asAdmin} from "@/lib/sales-api";
import {SaleInputError, addSaleDocument} from "@/lib/sales";
import {MAX_DOCUMENT_BYTES} from "@/lib/sale-shared";

// One proof file per request, because the hosting limits how large a request can be.
export function POST(request: Request, {params}: {params: Promise<{id: string}>}) {
  return asAdmin("Saving a proof file failed", async (adminEmail) => {
    const {id} = await params;
    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!(file instanceof File)) throw new SaleInputError("No file was included.");
    if (file.size > MAX_DOCUMENT_BYTES) throw new SaleInputError("That file is over 4 MB.");
    const document = await addSaleDocument(id, {name: file.name, bytes: Buffer.from(await file.arrayBuffer())}, formData?.get("kind"), adminEmail);
    return NextResponse.json({document}, {status: 201});
  });
}
