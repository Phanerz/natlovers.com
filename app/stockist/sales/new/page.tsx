import {ConsignmentSaleForm} from "@/components/stockist/forms";
import {PageHead, Panel} from "@/components/stockist/ui";
import {getAllStock, one, productOptions, stockistOptions, type Params} from "@/lib/stockist/read";
import {signedOut} from "../../page-guard";

export default async function NewSalePage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const [params, stockists, products, stock] = await Promise.all([searchParams, stockistOptions(), productOptions(), getAllStock()]);
  return (
    <>
      <PageHead title="Record Sale" back={{href: "/stockist/sales", label: "Sales"}} intro="Consignment sales only. Outright purchases are recorded when their delivery is marked as received." />
      <Panel><ConsignmentSaleForm stockists={stockists} products={products} stock={stock} stockistId={one(params, "stockist")} /></Panel>
    </>
  );
}
