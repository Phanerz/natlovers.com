import Link from "next/link";
import {Filters} from "@/components/stockist/filters";
import {StockistList} from "@/components/stockist/stockist-list";
import {PageHead, Panel, mainButton, to} from "@/components/stockist/ui";
import {one, searchStockists, type Params} from "@/lib/stockist/read";
import {signedOut} from "../page-guard";

export default async function LocationsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const rows = await searchStockists(params);
  return (
    <>
      <PageHead title="Stockists" intro="The hotels and stores that carry Natlovers. Changes to the arrangement and the share save by themselves.">
        <Link href={to("/stockist/locations/new")} className={mainButton}>Add stockist</Link>
      </PageHead>
      <Filters filters={[{kind: "search", label: "Search name or address"}, {kind: "select", name: "state", label: "Show", options: [{value: "", label: "Current"}, {value: "archived", label: "Archived"}]}]} />
      <Panel><StockistList rows={rows} sortable={one(params, "state") !== "archived"} /></Panel>
    </>
  );
}
