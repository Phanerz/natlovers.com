import {StockistForm} from "@/components/stockist/forms";
import {PageHead, Panel} from "@/components/stockist/ui";
import {stockistOptions} from "@/lib/stockist/read";
import {signedOut} from "../../page-guard";

export default async function NewStockistPage() {
  if (await signedOut()) return null;
  const groups = [...new Set((await stockistOptions()).flatMap((row) => row.groupName ?? []))];
  return (
    <>
      <PageHead title="Add stockist" back={{href: "/stockist/locations", label: "Stockists"}} />
      <Panel><StockistForm groups={groups} /></Panel>
    </>
  );
}
