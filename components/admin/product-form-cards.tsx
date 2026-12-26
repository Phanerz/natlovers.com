"use client";

import {useState} from "react";
import {Pencil} from "lucide-react";
import {ActivityFeed} from "./activity-feed";
import {GlassToggle} from "./glass-toggle";
import {PillDropdown} from "./pill-dropdown";
import {SectionCard} from "./section-card";
import {AdminProduct, ProductFormState, ProductStatus} from "./types";

const fieldClass =
  "w-full rounded-lg border border-[#d4c5ab] bg-[#fffdf9] px-3.5 py-2.5 text-sm text-forest-900 outline-none focus:border-forest-400 disabled:cursor-not-allowed disabled:opacity-50";

const statusOptions: {value: ProductStatus; label: string}[] = [
  {value: "active", label: "Active"},
  {value: "draft", label: "Draft"},
  {value: "archived", label: "Archived"}
];

const statusPillClassName: Record<ProductStatus, string> = {
  active: "bg-[#dcecd8] text-[#2b5c2a]",
  draft: "bg-[#eee1c4] text-forest-800",
  archived: "bg-[#e6e0d8] text-forest-500"
};

function Field({label, children}: {label: string; children: React.ReactNode}) {
  return (
    <label className="block space-y-1.5 text-sm text-forest-700">
      <span className="muted">{label}</span>
      {children}
    </label>
  );
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "Not published yet";
  return new Date(iso).toLocaleString(undefined, {dateStyle: "medium", timeStyle: "short"});
}

type FormChange = (next: ProductFormState | ((prev: ProductFormState) => ProductFormState)) => void;

export function InventoryCard({form, onChange}: {
  form: ProductFormState;
  onChange: FormChange;
}) {
  const tracksInventory = form.stock.trim() !== "";
  return (
    <SectionCard title="Inventory">
      <label className="flex cursor-pointer items-center justify-between gap-4">
        <span className="text-sm font-medium text-forest-900">Track inventory</span>
        <GlassToggle
          checked={tracksInventory}
          onChange={(checked) => onChange((prev) => ({...prev, stock: checked ? "0" : ""}))}
          label="Track inventory"
        />
      </label>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Stock quantity">
          <input
            type="number"
            min={0}
            value={form.stock}
            disabled={!tracksInventory}
            onChange={(event) => onChange((prev) => ({...prev, stock: event.target.value}))}
            className={fieldClass}
          />
        </Field>
        <Field label="Low stock threshold (optional)">
          <input
            type="number"
            min={0}
            value={form.lowStockThreshold}
            disabled={!tracksInventory}
            onChange={(event) => onChange((prev) => ({...prev, lowStockThreshold: event.target.value}))}
            className={fieldClass}
          />
        </Field>
      </div>
    </SectionCard>
  );
}

export function SeoCard({
  form,
  onChange,
  productUrl
}: {
  form: ProductFormState;
  onChange: FormChange;
  // The storefront address, for the preview only  -  null until the first save makes a slug.
  productUrl: string | null;
}) {
  const [editingSeo, setEditingSeo] = useState(false);
  const previewTitle = form.metaTitle.trim() || form.name.trim() || "Untitled product";
  const previewDescription =
    form.metaDescription.trim() || form.shortDescription.trim() || "No description provided yet.";
  return (
    <SectionCard
      title="Search Listing (SEO)"
      action={
        <button
          type="button"
          onClick={() => setEditingSeo((open) => !open)}
          className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-forest-700 hover:text-forest-900"
        >
          <Pencil className="h-3.5 w-3.5" />
          Edit SEO
        </button>
      }
    >
      <p className="muted">Search engine listing preview</p>
      <div className="rounded-lg border border-[#d4c5ab] bg-white p-3">
        <p className="truncate text-xs text-[#1a0dab]">{productUrl ?? "natlovers.com/catalogue/..."}</p>
        <p className="mt-0.5 truncate text-base text-[#1a0dab]">{previewTitle}</p>
        <p className="mt-0.5 line-clamp-2 text-sm text-[#4d5156]">{previewDescription}</p>
      </div>

      {editingSeo ? (
        <>
          <Field label="Meta title">
            <input
              value={form.metaTitle}
              onChange={(event) => onChange((prev) => ({...prev, metaTitle: event.target.value}))}
              className={fieldClass}
            />
          </Field>
          <Field label="Meta description">
            <textarea
              value={form.metaDescription}
              onChange={(event) => onChange((prev) => ({...prev, metaDescription: event.target.value}))}
              rows={3}
              className={fieldClass}
            />
          </Field>
        </>
      ) : null}
    </SectionCard>
  );
}

export function PublishCard({
  form,
  onChange,
  product
}: {
  form: ProductFormState;
  onChange: FormChange;
  // Undefined until the first save. Published on and Last edited are set automatically, never typed in.
  product?: AdminProduct;
}) {
  return (
    <SectionCard title="Publish">
      {/* A div, not Field's <label>: a label would forward any click on its
          text or menu padding to the dropdown trigger. */}
      <div className="flex flex-wrap items-center gap-3 text-sm text-forest-700">
        <span className="muted">Status</span>
        <PillDropdown
          value={form.status}
          options={statusOptions}
          pillClassName={statusPillClassName[form.status]}
          onChange={(value) => onChange((prev) => ({...prev, status: value}))}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Published on">
          <p className="rounded-lg border border-[#d4c5ab] bg-[#f2ecdc] px-3.5 py-2.5 text-sm text-forest-600">
            {formatDate(product?.publishedAt)}
          </p>
        </Field>
        <Field label="Last edited">
          <p className="rounded-lg border border-[#d4c5ab] bg-[#f2ecdc] px-3.5 py-2.5 text-sm text-forest-600">
            {product ? formatDate(product.updatedAt) : "Not saved yet"}
          </p>
        </Field>
      </div>
    </SectionCard>
  );
}

export function CustomerActivityCard({product}: {product: AdminProduct}) {
  return (
    <SectionCard title="Customer activity">
      <p className="muted">Who ordered, bagged or liked this piece lately</p>
      <ActivityFeed productSlug={product.slug} variant="card" limit={8} />
    </SectionCard>
  );
}
