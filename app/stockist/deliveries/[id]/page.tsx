import {notFound} from "next/navigation";
import {Money} from "@/components/money";
import {DeliveryForm, PressButton, PrintButton, ReceiveForm} from "@/components/stockist/forms";
import {Attached, Notes} from "@/components/stockist/notes";
import {DataTable, Facts, PageHead, Panel, StatePill} from "@/components/stockist/ui";
import {getAllStock, getDelivery, productOptions, stockistOptions} from "@/lib/stockist/read";
import {dealTypeLabels, formatDay, type DealType} from "@/lib/stockist/shared";
import {signedOut} from "../../page-guard";

// Deliveries and returns both open here.
export default async function DeliveryPage({params}: {params: Promise<{id: string}>}) {
  if (await signedOut()) return null;
  const delivery = await getDelivery((await params).id);
  if (!delivery) notFound();
  const isReturn = delivery.kind === "return";
  const draft = delivery.status === "draft";
  const sells = !isReturn && delivery.dealType === "beli_putus";
  const list = isReturn ? {href: "/stockist/returns", label: "Returns"} : {href: "/stockist/deliveries", label: "Deliveries"};
  const form = draft ? await Promise.all([stockistOptions(), productOptions(), getAllStock()]) : null;
  const total = delivery.items.reduce((sum, item) => sum + item.unitPriceIdr * (item.received ?? item.quantity), 0);
  return (
    <>
      <p className="hidden font-display text-2xl text-forest-900 print:block">Natlovers by Anita Yan</p>
      <PageHead title={`${isReturn ? "Return" : "Delivery"} ${delivery.reference}`} back={list} intro={<StatePill status={delivery.status} />}>
        <PrintButton />
        {draft ? <PressButton press={{do: "delete-delivery", id: delivery.id, back: list.href}}>Delete</PressButton> : null}
      </PageHead>
      <Panel>
        <Facts
          items={[
            [isReturn ? "Coming back from" : "Sent to", [delivery.stockist.name, delivery.stockist.address].filter(Boolean).join("\n")],
            ["Date", formatDay(delivery.deliveredOn)],
            ["Arrangement", isReturn ? null : dealTypeLabels[delivery.dealType as DealType]],
            ["Your own number", delivery.internalReference],
            ["Sale number", delivery.saleSerial ? `${delivery.saleSerial}${delivery.saleStatus === "void" ? " (void)" : ""}` : null],
            ["Marked by", delivery.validatedByEmail],
            ["Note", delivery.note]
          ]}
        />
        <DataTable
          rows={delivery.items}
          empty=""
          columns={[
            {label: "Product", cell: (row) => <>{row.name}<span className="block text-xs font-normal text-forest-500">{[row.code, row.variant].filter(Boolean).join(" · ")}</span></>},
            ...(sells ? [{label: "Price each", right: true, cell: (row: (typeof delivery.items)[number]) => <Money idr={row.unitPriceIdr} rate={delivery.rate} />}] : []),
            {label: isReturn ? "Sent back" : "Delivered", right: true, cell: (row) => row.quantity},
            {label: "Arrived", right: true, cell: (row) => row.received ?? "–"},
            ...(sells ? [] : [{label: "Stock at store", right: true, cell: (row: (typeof delivery.items)[number]) => row.onHand}]),
            {label: "Missing", right: true, cell: (row) => (row.received === null ? "–" : row.quantity - row.received)}
          ]}
        />
        {sells ? <p className="text-right text-sm text-forest-700">Total <span className="text-lg font-semibold text-forest-900"><Money idr={total} rate={delivery.rate} /></span></p> : null}
        <div className="hidden grid-cols-2 gap-10 pt-16 text-sm text-forest-800 print:grid">
          <p className="border-t border-forest-700 pt-2">Sent by</p>
          <p className="border-t border-forest-700 pt-2">Received by</p>
        </div>
      </Panel>
      {form ? (
        <div className="space-y-6 print:hidden">
          <Panel title={isReturn ? "Confirm Return" : "Confirm Delivery"}>
            <ReceiveForm key={delivery.updatedAt.getTime()} id={delivery.id} isReturn={isReturn} sells={sells} items={delivery.items} />
          </Panel>
          <Panel title={isReturn ? "Change the return" : "Change the delivery"}><DeliveryForm key={delivery.updatedAt.getTime()} kind={isReturn ? "return" : "delivery"} stockists={form[0]} products={form[1]} stock={form[2]} delivery={delivery} /></Panel>
        </div>
      ) : null}
      <Attached kind="delivery" id={delivery.id} stockistId={delivery.stockistId} />
      <Notes subject="delivery" id={delivery.id} />
    </>
  );
}
