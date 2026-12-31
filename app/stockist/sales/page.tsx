import Link from "next/link";
import {Filters} from "@/components/stockist/filters";
import {PaidSwitch, PressButton} from "@/components/stockist/forms";
import {DataTable, PageHead, Pager, Panel, Photo, RowLink, Totals, mainButton, quietButton, to} from "@/components/stockist/ui";
import {jakartaDate} from "@/lib/sale-shared";
import {searchSales, stockistOptions, type Params, type SalesLine} from "@/lib/stockist/read";
import {formatDay, rupiah} from "@/lib/stockist/shared";
import {signedOut} from "../page-guard";

export default async function SalesPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const [{rows, total, totals, page, from, to: until}, stockists] = await Promise.all([searchSales(params), stockistOptions()]);
  const today = jakartaDate();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const last = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
  const lastDay = new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5)), 0)).getUTCDate();
  const exported = new URLSearchParams({type: "sales", from, to: until});
  for (const name of ["q", "stockist", "paid"]) if (typeof params[name] === "string" && params[name]) exported.set(name, params[name] as string);
  return (
    <>
      <PageHead title="Sales" intro={`${formatDay(from)} to ${formatDay(until)}`}>
        <Link href={to("/stockist/sales/new")} className={mainButton}>Record a sale</Link>
        {total ? <a href={`/api/admin/stockist/export?${exported}`} className={quietButton}>Export</a> : null}
      </PageHead>
      <Filters
        periods={[
          {label: "This month", from: `${today.slice(0, 7)}-01`, to: today},
          {label: "Last month", from: `${last}-01`, to: `${last}-${lastDay}`},
          {label: String(year), from: `${year}-01-01`, to: today},
          {label: String(year - 1), from: `${year - 1}-01-01`, to: `${year - 1}-12-31`},
          {label: "All time", from: "2000-01-01", to: today}
        ]}
        filters={[
          {kind: "search", label: "Search product, code or order number"},
          {kind: "select", name: "stockist", label: "Stockist", options: [{value: "", label: "All stockists"}, ...stockists.map((row) => ({value: row.id, label: row.name}))]},
          {kind: "select", name: "paid", label: "Payment", options: [{value: "", label: "Paid and not paid"}, {value: "no", label: "Not paid"}, {value: "yes", label: "Paid"}]},
          {kind: "date", name: "from", label: "From", value: from},
          {kind: "date", name: "to", label: "To", value: until}
        ]}
      />
      <Panel>
        <Totals
          items={[
            [`Pieces in ${totals.orders.toLocaleString("en-GB")} ${totals.orders === 1 ? "order" : "orders"}`, totals.pieces.toLocaleString("en-GB")], ["Customers paid", rupiah(totals.net)], ["We receive", rupiah(totals.payout)], ["Not paid to us yet", rupiah(totals.unpaid)]
          ]}
        />
      </Panel>
      <Panel>
        <DataTable<SalesLine>
          rows={rows}
          empty="No sales in this period."
          columns={[
            {label: "Product", cell: (row) => <span className="flex items-start gap-3 sm:min-w-52"><Photo src={row.photo} /><span className="min-w-0">{row.productName}{row.sku ? <span className="block break-all text-xs font-normal text-forest-500">{row.sku}</span> : null}</span></span>},
            {label: "Date", nowrap: true, cell: (row) => <>{formatDay(row.soldOn)}{row.orderNumber ? <span className="block text-xs text-forest-500">{row.orderNumber}</span> : null}</>},
            {label: "Stockist", cell: (row) => row.stockistName},
            {label: "Pieces", right: true, cell: (row) => row.quantity},
            {label: "Customer paid", right: true, cell: (row) => rupiah(Number(row.netIdr))},
            {label: "We receive", right: true, cell: (row) => <span className="font-semibold">{rupiah(Number(row.payoutIdr))}</span>},
            {label: "Payment", cell: (row) => <PaidSwitch of={{saleId: row.saleId}} paid={row.paid} about={`${row.productName}, ${formatDay(row.soldOn)}`} />},
            {
              label: "Action",
              nowrap: true,
              cell: (row) => (row.billId ? <RowLink href={`/stockist/bills/${row.billId}`}>{row.billNumber}</RowLink> : <PressButton tone="danger" press={{do: "void", id: row.saleId}}>Cancel sale</PressButton>)
            }
          ]}
        />
        <Pager path="/stockist/sales" params={params} page={page} total={total} />
      </Panel>
    </>
  );
}
