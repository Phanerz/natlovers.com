import Link from "next/link";
import {Money, RateNote} from "@/components/money";
import {Filters, PeriodFilter} from "@/components/stockist/filters";
import {PaidSwitch} from "@/components/stockist/forms";
import {DataTable, Figures, ListPanel, PageHead, Pager, Photo, RowLink, mainButton, quietButton, to} from "@/components/stockist/ui";
import {currentRate} from "@/lib/rates";
import {jakartaDate} from "@/lib/sale-shared";
import {firstSaleDay, searchSales, stockistOptions, type Params, type SalesLine} from "@/lib/stockist/read";
import {formatDay} from "@/lib/stockist/shared";
import {listParams, signedOut} from "../page-guard";

export default async function SalesPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await listParams(searchParams);
  const [{rows, total, totals, page, from, to: until}, stockists, rate, first] = await Promise.all([searchSales(params), stockistOptions(), currentRate(), firstSaleDay()]);
  const exported = new URLSearchParams({type: "sales", from, to: until});
  for (const name of ["q", "stockist", "paid"]) if (typeof params[name] === "string" && params[name]) exported.set(name, params[name] as string);
  return (
    <>
      <PageHead title="Sales">
        <Link href={to("/stockist/sales/new")} className={mainButton}>Record sale</Link>
        {total ? <a href={`/api/admin/stockist/export?${exported}`} className={quietButton}>Export</a> : null}
      </PageHead>
      <PeriodFilter from={from} to={until} first={first} today={jakartaDate()} />
      <Figures
        items={[
          {label: "Natlovers revenue", value: <Money {...totals.payout} />, note: "After store commission"},
          {label: "Retail sales", value: <Money {...totals.net} />, note: "Before store commission"},
          {label: "Pieces sold", value: totals.pieces.toLocaleString("en-GB"), note: `${totals.orders.toLocaleString("en-GB")} ${totals.orders === 1 ? "order" : "orders"}`},
          {label: "Unpaid by stores", value: <Money {...totals.unpaid} />, note: totals.unpaid.idr ? "Payment outstanding" : "All orders paid"}
        ]}
      />
      <ListPanel
        filters={
          <Filters
            filters={[
              {kind: "tabs", name: "paid", label: "Payment", options: [{value: "", label: "All"}, {value: "no", label: "Unpaid"}, {value: "yes", label: "Paid"}]},
              {kind: "search", label: "Search product, code or number"},
              {kind: "select", name: "stockist", label: "Outlet", options: [{value: "", label: "All outlets"}, ...stockists.map((row) => ({value: row.id, label: row.name}))]}
            ]}
          />
        }
      >
        <DataTable<SalesLine>
          rows={rows}
          empty="No sales in this period."
          columns={[
            {label: "Product", cell: (row) => <span className="flex items-start gap-3 sm:min-w-52"><Photo src={row.photo} /><span className="min-w-0">{row.productName}{row.sku ? <span className="block break-all text-xs font-normal text-forest-500">{row.sku}</span> : null}</span></span>},
            {label: "Date", nowrap: true, cell: (row) => <>{formatDay(row.soldOn)}{row.number ? <span className="block text-xs text-forest-500">{row.number}</span> : null}{row.orderNumber ? <span className="block text-xs text-forest-500">{row.orderNumber}</span> : null}</>},
            {label: "Outlet", cell: (row) => row.stockistName},
            {label: "Pieces sold", right: true, cell: (row) => row.quantity},
            {label: "Retail sales", right: true, cell: (row) => <Money idr={Number(row.netIdr)} rate={row.rate} />},
            {label: "Natlovers revenue", right: true, cell: (row) => <span className="font-semibold"><Money idr={Number(row.payoutIdr)} rate={row.rate} /></span>},
            {label: "Payment from store", cell: (row) => <PaidSwitch of={{saleId: row.saleId}} paid={row.paid} about={`${row.productName}, ${formatDay(row.soldOn)}`} />},
            {
              label: "Details",
              nowrap: true,
              cell: (row) => <><RowLink href={`/stockist/sales/${row.saleId}`}>Open</RowLink><span className="block text-xs text-forest-500">{row.proofs ? `${row.proofs} proof ${row.proofs === 1 ? "file" : "files"}` : "No proof yet"}</span></>
            }
          ]}
        />
        <Pager path="/stockist/sales" params={params} page={page} total={total} />
        <RateNote rate={rate} />
      </ListPanel>
    </>
  );
}
