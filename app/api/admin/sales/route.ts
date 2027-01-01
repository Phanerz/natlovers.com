import {NextResponse} from "next/server";
import {asAdmin} from "@/lib/sales-api";
import {createManualSale, listSales} from "@/lib/sales";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return asAdmin("Loading sales failed", async () => {
    const params = new URL(request.url).searchParams;
    const whole = (name: string) => Math.trunc(Number(params.get(name))) || undefined;
    const data = await listSales({q: params.get("q"), side: params.get("side"), place: params.get("place"), period: params.get("period"), page: whole("page"), size: whole("size")});
    return NextResponse.json(data, {headers: {"Cache-Control": "no-store"}});
  });
}

export function POST(request: Request) {
  return asAdmin("Logging a sale failed", async (adminEmail) => {
    const sale = await createManualSale(await request.json().catch(() => null), adminEmail);
    return NextResponse.json({sale}, {status: 201});
  });
}
