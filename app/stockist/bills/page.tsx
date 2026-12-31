import {Money, RateNote} from "@/components/money";
import {Filters} from "@/components/stockist/filters";
import {PaidSwitch, PressButton} from "@/components/stockist/forms";
import {DataTable, Figures, ListPanel, PageHead, Pager, RowLink} from "@/components/stockist/ui";
import {currentRate} from "@/lib/rates";
import {one, paymentTotals, searchPayments, stockistOptions, type Params} from "@/lib/stockist/read";
import {formatDay, formatMonth} from "@/lib/stockist/shared";
import {listParams, signedOut} from "../page-guard";

const lastDay = (month: string) => `${month}-${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()}`;

export default async function PaymentsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await listParams(searchParams);
  const [{rows, total, page}, sums, stockists, rate] = await Promise.all([searchPayments(params), paymentTotals(one(params, "stockist")), stockistOptions(), currentRate()]);
  return (
    <>
      <PageHead title="Payments" intro="Monthly revenue owed by each store. Open a month to update individual orders." />
      <Figures
        items={[
          {label: "Unpaid by stores", value: <Money {...sums.unpaid} />, note: sums.open ? `${sums.open.toLocaleString("en-GB")} ${sums.open === 1 ? "order" : "orders"} outstanding` : "All orders paid"},
          {label: "Paid by stores", value: <Money {...sums.paid} />, note: `${(sums.orders - sums.open).toLocaleString("en-GB")} orders`},
          {label: "Total Natlovers revenue", value: <Money {...sums.all} />, note: `${sums.orders.toLocaleString("en-GB")} orders`}
        ]}
      />
      <ListPanel
        filters={
          <Filters
            filters={[
              {kind: "tabs", name: "paid", label: "Payment", options: [{value: "", label: "All"}, {value: "no", label: "Unpaid"}, {value: "yes", label: "Paid"}]},
              {kind: "select", name: "stockist", label: "Outlet", options: [{value: "", label: "All outlets"}, ...stockists.map((row) => ({value: row.id, label: row.name}))]}
            ]}
          />
        }
      >
        <DataTable
          rows={rows}
          empty="No payments in this view."
          columns={[
            {label: "Month", nowrap: true, cell: (row) => <RowLink href={`/stockist/sales?stockist=${row.stockistId}&from=${row.month}-01&to=${lastDay(row.month)}`}>{formatMonth(row.month)}</RowLink>},
            {label: "Outlet", cell: (row) => row.stockistName},
            {label: "Orders sold", right: true, cell: (row) => row.sales},
            {label: "Natlovers revenue", right: true, cell: (row) => <span className="font-semibold"><Money {...row.amount} /></span>},
            {
              label: "Payment from store",
              cell: (row) => (
                <>
                  <PaidSwitch of={row.billId ? {billId: row.billId} : {stockistId: row.stockistId, month: row.month}} paid={row.unpaid === 0 ? true : row.unpaid === row.sales ? false : null} about={`${row.stockistName}, ${formatMonth(row.month)}`} />
                  {row.unpaid === 0 ? (row.paidOn ? <span className="block text-xs text-forest-500">Marked {formatDay(row.paidOn)}</span> : null) : row.unpaid < row.sales ? <span className="block text-xs text-forest-500">{row.unpaid} of {row.sales} orders unpaid</span> : null}
                </>
              )
            },
            {
              label: "Bill",
              nowrap: true,
              cell: (row) => (row.billId ? <RowLink href={`/stockist/bills/${row.billId}`}>{row.billNumber}</RowLink> : row.billable ? <PressButton press={{do: "create-bill", stockistId: row.stockistId, month: row.month}}>Create bill</PressButton> : "")
            }
          ]}
        />
        <Pager path="/stockist/bills" params={params} page={page} total={total} />
        <RateNote rate={rate} />
      </ListPanel>
    </>
  );
}
