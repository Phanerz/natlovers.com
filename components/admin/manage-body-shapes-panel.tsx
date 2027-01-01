"use client";

import {GlassTabs} from "@/components/stockist/glass";
import {bodyShapeLabel} from "@/lib/size-standard";
import {useEffect, useMemo, useState} from "react";
import {ArchiveRestore, Archive as ArchiveIcon, Circle, Pencil, Search, Square} from "lucide-react";
import {bodyShapeMeasurements} from "@/lib/body-shapes";
import {DEFAULT_PAGE_SIZE, PageSize, PaginationBar} from "./pagination-bar";
import {AdminBodyShape} from "./body-shape-types";

type ShapeTypeFilter = "all" | "box" | "round";

function ShapeTypeIcon({shapeType}: {shapeType: "box" | "round"}) {
  return shapeType === "round" ? (
    <Circle className="h-4 w-4 shrink-0 text-forest-500" />
  ) : (
    <Square className="h-4 w-4 shrink-0 text-forest-500" />
  );
}

function Row({
  shape,
  onEdit,
  onArchive,
  onUnarchive,
  busy
}: {
  shape: AdminBodyShape;
  onEdit: (shape: AdminBodyShape) => void;
  onArchive: (shape: AdminBodyShape) => void;
  onUnarchive: (shape: AdminBodyShape) => void;
  busy: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#e7ddc6] bg-[#fffdf9] px-4 py-3.5 transition-colors duration-150 hover:bg-[#f6efdd]">
      <ShapeTypeIcon shapeType={shape.shapeType} />

      <div className="min-w-[10rem] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[0.9375rem] font-semibold text-forest-900">{bodyShapeLabel(shape.name)}</p>
          {!shape.inStock ? (
            <span className="rounded-full bg-[#f6ddc9] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#8a4a1f]">
              Out of stock
            </span>
          ) : null}
          {shape.isArchived ? (
            <span className="rounded-full bg-[#e6e0d8] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-forest-500">
              Archived
            </span>
          ) : null}
        </div>
        {shape.notes ? <p className="mt-0.5 text-xs text-forest-500">{shape.notes}</p> : null}
      </div>

      {/* Every measurement is named, so nobody has to remember what a bare number stands for. */}
      <dl className="flex shrink-0 flex-wrap justify-end gap-x-5 gap-y-1 text-right">
        {bodyShapeMeasurements(shape).length ? (
          bodyShapeMeasurements(shape).map((item) => (
            <div key={item.label}>
              <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-forest-500">{item.label}</dt>
              <dd className="text-sm font-semibold text-forest-900">{item.value}</dd>
            </div>
          ))
        ) : (
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-forest-500">Size</dt>
            <dd className="text-sm text-forest-500">Not recorded yet</dd>
          </div>
        )}
      </dl>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => onEdit(shape)}
          aria-label={`Edit ${shape.name}`}
          className="glass-icon-btn flex h-9 w-9 items-center justify-center rounded-full text-forest-700"
        >
          <Pencil className="h-4 w-4" />
        </button>
        {shape.isArchived ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onUnarchive(shape)}
            aria-label={`Unarchive ${shape.name}`}
            className="glass-icon-btn flex h-9 w-9 items-center justify-center rounded-full text-forest-700 disabled:opacity-50"
          >
            <ArchiveRestore className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => onArchive(shape)}
            aria-label={`Archive ${shape.name}`}
            className="glass-icon-btn is-danger flex h-9 w-9 items-center justify-center rounded-full text-red-600 disabled:opacity-50"
          >
            <ArchiveIcon className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function ManageBodyShapesPanel({
  shapes,
  loading,
  onEdit,
  onArchive,
  onUnarchive,
  busyId
}: {
  shapes: AdminBodyShape[];
  loading: boolean;
  onEdit: (shape: AdminBodyShape) => void;
  onArchive: (shape: AdminBodyShape) => void;
  onUnarchive: (shape: AdminBodyShape) => void;
  busyId: string | null;
}) {
  const [query, setQuery] = useState("");
  const [shapeTypeFilter, setShapeTypeFilter] = useState<ShapeTypeFilter>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);

  const archivedCount = useMemo(() => shapes.filter((shape) => shape.isArchived).length, [shapes]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return shapes
      .filter((shape) => showArchived || !shape.isArchived)
      .filter((shape) => shapeTypeFilter === "all" || shape.shapeType === shapeTypeFilter)
      .filter((shape) => !term || `${shape.name} ${bodyShapeLabel(shape.name)}`.toLowerCase().includes(term));
  }, [shapes, query, shapeTypeFilter, showArchived]);

  useEffect(() => {
    setPage(1);
  }, [query, shapeTypeFilter, showArchived, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="card space-y-5 p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search bodies by name"
            placeholder="Search"
            className="w-full rounded-full border border-[#d4c5ab] bg-[#fffdf9] py-2.5 pl-11 pr-4 text-sm text-forest-900 outline-none focus:border-forest-400"
          />
        </div>

        <GlassTabs
          label="Shape"
          className="w-full sm:w-72"
          value={shapeTypeFilter}
          onChange={setShapeTypeFilter}
          options={[
            {value: "all", label: "All"},
            {value: "box", label: "Box"},
            {value: "round", label: "Round"}
          ]}
        />

        {archivedCount ? (
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-forest-600">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.target.checked)}
              className="h-4 w-4 cursor-pointer rounded border border-[#c9bfa8] accent-forest-900"
            />
            Show {archivedCount} archived
          </label>
        ) : null}
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-forest-600">Loading body shapes...</p>
      ) : pageItems.length ? (
        <>
          <div className="admin-rows">
            {pageItems.map((shape) => (
              <Row
                key={shape.id}
                shape={shape}
                onEdit={onEdit}
                onArchive={onArchive}
                onUnarchive={onUnarchive}
                busy={busyId === shape.id}
              />
            ))}
          </div>
          <PaginationBar
            page={currentPage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </>
      ) : shapes.length ? (
        <p className="py-10 text-center text-sm text-forest-600">No body shapes match.</p>
      ) : (
        <p className="py-10 text-center text-sm text-forest-600">No body shapes yet.</p>
      )}
    </div>
  );
}
