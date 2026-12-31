import {notFound} from "next/navigation";
import {PayForm, PressButton, PrintButton} from "@/components/stockist/forms";
import {Attached, Notes} from "@/components/stockist/notes";
import {BillPills, DataTable, Facts, PageHead, Panel} from "@/components/stockist/ui";
import {getBill} from "@/lib/stockist/read";
import {formatDay, formatMonth, rupiah} from "@/lib/stockist/shared";
import {signedOut} from "../../page-guard";

export default async function BillPage({params}: {params: Promise<{id: string}>}) {
  if (await signedOut()) return null;
  const bill = await getBill((await params).id);
  if (!bill) notFound();
  const open = bill.status !== "cancelled" && !bill.paidOn;
  return (
    <>
      <div className="hidden text-forest-900 print:block">
        <p className="font-display text-2xl">Natlovers by Anita Yan</p>
        {bill.studioAddress ? <p className="text-sm">{bill.studioAddress}</p> : null}
      </div>
      <PageHead title={`Bill ${bill.number}`} back={{href: "/stockist/bills", label: "Bills"}} intro={<BillPills status={bill.status} paidOn={bill.paidOn} />}>
        {bill.status === "draft" ? <PressButton tone="main" press={{do: "post", id: bill.id}}>Post bill</PressButton> : null}
        <PrintButton />
        {bill.paidOn ? <PressButton press={{do: "unpay", id: bill.id}}>Mark as unpaid</PressButton> : null}
        {open ? <PressButton press={{do: "cancel", id: bill.id}}>Cancel bill</PressButton> : null}
      </PageHead>
      {bill.status === "posted" && !bill.paidOn ? <div className="print:hidden"><Panel title="Payment"><PayForm id={bill.id} /></Panel></div> : null}
      <Panel>
        <Facts
          items={[
            ["Billed to", [bill.stockist.name, bill.stockist.address].filter(Boolean).join("\n")],
            ["Reference", bill.reference],
            ["Sales of", formatMonth(bill.period)],
            ["Bill date", formatDay(bill.billDate)],
            ["Paid on", bill.paidOn ? formatDay(bill.paidOn) : null]
          ]}
        />
        <DataTable
          rows={bill.lines}
          empty="This bill was cancelled, so its sales are free to bill again."
          columns={[
            {label: "Product", cell: (row) => <>{row.productName}{row.sku ? <span className="block break-all text-xs font-normal text-forest-500">{row.sku}</span> : null}</>},
            {label: "Date", nowrap: true, cell: (row) => formatDay(row.soldOn)},
            {label: "No. SO", cell: (row) => row.orderNumber ?? ""},
            {label: "Qty", right: true, cell: (row) => row.quantity},
            {label: "Net sales", right: true, cell: (row) => rupiah(Number(row.netIdr))},
            {label: "Share", right: true, cell: (row) => (row.sharePct === null ? "" : `${row.sharePct}%`)},
            {label: "Amount", right: true, cell: (row) => rupiah(Number(row.payoutIdr))}
          ]}
        />
        <p className="border-t border-[#d4c5ab] pt-4 text-right text-sm text-forest-700">Total <span className="ml-2 text-2xl font-semibold text-forest-900">{rupiah(bill.amountIdr)}</span></p>
      </Panel>
      <Attached kind="bill" id={bill.id} stockistId={bill.stockistId} />
      <Notes subject="bill" id={bill.id} />
    </>
  );
}
