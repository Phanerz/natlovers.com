import {NextResponse} from "next/server";
import {asAdmin} from "@/lib/sales-api";
import {getSaleFormData} from "@/lib/sales";

export const dynamic = "force-dynamic";

// What the form for a new sale needs: the products, and the number the sale will get.
export function GET() {
  return asAdmin("Loading the sale form failed", async () => NextResponse.json(await getSaleFormData(), {headers: {"Cache-Control": "no-store"}}));
}
