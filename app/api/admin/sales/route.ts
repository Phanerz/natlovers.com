import {NextResponse} from "next/server";
import {asAdmin} from "@/lib/sales-api";
import {createManualSale, getSalesPageData} from "@/lib/sales";

export const dynamic = "force-dynamic";

export function GET() {
  return asAdmin("Loading sales failed", async () => NextResponse.json(await getSalesPageData(), {headers: {"Cache-Control": "no-store"}}));
}

export function POST(request: Request) {
  return asAdmin("Logging a sale failed", async (adminEmail) => {
    const sale = await createManualSale(await request.json().catch(() => null), adminEmail);
    return NextResponse.json({sale}, {status: 201});
  });
}
