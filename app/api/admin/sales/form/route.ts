import {NextResponse} from "next/server";
import {db} from "@/lib/db";
import {asAdmin} from "@/lib/sales-api";
import {getSaleFormData, nextNota} from "@/lib/sales";
import {parseDay} from "@/lib/stockist/shared";

export const dynamic = "force-dynamic";

// What the form for a new sale needs, or with ?on=2027-01-02 only the next nota number of that day.
export function GET(request: Request) {
  return asAdmin("Loading the sale form failed", async () => {
    const on = new URL(request.url).searchParams.get("on");
    const day = on ? parseDay(on) : null;
    if (on && !day) return NextResponse.json({error: "Pick a real date."}, {status: 400});
    return NextResponse.json(day ? {nota: await nextNota(db, day)} : await getSaleFormData(), {headers: {"Cache-Control": "no-store"}});
  });
}
