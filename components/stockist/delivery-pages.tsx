import Link from "next/link";
import {searchDeliveries, stockistOptions, getAllStock, productOptions, type Params} from "@/lib/stockist/read";
import {formatDay, type DeliveryKind} from "@/lib/stockist/shared";
import {Filters} from "./filters";
import {DeliveryForm} from "./forms";
import {DataTable, DealPill, PageHead, Pager, Panel, RowLink, StatePill, mainButton, to} from "./ui";

const words = {
  delivery: {title: "Deliveries", one: "New delivery", path: "/stockist/deliveries", intro: "What Natlovers sent. A delivery changes the stock once it is validated with the pieces received."},
  return: {title: "Returns", one: "New return", path: "/stockist/returns", intro: "What came back from a stockist. A return changes the stock once it is validated with the pieces received."}
};

export async function DeliveryList({kind, params}: {kind: DeliveryKind; params: Params}) {
  const [{rows, total, page}, stockists] = await Promise.all([searchDeliveries(kind, params), stockistOptions()]);
  const word = words[kind];
  return (
    <>
      <PageHead title={word.title} intro={word.intro}><Link href={to(`${word.path}/new`)} className={mainButton}>{word.one}</Link></PageHead>
      <Filters
        filters={[
          {kind: "search", label: "Search reference or stockist"},
          {kind: "select", name: "state", label: "Status", options: [{value: "", label: "All statuses"}, {value: "draft", label: "Draft"}, {value: "validated", label: "Validated"}]},
          {kind: "select", name: "stockist", label: "Stockist", options: [{value: "", label: "All stockists"}, ...stockists.map((row) => ({value: row.id, label: row.name}))]},
          {kind: "select", name: "sort", label: "Sort", options: [{value: "", label: "Newest"}, {value: "reference", label: "Reference"}, {value: "internal", label: "Internal reference"}, {value: "location", label: "Stockist"}]}
        ]}
      />
      <Panel>
        <DataTable
          rows={rows}
          empty={`No ${word.title.toLowerCase()} match.`}
          columns={[
            {label: "Reference", nowrap: true, cell: (row) => <RowLink href={`/stockist/deliveries/${row.id}`}>{row.reference}</RowLink>},
            {label: "Date", nowrap: true, cell: (row) => formatDay(row.deliveredOn)},
            {label: "Stockist", cell: (row) => row.stockistName},
            {label: "Internal reference", cell: (row) => row.internalReference ?? ""},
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
