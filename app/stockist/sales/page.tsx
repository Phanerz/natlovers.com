import Link from "next/link";
import {Filters} from "@/components/stockist/filters";
import {PressButton} from "@/components/stockist/forms";
import {DataTable, DealPill, PageHead, Pager, Panel, RowLink, Totals, mainButton, quietButton, to} from "@/components/stockist/ui";
import {jakartaDate} from "@/lib/sale-shared";
import {searchSales, stockistOptions, type Params, type SalesLine} from "@/lib/stockist/read";
import {formatDay, rupiah} from "@/lib/stockist/shared";
import {signedOut} from "../page-guard";

const amount = (value: number | null) => (value === null ? "" : rupiah(Number(value)));
const percent = (value: number | null) => (value === null ? "" : `${value}%`);

export default async function SalesPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const [{rows, total, totals, page, from, to: until}, stockists] = await Promise.all([searchSales(params), stockistOptions()]);
  const today = jakartaDate();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const last = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
  const lastDay = new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5)), 0)).getUTCDate();
  const groups = [...new Set(stockists.flatMap((row) => row.groupName ?? []))].sort();
  const exported = new URLSearchParams({type: "sales", from, to: until});
  for (const name of ["q", "group", "stockist", "channel", "state"]) if (typeof params[name] === "string" && params[name]) exported.set(name, params[name] as string);
  return (
    <>
      <PageHead title="Sales report" intro={`${formatDay(from)} to ${formatDay(until)}`}>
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
          {kind: "search", label: "Search product, SKU or No. SO"},
          ...(groups.length ? [{kind: "select" as const, name: "group", label: "Group", options: [{value: "", label: "All groups"}, ...groups.map((group) => ({value: group, label: group}))]}] : []),
          {kind: "select", name: "stockist", label: "Stockist", options: [{value: "", label: "All stockists"}, ...stockists.map((row) => ({value: row.id, label: row.name}))]},
          {kind: "select", name: "channel", label: "Arrangement", options: [{value: "", label: "Both kinds"}, {value: "consignment", label: "Consignment"}, {value: "beli_putus", label: "Beli putus"}]},
          {kind: "select", name: "state", label: "State", options: [{value: "", label: "Confirmed"}, {value: "void", label: "Void"}]},
          {kind: "date", name: "from", label: "From", value: from},
          {kind: "date", name: "to", label: "To", value: until}
        ]}
      />
      <Panel>
        <Totals
          items={[
            ["Orders", totals.orders.toLocaleString("en-GB")], ["Pieces", totals.pieces.toLocaleString("en-GB")], ["Gross sales", rupiah(totals.gross)], ["Net sales", rupiah(totals.net)],
            ["Hak Mitra", rupiah(totals.share)], ["Disc Mitra", rupiah(totals.partnerDisc)], ["Natlovers receives", rupiah(totals.payout)]
          ]}
        />
      </Panel>
      <Panel>
        <DataTable<SalesLine>
          rows={rows}
          empty="No sales in this period."
          columns={[
            {label: "Product", cell: (row) => <span className="block sm:min-w-44">{row.productName}{row.sku ? <span className="block break-all text-xs font-normal text-forest-500">{row.sku}</span> : null}</span>},
            {label: "Date", nowrap: true, cell: (row) => <>{formatDay(row.soldOn)}{row.orderNumber ? <span className="block text-xs text-forest-500">{row.orderNumber}</span> : null}</>},
            {label: "Location", cell: (row) => <>{row.stockistName}<span className="mt-1 block"><DealPill deal={row.channel} /></span></>},
            {label: "Qty", right: true, cell: (row) => row.quantity},
            {label: "Gross", right: true, cell: (row) => <>{rupiah(row.priceIdr * row.quantity)}{row.quantity > 1 ? <span className="block text-xs text-forest-500">{rupiah(row.priceIdr)} each</span> : null}</>},
            {label: "Net", right: true, cell: (row) => { const disc = [row.discPct ? `${row.discPct}%` : "", row.fixDiscIdr ? rupiah(row.fixDiscIdr) : ""].filter(Boolean).join(" + "); return <>{amount(row.netIdr)}{disc ? <span className="block text-xs text-forest-500">Disc {disc}</span> : null}</>; }},
            {label: "Hak Mitra", right: true, cell: (row) => (row.shareIdr === null ? "" : <>{amount(row.shareIdr)}<span className="block text-xs text-forest-500">{percent(row.sharePct)} after {percent(row.taxPct)} tax</span></>)},
            {label: "Disc Mitra", right: true, cell: (row) => (row.partnerDiscIdr ? <>{amount(row.partnerDiscIdr)}<span className="block text-xs text-forest-500">{percent(row.partnerDiscPct)}</span></> : "")},
            {label: "Receives", right: true, cell: (row) => <span className="font-semibold">{amount(row.payoutIdr)}</span>},
            {
              label: "Bill",
              nowrap: true,
              cell: (row) =>
                row.billId ? <RowLink href={`/stockist/bills/${row.billId}`}>{row.billNumber}</RowLink>
                : row.status === "void" ? "Void"
                : <span className="inline-flex flex-col items-end sm:items-start">{row.source === "import" ? <span className="text-forest-500">Past sale</span> : null}<PressButton tone="danger" press={{do: "void", id: row.saleId}}>Void</PressButton></span>
            }
          ]}
        />
        <Pager path="/stockist/sales" params={params} page={page} total={total} />
      </Panel>
    </>
  );
}
