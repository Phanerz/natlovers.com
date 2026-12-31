import {DeliveryList} from "@/components/stockist/delivery-pages";
import type {Params} from "@/lib/stockist/read";
import {listParams, signedOut} from "../page-guard";

export default async function DeliveriesPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  return <DeliveryList kind="delivery" params={await listParams(searchParams)} />;
}
