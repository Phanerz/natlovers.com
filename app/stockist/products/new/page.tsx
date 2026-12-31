import {ProductForm} from "@/components/stockist/forms";
import {PageHead, Panel} from "@/components/stockist/ui";
import {catalogueOptions} from "@/lib/stockist/read";
import {signedOut} from "../../page-guard";

export default async function NewProductPage() {
  if (await signedOut()) return null;
  return (
    <>
      <PageHead title="Add Product" back={{href: "/stockist/products", label: "Products"}} />
      <Panel><ProductForm catalogue={await catalogueOptions()} /></Panel>
    </>
  );
}
