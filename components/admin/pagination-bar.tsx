"use client";

import {ChevronLeft, ChevronRight} from "lucide-react";
import {Dropdown} from "@/components/stockist/glass";

export const PAGE_SIZE_OPTIONS = [5, 10, 25, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];

export const DEFAULT_PAGE_SIZE: PageSize = 10;

// Shared "Show N per page" + Prev/Next footer for every admin list panel
// (Products, Body Shapes, Orders  -  deliberately not
// Customers, which has its own dedicated view, and not Hero Cards, whose
// drag-and-drop reordering needs the full list on screen at once to make
// sense). One component so every list paginates identically instead of
// five subtly different homegrown paginators.
export function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: PageSize;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: PageSize) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e7ddc6] pt-4">
      <div className="flex items-center gap-2.5 text-sm text-forest-600">
        Show
        <div className="pill-select w-28">
          <Dropdown label="Rows per page" align="center" options={PAGE_SIZE_OPTIONS.map((size) => ({value: String(size), label: String(size)}))} value={String(pageSize)} onChange={(value) => onPageSizeChange(Number(value) as PageSize)} />
        </div>
        <span>of {totalItems}</span>
      </div>

      {totalPages > 1 ? (
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            aria-label="Previous page"
            className="glass-icon-btn flex h-10 w-10 items-center justify-center rounded-full text-forest-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-xs text-forest-600">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page === totalPages}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            aria-label="Next page"
            className="glass-icon-btn flex h-10 w-10 items-center justify-center rounded-full text-forest-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
