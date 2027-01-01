import {NextResponse} from "next/server";
import {asAdmin} from "@/lib/sales-api";
import {updateManualSale, voidManualSale} from "@/lib/sales";

export function PATCH(request: Request, {params}: {params: Promise<{id: string}>}) {
  return asAdmin("Updating a sale failed", async (adminEmail) => {
    const {id} = await params;
    const body = await request.json().catch(() => null);
    const sale = body?.action === "void" ? await voidManualSale(id, adminEmail) : await updateManualSale(id, body, adminEmail);
    return NextResponse.json({sale});
  });
}
