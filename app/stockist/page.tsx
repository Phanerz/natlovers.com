import Link from "next/link";
import {ImportPanel} from "@/components/stockist/forms";
import {SalesOverview} from "@/components/stockist/overview";
import {PageHead, mainButton, to} from "@/components/stockist/ui";
import {currentRate} from "@/lib/rates";
import {getOverviewData, one, stockistOptions, type Params} from "@/lib/stockist/read";
import {signedOut} from "./page-guard";

export default async function OverviewPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const [data, stockists, rate] = await Promise.all([getOverviewData(), stockistOptions(), currentRate()]);
  const start = {year: one(params, "year"), stockist: one(params, "stockist"), show: one(params, "show"), chart: one(params, "chart")};
  return (
    <>
      <PageHead title="Sales Overview">
        <Link href={to("/stockist/sales/new")} className={mainButton}>Record sale</Link>
        <ImportPanel kind="sales" groups={[...new Set(stockists.flatMap((stockist) => stockist.groupName ?? []))]} />
      </PageHead>
      {/* A link that asks for another year or outlet starts the view again; new figures alone do not. */}
      <SalesOverview key={Object.values(start).join()} {...data} start={start} rate={rate} stockists={stockists.map(({id, name}) => ({id, name}))} />
    </>
  );
}
