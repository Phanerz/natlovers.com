import {notFound} from "next/navigation";
import {Money, RateNote} from "@/components/money";
import {PaidSwitch, PressButton, PrintButton} from "@/components/stockist/forms";
import {Attached, Notes} from "@/components/stockist/notes";
import {DataTable, Facts, PageHead, Panel, Pill} from "@/components/stockist/ui";
import {currentRate} from "@/lib/rates";
import {storeReceipt} from "@/lib/sale-shared";
import {getBill} from "@/lib/stockist/read";
import {formatDay, formatMonth} from "@/lib/stockist/shared";
import {signedOut} from "../../page-guard";

export default async function BillPage({params}: {params: Promise<{id: string}>}) {
  if (await signedOut()) return null;
  const [bill, rate] = await Promise.all([getBill((await params).id), currentRate()]);
  if (!bill) notFound();
  const live = bill.status !== "cancelled";
  const unpaid = new Set(bill.lines.filter((line) => !line.paid).map((line) => line.saleId)).size;
  // Each sale at the rate of its own day. A cancelled bill has no sales left, so it stays in rupiah.
  const totalUsd = bill.lines.length && bill.lines.every((line) => line.rate) ? bill.lines.reduce((sum, line) => sum + Number(line.payoutIdr) / line.rate!, 0) : null;
  const orders = new Set(bill.lines.map((line) => line.saleId)).size;
  const paidOn = bill.lines.reduce<string | null>((last, line) => (line.paidOn && (!last || line.paidOn > last) ? line.paidOn : last), null);
  return (
    <>
      <div className="hidden text-forest-900 print:block">
        <p className="font-display text-2xl">Natlovers by Anita Yan</p>
        {bill.studioAddress ? <p className="text-sm">{bill.studioAddress}</p> : null}
      </div>
      <PageHead title={`Bill ${bill.number}`} back={{href: "/stockist/bills", label: "Payments"}} intro={live ? null : <Pill tone="grey">Cancelled</Pill>}>
        {live ? <PaidSwitch of={{billId: bill.id}} paid={unpaid === 0 ? true : unpaid === orders ? false : null} about={`bill ${bill.number}`} /> : null}
        <PrintButton />
        {live && unpaid === orders ? <PressButton press={{do: "cancel", id: bill.id}}>Cancel bill</PressButton> : null}
      </PageHead>
      <Panel>
        <Facts
          items={[
            ["Billed to", [bill.stockist.name, bill.stockist.address].filter(Boolean).join("\n")],
            ["Reference", bill.reference],
            ["Sales of", formatMonth(bill.period)],
            ["Bill date", formatDay(bill.billDate)],
            ["Paid", live && unpaid === 0 ? (paidOn ? formatDay(paidOn) : "Yes") : null]
          ]}
        />
        <DataTable
          rows={bill.lines}
          empty="This bill was cancelled, so its sales are free to bill again."
          columns={[
            {label: "Product", cell: (row) => <>{row.productName}{row.sku ? <span className="block break-all text-xs font-normal text-forest-500">{row.sku}</span> : null}</>},
            {label: "Date", nowrap: true, cell: (row) => formatDay(row.soldOn)},
            {label: "Store's receipt", cell: (row) => storeReceipt(row.orderNumber)},
            {label: "Pieces", right: true, cell: (row) => row.quantity},
            {label: "Retail sales", right: true, cell: (row) => <Money idr={Number(row.netIdr)} rate={row.rate} />},
            {label: "Natlovers share", right: true, cell: (row) => (row.sharePct === null ? "" : `${row.sharePct}%`)},
            {label: "Natlovers revenue", right: true, cell: (row) => <Money idr={Number(row.payoutIdr)} rate={row.rate} />}
          ]}
        />
        <p className="border-t border-[#d4c5ab] pt-4 text-right text-sm text-forest-700">Total <span className="ml-2 text-2xl font-semibold text-forest-900"><Money idr={bill.amountIdr} usd={totalUsd} /></span></p>
        <RateNote rate={rate} />
      </Panel>
      <Attached kind="bill" id={bill.id} stockistId={bill.stockistId} />
      <Notes subject="bill" id={bill.id} />
    </>
  );
}
