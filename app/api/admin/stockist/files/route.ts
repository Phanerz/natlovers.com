import {NextResponse} from "next/server";
import {SaleInputError} from "@/lib/sales";
import {asAdmin} from "@/lib/sales-api";
import {MAX_FILE_BYTES} from "@/lib/stockist/shared";
import {addFile} from "@/lib/stockist/write";

// One file per request, because the hosting limits how large a request can be.
export function POST(request: Request) {
  return asAdmin("Saving a stockist document failed", async (adminEmail) => {
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new SaleInputError("No file was included.");
    if (file.size > MAX_FILE_BYTES) throw new SaleInputError("That file is over 4 MB.");
    const text = (name: string) => {
      const value = form?.get(name);
      return typeof value === "string" && value ? value : null;
    };
    const id = await addFile({name: file.name, bytes: Buffer.from(await file.arrayBuffer())}, {stockistId: text("stockistId"), deliveryId: text("deliveryId"), billId: text("billId"), folderId: text("folderId")}, adminEmail);
    return NextResponse.json({id}, {status: 201});
  });
}
