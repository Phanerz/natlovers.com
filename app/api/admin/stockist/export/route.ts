import {NextResponse} from "next/server";
import {jakartaDate} from "@/lib/sale-shared";
import {asAdmin} from "@/lib/sales-api";
import {allFiles, allSalesLines, getStock, getStockist} from "@/lib/stockist/read";
import {toCsv} from "@/lib/stockist/shared";

export const dynamic = "force-dynamic";

// The list on screen, with the same filters, as a table Excel opens.
export function GET(request: Request) {
  return asAdmin("Exporting a stockist table failed", async () => {
    const params = Object.fromEntries(new URL(request.url).searchParams);
    let rows: (string | number | null)[][];
    if (params.type === "sales") {
      rows = [
        ["Date", "No. SO", "SKU", "Product", "Location", "Kind", "Qty", "Tax (%)", "Harga Jual", "Gross Sales", "Disc (%)", "Fix Disc", "Net Sales", "Disc Mitra (%)", "Hak Mitra (%)", "Hak Mitra", "Disc Mitra", "Setelah Disc", "Bill"],
        ...(await allSalesLines(params)).map((line) => [
          line.soldOn, line.orderNumber, line.sku, line.productName, line.stockistName, line.channel === "beli_putus" ? "Beli putus" : "Consignment", line.quantity, line.taxPct, line.priceIdr, line.priceIdr * line.quantity,
          line.discPct, line.fixDiscIdr, Number(line.netIdr), line.partnerDiscPct, line.sharePct, line.shareIdr, line.partnerDiscIdr, Number(line.payoutIdr), line.billNumber
        ])
      ];
    } else if (params.type === "stock") {
      const stockist = await getStockist(params.stockist ?? "");
      if (!stockist) return NextResponse.json({error: "Stockist not found."}, {status: 404});
      rows = [["Stockist", "Code", "Product", "In stock", "Retail price"], ...(await getStock(stockist.id)).map((row) => [stockist.name, row.code, row.name, row.onHand, row.retailPriceIdr])];
    } else if (params.type === "documents") {
      rows = [["Uploaded", "Name", "Stockist", "Uploaded by"], ...(await allFiles(params)).map((row) => [row.createdAt.toLocaleString("sv-SE", {timeZone: "Asia/Jakarta"}), row.fileName, row.stockistName, row.uploadedByEmail])];
    } else {
      return NextResponse.json({error: "Nothing to export."}, {status: 400});
    }
    return new Response(toCsv(rows), {
      headers: {"Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="natlovers-${params.type}-${jakartaDate()}.csv"`, "Cache-Control": "private, no-store"}
    });
  });
}
