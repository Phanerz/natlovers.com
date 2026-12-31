import {Filters} from "@/components/stockist/filters";
import {PressButton} from "@/components/stockist/forms";
import {BillPills, DataTable, PageHead, Pager, Panel, RowLink} from "@/components/stockist/ui";
import {searchBills, stockistOptions, unbilledMonths, type Params} from "@/lib/stockist/read";
import {formatDay, formatMonth, rupiah} from "@/lib/stockist/shared";
import {signedOut} from "../page-guard";

export default async function BillsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const [{rows, total, amount, page}, waiting, stockists] = await Promise.all([searchBills(params), unbilledMonths(), stockistOptions()]);
  return (
    <>
      <PageHead title="Bills" intro="One bill for each stockist and month, made from its recorded sales." />
      <Panel title="Ready to bill">
        <DataTable
          rows={waiting.map((row) => ({...row, id: `${row.stockistId}-${row.month}`}))}
          empty="Every recorded sale is on a bill."
          columns={[
            {label: "Stockist", cell: (row) => row.stockistName},
            {label: "Month", nowrap: true, cell: (row) => formatMonth(`${row.month}-01`)},
            {label: "Sales", right: true, cell: (row) => row.sales},
            {label: "Amount", right: true, cell: (row) => rupiah(row.amount)},
            {label: "Bill", right: true, cell: (row) => <PressButton press={{do: "create-bill", stockistId: row.stockistId, month: row.month}}>Create bill</PressButton>}
          ]}
        />
      </Panel>
      <Filters
        filters={[
          {kind: "search", label: "Search number or reference"},
          {kind: "select", name: "state", label: "State", options: [{value: "", label: "All states"}, {value: "draft", label: "Draft"}, {value: "posted", label: "Posted"}, {value: "open", label: "Open"}, {value: "paid", label: "Paid"}, {value: "cancelled", label: "Cancelled"}]},
          {kind: "select", name: "stockist", label: "Stockist", options: [{value: "", label: "All stockists"}, ...stockists.map((row) => ({value: row.id, label: row.name}))]},
          {kind: "date", name: "from", label: "From"},
          {kind: "date", name: "to", label: "To"}
        ]}
      />
      <Panel title="All bills" action={total ? <span className="text-sm text-forest-600">{rupiah(amount)} in total</span> : null}>
        <DataTable
          rows={rows}
          empty="No bills match."
          columns={[
            {label: "Number", nowrap: true, cell: (row) => <RowLink href={`/stockist/bills/${row.id}`}>{row.number}</RowLink>},
            {label: "Bill date", nowrap: true, cell: (row) => formatDay(row.billDate)},
            {label: "Reference", cell: (row) => row.reference},
            {label: "Amount", right: true, cell: (row) => rupiah(row.amountIdr)},
            {label: "Status", cell: (row) => <BillPills status={row.status} paidOn={row.paidOn} />}
          ]}
        />
        <Pager path="/stockist/bills" params={params} page={page} total={total} />
      </Panel>
    </>
  );
}
