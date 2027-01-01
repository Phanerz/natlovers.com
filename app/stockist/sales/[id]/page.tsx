import {notFound} from "next/navigation";
import {Money} from "@/components/money";
import {PressButton, SaleDetailsForm} from "@/components/stockist/forms";
import {DataTable, Facts, PageHead, Panel, Photo, RowLink} from "@/components/stockist/ui";
import {saleName} from "@/lib/sale-shared";
import {getStockistSale, one, type Params} from "@/lib/stockist/read";
import {dealTypeLabels, formatDay, type DealType} from "@/lib/stockist/shared";
import {signedOut} from "../../page-guard";

export default async function StockistSalePage({params, searchParams}: {params: Promise<{id: string}>; searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const [{id}, query] = await Promise.all([params, searchParams]);
  const sale = await getStockistSale(id);
  if (!sale) notFound();
  const missing = Number(one(query, "missing")) || 0;
  const isVoid = sale.status === "void";
  const closed = isVoid ? "This sale was cancelled." : sale.bill ? "It is on a bill. Cancel the bill first to cancel this sale." : sale.paid ? "It is marked as paid. Mark it as unpaid on the Sales page first to cancel this sale." : null;
  return (
    <>
      <PageHead title={`Sale ${saleName(sale)}`} back={{href: "/stockist/sales", label: "Sales"}} intro={`${sale.locationName}, ${formatDay(sale.soldOn)}${isVoid ? ". Cancelled" : ""}`} />
      {missing ? <p role="alert" className="card p-4 text-sm font-medium text-[#a4402b] sm:px-6">The sale is saved, but {missing === 1 ? "one proof file" : `${missing} proof files`} did not upload. Add {missing === 1 ? "it" : "them"} again below.</p> : null}
      <Panel title="Products">
        <DataTable
          rows={sale.lines}
          empty=""
          columns={[
            {label: "Product", cell: (row) => <span className="flex items-start gap-3 sm:min-w-52"><Photo src={row.photo} /><span className="min-w-0">{row.productName}{row.sku ? <span className="block break-all text-xs font-normal text-forest-500">{row.sku}</span> : null}</span></span>},
            {label: "Pieces", right: true, cell: (row) => row.quantity},
            {label: "Price each", right: true, cell: (row) => <Money idr={row.priceIdr} rate={row.rate} />},
            {label: "Discount", right: true, cell: (row) => [row.discPct ? `${row.discPct}%` : "", row.fixDiscIdr ? `Rp${row.fixDiscIdr.toLocaleString("en-GB")}` : ""].filter(Boolean).join(" + ") || "None"},
            {label: "Retail sales", right: true, cell: (row) => <Money idr={Number(row.netIdr)} rate={row.rate} />},
            {label: "Natlovers revenue", right: true, cell: (row) => <span className="font-semibold"><Money idr={Number(row.payoutIdr)} rate={row.rate} /></span>}
          ]}
        />
        <Facts
          items={[
            ["Arrangement", dealTypeLabels[sale.channel as DealType]],
            ["Payment from store", sale.paid ? `Paid${sale.paidOn ? `, ${formatDay(sale.paidOn)}` : ""}` : "Unpaid"],
            ["Bill", sale.bill ? <RowLink href={`/stockist/bills/${sale.bill.id}`}>{sale.bill.number}</RowLink> : null],
            ["Recorded by", sale.recordedByEmail]
          ]}
        />
        {closed ? <p className="text-sm text-forest-600">{closed}</p> : <PressButton tone="danger" press={{do: "void", id: sale.id}}>Cancel sale</PressButton>}
      </Panel>
      {isVoid ? null : <Panel title="Proof and Details"><SaleDetailsForm key={sale.id} sale={sale} /></Panel>}
      {sale.changes.length ? (
        <Panel title="Corrections">
          <ul className="space-y-3 text-sm text-forest-900">
            {sale.changes.map((change) => (
              <li key={change.id}>{change.text}<span className="block text-xs text-forest-500">{new Date(change.at).toLocaleString("en-GB", {timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short"})}{change.by ? `, ${change.by}` : ""}</span></li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}
