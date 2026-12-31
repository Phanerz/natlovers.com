import Link from "next/link";
import {searchDeliveries, stockistOptions, getAllStock, productOptions, type Params} from "@/lib/stockist/read";
import {formatDay, type DeliveryKind} from "@/lib/stockist/shared";
import {Filters} from "./filters";
import {DeliveryForm} from "./forms";
import {DataTable, DealPill, PageHead, Pager, Panel, RowLink, StatePill, Tabs, mainButton, to} from "./ui";

const words = {
  delivery: {title: "Deliveries", one: "New delivery", path: "/stockist/deliveries", intro: "What Natlovers sent. The stock changes once a delivery is marked as received."},
  return: {title: "Returns", one: "New return", path: "/stockist/returns", intro: "What came back from a stockist. The stock changes once a return is marked as received."}
};

export async function DeliveryList({kind, params}: {kind: DeliveryKind; params: Params}) {
  const [{rows, total, page}, stockists] = await Promise.all([searchDeliveries(kind, params), stockistOptions()]);
  const word = words[kind];
  return (
    <>
      <PageHead title={word.title} intro={word.intro}><Link href={to(`${word.path}/new`)} className={mainButton}>{word.one}</Link></PageHead>
      <Tabs items={(["delivery", "return"] as const).map((item) => ({href: words[item].path, label: words[item].title, active: item === kind}))} />
      <Filters
        filters={[
          {kind: "search", label: "Search number or stockist"},
          {kind: "select", name: "state", label: "Status", options: [{value: "", label: "All"}, {value: "draft", label: "On the way"}, {value: "validated", label: "Received"}]},
          {kind: "select", name: "stockist", label: "Stockist", options: [{value: "", label: "All stockists"}, ...stockists.map((row) => ({value: row.id, label: row.name}))]}
        ]}
      />
      <Panel>
        <DataTable
          rows={rows}
          empty={`No ${word.title.toLowerCase()} match.`}
          columns={[
            {label: "Number", nowrap: true, cell: (row) => <><RowLink href={`/stockist/deliveries/${row.id}`}>{row.reference}</RowLink>{row.internalReference ? <span className="block text-xs font-normal text-forest-500">{row.internalReference}</span> : null}</>},
            {label: "Date", nowrap: true, cell: (row) => formatDay(row.deliveredOn)},
            {label: "Stockist", cell: (row) => row.stockistName},
            ...(kind === "delivery" ? [{label: "Arrangement", cell: (row: (typeof rows)[number]) => <DealPill deal={row.dealType} />}] : []),
            {label: "Pieces", right: true, cell: (row) => row.pieces},
            {label: "Status", cell: (row) => <StatePill status={row.status} />}
          ]}
        />
        <Pager path={word.path} params={params} page={page} total={total} />
      </Panel>
    </>
  );
}

export async function NewDelivery({kind, stockistId}: {kind: DeliveryKind; stockistId: string}) {
  const [stockists, products, stock] = await Promise.all([stockistOptions(), productOptions(), getAllStock()]);
  const word = words[kind];
  return (
    <>
      <PageHead title={word.one} back={{href: word.path, label: word.title}} />
      <Panel><DeliveryForm kind={kind} stockists={stockists} products={products} stock={stock} stockistId={stockistId} /></Panel>
    </>
  );
}
