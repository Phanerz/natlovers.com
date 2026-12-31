import Link from "next/link";
import {Filters} from "@/components/stockist/filters";
import {ImportPanel} from "@/components/stockist/forms";
import {DataTable, PageHead, Pager, Panel, Photo, Pill, RowLink, mainButton, to} from "@/components/stockist/ui";
import {searchProducts, type Params} from "@/lib/stockist/read";
import {rupiah} from "@/lib/stockist/shared";
import {signedOut} from "../page-guard";

export default async function ProductsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const {rows, total, page} = await searchProducts(params);
  return (
    <>
      <PageHead title="Products" intro="Everything that can be sent to a stockist. Products added here are never shown on the website.">
        <Link href={to("/stockist/products/new")} className={mainButton}>Add product</Link>
        <ImportPanel kind="products" />
      </PageHead>
      <Filters
        filters={[
          {kind: "search", label: "Search name or code"},
          {kind: "select", name: "state", label: "Show", options: [{value: "", label: "All products"}, {value: "website", label: "Also on the website"}, {value: "stockists", label: "Only for stockists"}, {value: "archived", label: "Archived"}]}
        ]}
      />
      <Panel>
        <DataTable
          rows={rows}
          empty="No products match. Add one, or upload your list from Excel."
          columns={[
            {
              label: "Product",
              cell: (row) => (
                <span className="flex items-center gap-3">
                  <Photo src={row.photo} />
                  <span className="min-w-0"><RowLink href={`/stockist/products/${row.id}`}>{row.name}</RowLink>{row.productSlug ? <> <Pill tone="green">On the website</Pill></> : null}{row.variant ? <span className="block text-xs font-normal text-forest-500">{row.variant}</span> : null}</span>
                </span>
              )
            },
            {label: "Code", nowrap: true, cell: (row) => row.code},
            {label: "Price in the shop", right: true, cell: (row) => rupiah(row.retailPriceIdr)},
            {label: "We receive", right: true, cell: (row) => rupiah(row.vendorPriceIdr)}
          ]}
        />
        <Pager path="/stockist/products" params={params} page={page} total={total} />
      </Panel>
    </>
  );
}
