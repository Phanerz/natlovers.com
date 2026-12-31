import {NewDelivery} from "@/components/stockist/delivery-pages";
import {one, type Params} from "@/lib/stockist/read";
import {signedOut} from "../../page-guard";

export default async function NewDeliveriesPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  return <NewDelivery kind="delivery" stockistId={one(await searchParams, "stockist")} />;
}
