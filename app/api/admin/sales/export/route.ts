import {asAdmin} from "@/lib/sales-api";
import {exportSales} from "@/lib/sales";
import {jakartaDate} from "@/lib/sale-shared";
import {toCsv} from "@/lib/stockist/shared";

export const dynamic = "force-dynamic";

// The list on screen, with the same filters, as a table Excel opens.
export function GET(request: Request) {
  return asAdmin("Exporting sales failed", async () => {
    const params = new URL(request.url).searchParams;
    const rows = await exportSales({q: params.get("q"), side: params.get("side"), place: params.get("place"), period: params.get("period")});
    return new Response(toCsv(rows), {
      headers: {"Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="natlovers-sales-${jakartaDate()}.csv"`, "Cache-Control": "private, no-store"}
    });
  });
}
