import Link from "next/link";
import {Filters} from "@/components/stockist/filters";
import {ImportPanel, PressButton} from "@/components/stockist/forms";
import {DataTable, PageHead, Pager, Panel, RowLink, StatePill, mainButton, to} from "@/components/stockist/ui";
import {searchProducts, type Params} from "@/lib/stockist/read";
import {rupiah} from "@/lib/stockist/shared";
import {signedOut} from "../page-guard";

export default async function ProductsPage({searchParams}: {searchParams: Promise<Params>}) {
  if (await signedOut()) return null;
  const params = await searchParams;
  const {rows, total, page} = await searchProducts(params);
  return (
    <>
      <PageHead title="Products" intro="What Natlovers sends to stockists, with the price in the shop and the price Natlovers receives.">
        <Link href={to("/stockist/products/new")} className={mainButton}>Add product</Link>
        <ImportPanel kind="products" />
      </PageHead>
      <Filters
        filters={[
          {kind: "search", label: "Search name or code"},
          {kind: "select", name: "state", label: "State", value: "active", options: [{value: "active", label: "Active"}, {value: "validated", label: "Validated"}, {value: "draft", label: "Draft"}, {value: "archived", label: "Archived"}]},
          {kind: "select", name: "sort", label: "Sort", options: [{value: "", label: "Name"}, {value: "code", label: "Code"}, {value: "price", label: "Highest price"}, {value: "newest", label: "Newest"}]}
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
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {row.images[0] ? <img src={row.images[0]} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg border border-[#e7ddc6] object-cover" /> : null}
                  <span className="min-w-0"><RowLink href={`/stockist/products/${row.id}`}>{row.name}</RowLink>{row.variant ? <span className="block text-xs font-normal text-forest-500">{row.variant}</span> : null}</span>
                </span>
              )
            },
            {label: "Code", nowrap: true, cell: (row) => row.code},
            {label: "Retail price", right: true, cell: (row) => rupiah(row.retailPriceIdr)},
            {label: "Vendor price", right: true, cell: (row) => rupiah(row.vendorPriceIdr)},
            {label: "State", cell: (row) => <StatePill status={row.status} />},
            {label: "Action", right: true, cell: (row) => <PressButton tone="danger" press={{do: row.isActive ? "archive" : "restore", what: "product", id: row.id}}>{row.isActive ? "Archive" : "Restore"}</PressButton>}
          ]}
        />
        <Pager path="/stockist/products" params={params} page={page} total={total} />
      </Panel>
    </>
  );
}
