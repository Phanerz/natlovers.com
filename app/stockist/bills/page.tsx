import {Filters} from "@/components/stockist/filters";
import {PaidSwitch, PressButton} from "@/components/stockist/forms";
import {DataTable, PageHead, Pager, Panel, RowLink} from "@/components/stockist/ui";
import {searchPayments, stockistOptions, type Params} from "@/lib/stockist/read";
import {formatDay, formatMonth, rupiah} from "@/lib/stockist/shared";
import {signedOut} from "../page-guard";

const lastDay = (month: string) => `${month}-${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()}`;

export default async function PaymentsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const [{rows, total, owed, page}, stockists] = await Promise.all([searchPayments(params), stockistOptions()]);
  return (
    <>
      <PageHead title="Payments" intro="What each stockist sold in a month, and whether the money has arrived. To mark a single order, open the month." />
      <Filters
        filters={[
          {kind: "select", name: "stockist", label: "Stockist", options: [{value: "", label: "All stockists"}, ...stockists.map((row) => ({value: row.id, label: row.name}))]},
          {kind: "select", name: "paid", label: "Payment", options: [{value: "", label: "Paid and not paid"}, {value: "no", label: "Not paid"}, {value: "yes", label: "Paid"}]}
        ]}
      />
      <Panel title={owed ? `${rupiah(owed)} not paid yet` : total ? "Everything here is paid" : undefined}>
        <DataTable
          rows={rows}
          empty="Nothing matches."
          columns={[
            {label: "Month", nowrap: true, cell: (row) => <RowLink href={`/stockist/sales?stockist=${row.stockistId}&from=${row.month}-01&to=${lastDay(row.month)}`}>{formatMonth(row.month)}</RowLink>},
            {label: "Stockist", cell: (row) => row.stockistName},
            {label: "Orders", right: true, cell: (row) => row.sales},
            {label: "We receive", right: true, cell: (row) => <span className="font-semibold">{rupiah(row.amount)}</span>},
            {
              label: "Payment",
              cell: (row) => (
                <>
                  <PaidSwitch of={row.billId ? {billId: row.billId} : {stockistId: row.stockistId, month: row.month}} paid={row.unpaid === 0 ? true : row.unpaid === row.sales ? false : null} about={`${row.stockistName}, ${formatMonth(row.month)}`} />
                  {row.unpaid === 0 ? (row.paidOn ? <span className="block text-xs text-forest-500">Marked {formatDay(row.paidOn)}</span> : null) : row.unpaid < row.sales ? <span className="block text-xs text-forest-500">{row.unpaid} of {row.sales} orders not paid</span> : null}
                </>
              )
            },
            {
              label: "Bill",
              nowrap: true,
              cell: (row) => (row.billId ? <RowLink href={`/stockist/bills/${row.billId}`}>{row.billNumber}</RowLink> : row.billable ? <PressButton press={{do: "create-bill", stockistId: row.stockistId, month: row.month}}>Make a bill</PressButton> : "")
            }
          ]}
        />
        <Pager path="/stockist/bills" params={params} page={page} total={total} />
      </Panel>
    </>
  );
}
