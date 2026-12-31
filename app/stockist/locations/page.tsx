import Link from "next/link";
import {Filters} from "@/components/stockist/filters";
import {StockistList} from "@/components/stockist/stockist-list";
import {ListPanel, PageHead, mainButton, to} from "@/components/stockist/ui";
import {one, searchStockists, type Params} from "@/lib/stockist/read";
import {signedOut} from "../page-guard";

export default async function LocationsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const rows = await searchStockists(params);
  return (
    <>
      <PageHead title="Stockists" intro="Hotels and stores that carry Natlovers. Changes to the arrangement and share are saved automatically.">
        <Link href={to("/stockist/locations/new")} className={mainButton}>Add stockist</Link>
      </PageHead>
      <ListPanel filters={<Filters filters={[{kind: "tabs", name: "state", label: "Show", options: [{value: "", label: "Current"}, {value: "archived", label: "Archived"}]}, {kind: "search", label: "Search name or address"}]} />}>
        <StockistList rows={rows} sortable={one(params, "state") !== "archived"} />
      </ListPanel>
    </>
  );
}
