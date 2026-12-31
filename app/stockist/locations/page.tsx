import Link from "next/link";
import {Filters} from "@/components/stockist/filters";
import {DataTable, DealPill, PageHead, Panel, Pill, RowLink, mainButton, to} from "@/components/stockist/ui";
import {searchStockists, type Params} from "@/lib/stockist/read";
import {signedOut} from "../page-guard";

export default async function LocationsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const rows = await searchStockists(await searchParams);
  return (
    <>
      <PageHead title="Stockists" intro="The hotels and stores that carry Natlovers, and what each one has now.">
        <Link href={to("/stockist/locations/new")} className={mainButton}>Add stockist</Link>
      </PageHead>
      <Filters filters={[{kind: "search", label: "Search name, address or group"}, {kind: "select", name: "state", label: "Show", value: "active", options: [{value: "active", label: "Active"}, {value: "all", label: "All"}, {value: "archived", label: "Archived"}]}]} />
      <Panel>
        <DataTable
          rows={rows}
          empty="No stockists match."
          columns={[
            {label: "Location", cell: (row) => <><RowLink href={`/stockist/locations/${row.id}`}>{row.name}</RowLink>{row.isActive ? null : <> <Pill tone="grey">Archived</Pill></>}{row.groupName ? <span className="block text-xs font-normal text-forest-500">{row.groupName}</span> : null}</>},
            {label: "Address", cell: (row) => row.address ?? ""},
            {label: "Arrangement", cell: (row) => <DealPill deal={row.dealType} />},
            {label: "Natlovers share", right: true, cell: (row) => (row.sharePct === null ? <Pill tone="amber">Not set</Pill> : `${row.sharePct}%`)},
            {label: "Delivery time", right: true, cell: (row) => `${row.deliveryDays} day${row.deliveryDays === 1 ? "" : "s"}`},
            {label: "Pieces there", right: true, cell: (row) => row.pieces}
          ]}
        />
      </Panel>
    </>
  );
}
