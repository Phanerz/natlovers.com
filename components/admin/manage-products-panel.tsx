"use client";

import {bodyShapeLabel} from "@/lib/size-standard";
import {formatCurrency} from "@/lib/format";
import Image from "next/image";
import Link from "next/link";
import type {Route} from "next";
import {usePathname, useRouter, useSearchParams} from "next/navigation";
import {useEffect, useMemo, useState} from "react";
import {Eye, Pencil, Plus, Search, Trash2} from "lucide-react";
import {Dropdown, GlassTabs} from "@/components/stockist/glass";
import {PageHead, mainButton, quietButton} from "@/components/stockist/ui";
import {ShopProductType, productTypeLabels, shopProductTypes, sizeLabels} from "@/app/catalogue/shop-data";
import {AvailabilityCell} from "./availability";
import {DEFAULT_PAGE_SIZE, PageSize, PaginationBar} from "./pagination-bar";
import {PillDropdown} from "./pill-dropdown";
import {AdminProduct} from "./types";

type ActiveState = "active" | "inactive";

const activeStateOptions: {value: ActiveState; label: string}[] = [
  {value: "active", label: "Active"},
  {value: "inactive", label: "Inactive"}
];

const activeStatePillClassName: Record<ActiveState, string> = {
  active: "bg-[#dcecd8] text-[#2b5c2a]",
  inactive: "bg-[#f6ddc9] text-[#8a4a1f]"
};

type StatusFilter = "all" | "active" | "inactive";
type TypeFilter = "all" | ShopProductType;

const statusFilterLabels: Record<StatusFilter, string> = {
  all: "Any status",
  active: "Active",
  inactive: "Inactive"
};

