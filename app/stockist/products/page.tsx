import Link from "next/link";
import {Money, RateNote} from "@/components/money";
import {Filters} from "@/components/stockist/filters";
import {ImportPanel} from "@/components/stockist/forms";
import {DataTable, PageHead, ListPanel, Pager, Photo, Pill, RowLink, mainButton, to} from "@/components/stockist/ui";
import {searchProducts, type Params} from "@/lib/stockist/read";
import {currentRate} from "@/lib/rates";
import {listParams, signedOut} from "../page-guard";

export default async function ProductsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await listParams(searchParams);
  const [{rows, total, page}, rate] = await Promise.all([searchProducts(params), currentRate()]);
  return (
    <>
      <PageHead title="Products" intro="Products available to stockists. Products added here are not shown on the website.">
        <Link href={to("/stockist/products/new")} className={mainButton}>Add product</Link>
        <ImportPanel kind="products" />
      </PageHead>
      <ListPanel
        filters={
          <Filters
            filters={[
              {kind: "tabs", name: "state", label: "Show", options: [{value: "", label: "All"}, {value: "website", label: "On website"}, {value: "stockists", label: "Stockists only"}, {value: "archived", label: "Archived"}]},
              {kind: "search", label: "Search name or code"}
            ]}
          />
        }
      >
        <DataTable
          rows={rows}
          empty="No products found."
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
            {label: "Retail price", right: true, cell: (row) => <Money idr={row.retailPriceIdr} rate={rate} />},
            {label: "Natlovers revenue", right: true, cell: (row) => <Money idr={row.vendorPriceIdr} rate={rate} />}
          ]}
        />
        <Pager path="/stockist/products" params={params} page={page} total={total} />
        <RateNote rate={rate} prices />
      </ListPanel>
    </>
  );
}