// "Bags · Medium · Tas Eceng", naming anything that still has to be filled in.
function details(product: AdminProduct): string {
  const measured = product.productType === "Bags" || product.productType === "Dolls";
  return [
    productTypeLabels[product.productType].en,
    product.size ? sizeLabels[product.size].en : measured ? "No size yet" : null,
    product.bodyShape ? bodyShapeLabel(product.bodyShape.name) : measured ? "No body yet" : null
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ManageProductsPanel({
  products,
  loading,
  onEdit,
  onDeactivate,
  onActivate,
  onDelete,
  busySlug,
  onBulkDeactivate,
  onBulkActivate,
  onBulkDelete,
  onSaved,
  onSaveError
}: {
  products: AdminProduct[];
  loading: boolean;
  onEdit: (product: AdminProduct) => void;
  onDeactivate: (product: AdminProduct) => void;
  onDelete: (product: AdminProduct) => void;
  onActivate: (product: AdminProduct) => void;
  busySlug: string | null;
  onBulkDeactivate: (slugs: string[]) => Promise<void>;
  onBulkActivate: (slugs: string[]) => Promise<void>;
  onBulkDelete: (slugs: string[]) => Promise<void>;
  // The availability switch saves by itself: the stored product comes back, or what went wrong.
  onSaved: (product: AdminProduct) => void;
  onSaveError: (message: string) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // The URL's `type` param is the single source of truth for which category
  // is selected  -  both the sidebar's category links (admin-sidebar.tsx) and
  // this panel's own pill row read and write the same param, so clicking
  // either one keeps the other in sync. Previously the pills only wrote to
  // local state, so clicking "Accessories" here never moved the sidebar's
  // active dot.
  const typeParam = searchParams.get("type");
  const typeFilter: TypeFilter = typeParam
    ? (shopProductTypes.find((type) => type.toLowerCase() === typeParam.toLowerCase()) ?? "all")
    : "all";

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    setPage(1);
  }, [typeFilter]);

  const typeCounts = useMemo(() => {
    const counts = {} as Record<ShopProductType, number>;
    for (const type of shopProductTypes) counts[type] = 0;
    for (const product of products) counts[product.productType] += 1;
    return counts;
  }, [products]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return products.filter((product) => {
      const matchesQuery = !term || product.name.toLowerCase().includes(term);
      const matchesStatus = statusFilter === "all" || (statusFilter === "active" ? product.isActive : !product.isActive);
      const matchesType = typeFilter === "all" || product.productType === typeFilter;
      return matchesQuery && matchesStatus && matchesType;
    });
  }, [products, query, statusFilter, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function updatePageSize(size: PageSize) {
    setPageSize(size);
    setPage(1);
  }

  // Selection is scoped to what's visible on the current page  -  switching
  // page or filters starts fresh rather than silently carrying a selection
  // the admin can no longer see.
  useEffect(() => {
    setSelected(new Set());
  }, [currentPage, query, statusFilter, typeFilter, pageSize]);

  function updateQuery(value: string) {
    setQuery(value);
    setPage(1);
  }

  function updateStatusFilter(value: StatusFilter) {
    setStatusFilter(value);
    setPage(1);
  }

  function updateTypeFilter(value: TypeFilter) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "all") {
      params.delete("type");
    } else {
      params.set("type", value.toLowerCase());
    }
    router.replace(`${pathname}?${params.toString()}` as Route, {scroll: false});
  }

  function toggleSelected(slug: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(slug)) {
        next.delete(slug);
      } else {
        next.add(slug);
      }
      return next;
    });
  }

  function toggleSelectAll() {
    setSelected((current) => (current.size === pageItems.length ? new Set() : new Set(pageItems.map((product) => product.slug))));
  }

  async function runBulk(handler: (slugs: string[]) => Promise<void>) {
    await handler([...selected]);
    setSelected(new Set());
  }

  const allOnPageSelected = pageItems.length > 0 && selected.size === pageItems.length;

  const typeOptions: {value: TypeFilter; label: string}[] = [
    {value: "all", label: `All ${products.length}`},
    ...shopProductTypes.map((type) => ({value: type, label: `${productTypeLabels[type].en} ${typeCounts[type]}`}))
  ];

  return (
    <div className="space-y-6">
      <PageHead title="Products">
        <Link href="/mimin?tab=add" className={`${mainButton} h-11 max-sm:col-span-2`}>
          <Plus className="h-4 w-4" aria-hidden />
          Add product
        </Link>
      </PageHead>

      <div className="flex flex-wrap items-center gap-3 max-sm:grid max-sm:grid-cols-2">
        <div className="sm:hidden">
          <Dropdown label="Type of product" options={typeOptions} value={typeFilter} onChange={(value) => updateTypeFilter(value as TypeFilter)} />
        </div>
        <div className="max-sm:hidden">
          <GlassTabs<TypeFilter>
            label="Type of product"
            value={typeFilter}
            onChange={updateTypeFilter}
            options={typeOptions}
          />
        </div>
        <div className="relative min-w-0 flex-1 basis-56 max-sm:order-first max-sm:col-span-2">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-400" />
          <input
            value={query}
            onChange={(event) => updateQuery(event.target.value)}
            aria-label="Search products by name"
            placeholder="Search"
            className="h-11 w-full rounded-full border border-[#d4c5ab] bg-[#fffdf9] pl-11 pr-4 text-sm text-forest-900 outline-none focus:border-forest-400"
          />
        </div>
        <div className="w-40 max-sm:w-full">
          <Dropdown label="Status" options={(Object.keys(statusFilterLabels) as StatusFilter[]).map((value) => ({value, label: statusFilterLabels[value]}))} value={statusFilter} onChange={(value) => updateStatusFilter(value as StatusFilter)} />
        </div>
      </div>

      {selected.size > 0 ? (
        <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <span className="text-sm font-semibold text-forest-900">{selected.size} selected</span>
          <div className="flex flex-wrap gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-3">
            <button type="button" onClick={() => runBulk(onBulkActivate)} className={`${quietButton} max-sm:px-2`}>
              Activate
            </button>
            <button type="button" onClick={() => runBulk(onBulkDeactivate)} className={`${quietButton} max-sm:px-2`}>
              Deactivate
            </button>
            <button type="button" onClick={() => runBulk(onBulkDelete)} className={`${quietButton} is-danger max-sm:px-2`}>
              Delete
            </button>
          </div>
        </div>
      ) : null}

      <div className="card space-y-5 p-5 sm:px-7 sm:py-6">
      {loading ? (
        <p className="py-10 text-center text-sm text-forest-600">Loading products...</p>
      ) : pageItems.length ? (
        <>
          <p className="text-[0.8125rem] text-forest-600">Changes to availability, waiting time and status are saved automatically.</p>
          <div className="overflow-x-auto">
            <table className="stack-table product-table w-full min-w-[680px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-[0.8125rem] font-medium text-forest-600">
                  <th className="w-8 pb-3 pr-3">
                    <input
                      type="checkbox"
                      aria-label="Select all products on this page"
                      checked={allOnPageSelected}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 cursor-pointer rounded border border-[#c9bfa8] accent-forest-900"
                    />
                  </th>
                  <th className="pb-3 pr-6">Product</th>
                  <th className="pb-3 pr-6">Price</th>
                  <th className="pb-3 pr-6">Availability</th>
                  <th className="pb-3 pr-6">Status</th>
                  <th className="relative pb-3 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((product) => (
                  <tr key={product.slug} className="border-t border-[#e7ddc6]">
                    <td data-stack="check" className="py-4 pr-4">
                      <input
                        type="checkbox"
                        aria-label={`Select ${product.name}`}
                        checked={selected.has(product.slug)}
                        onChange={() => toggleSelected(product.slug)}
                        className="h-4 w-4 cursor-pointer rounded border border-[#c9bfa8] accent-forest-900"
                      />
                    </td>
                    <td data-stack="lead" className="py-4 pr-6">
                      <div className="flex items-center gap-4">
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[#f2ecdc]">
                          {product.imageUrl ? <Image src={product.imageUrl} alt="" fill sizes="56px" className="object-cover" /> : null}
                        </div>
                        <div className="min-w-0">
                          <button type="button" onClick={() => onEdit(product)} className="block text-left text-[0.9375rem] max-lg:-my-2 max-lg:py-2 font-semibold leading-snug text-forest-900 hover:underline">
                            {product.name}
                          </button>
                          <p className="mt-0.5 text-[0.8125rem] leading-snug text-forest-600">{details(product)}</p>
                          {product.productCode ? <p className="whitespace-nowrap text-xs tabular-nums text-forest-500">{product.productCode}</p> : null}
                        </div>
                      </div>
                    </td>
                    <td data-label="Price" className="whitespace-nowrap py-4 pr-6 text-forest-900">
                      <div>Rp{product.priceIdr.toLocaleString("en-GB")}</div>
                      <div className="text-[0.8125rem] text-forest-600">
                        {product.priceUsdCents != null ? formatCurrency(product.priceUsdCents / 100, "USD") : "No USD price"}
                      </div>
                    </td>
                    <td data-stack="wide" className="py-4 pr-6">
                      <AvailabilityCell product={product} onSaved={onSaved} onError={onSaveError} />
                    </td>
                    <td data-label="Status" className="py-4 pr-6">
                      <PillDropdown
                        value={product.isActive ? "active" : "inactive"}
                        options={activeStateOptions}
                        pillClassName={activeStatePillClassName[product.isActive ? "active" : "inactive"]}
                        disabled={busySlug === product.slug}
                        onChange={(value) => (value === "active" ? onActivate(product) : onDeactivate(product))}
                      />
                    </td>
                    <td data-stack="actions" className="py-4 text-right">
                      <div className="flex justify-end gap-2">
                        <Link
                          href={`/catalogue/${product.slug}`}
                          target="_blank"
                          aria-label={`Preview ${product.name}`}
                          className="glass-icon-btn flex h-9 w-9 items-center justify-center rounded-full text-forest-700 md:max-xl:hidden"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => onEdit(product)}
                          aria-label={`Edit ${product.name}`}
                          className="glass-icon-btn flex h-9 w-9 items-center justify-center gap-2 rounded-full text-forest-700 max-md:h-10 max-md:w-auto max-md:px-5 max-md:text-sm max-md:font-semibold"
                        >
                          <Pencil className="h-4 w-4" />
                          <span className="md:hidden">Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={busySlug === product.slug}
                          onClick={() => onDelete(product)}
                          aria-label={`Delete ${product.name} permanently`}
                          className="glass-icon-btn is-danger flex h-9 w-9 items-center justify-center rounded-full text-red-600 disabled:opacity-50 md:max-xl:hidden"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={currentPage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={updatePageSize}
          />
        </>
      ) : (
        <p className="py-10 text-center text-sm text-forest-600">No products match.</p>
      )}
      </div>
    </div>
  );
}
