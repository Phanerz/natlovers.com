"use client";

import {SHORT_DESCRIPTION_MAX} from "@/lib/default-description";
import Link from "next/link";
import {FormEvent, ReactNode, useRef, useState} from "react";
import {ChevronLeft, ChevronRight, Copy, Eye, ExternalLink, RotateCcw, Trash2} from "lucide-react";
import {
  accessoryCategories,
  accessoryCategoryLabels,
  bagMaterials,
  handleLabels,
  materialLabels,
  productTypeLabels,
  shapeLabels,
  shopHandles,
  shopProductTypes,
  shopShapes,
  shopSizes,
  sizeLabels
} from "@/app/catalogue/shop-data";
import {summarizeBodyShapeDimensions} from "@/lib/body-shapes";
import {AvailabilityFields} from "./availability";
import {AdminBodyShape} from "./body-shape-types";
import {GlassToggle} from "./glass-toggle";
import {ImageDropzone} from "./image-dropzone";
import {ProductOptionsCard} from "./product-options-card";
import {CustomerActivityCard, PublishCard, SeoCard} from "./product-form-cards";
import {RichTextEditor} from "./rich-text-editor";
import {SelectField} from "./select-field";
import {PillMultiSelect, PillSingleSelect} from "./pill-select";
import {designInCode, displaySku, findDesignOwner, isDesignCode, materialCodes, shapeCodes, sizeCodes, skuProblem, suggestDesignAbbreviation} from "@/lib/product-sku";
import {bodyShapeLabel} from "@/lib/size-standard";
import {SectionCard} from "./section-card";
import {SkuField} from "./sku-field";
import {AdminProduct, ProductFormState, ProductStatus, bagSizeForForm, followAttributes, pickBody, skuPartsFromForm} from "./types";

const fieldClass =
  "w-full rounded-lg border border-[#d4c5ab] bg-[#fffdf9] px-4 py-3 text-base text-forest-900 outline-none focus:border-forest-400";

function CharCount({value, max}: {value: string; max: number}) {
  return (
    <p className={`text-right text-xs ${value.length > max ? "text-red-600" : "text-forest-500"}`}>
      {value.length} / {max}
    </p>
  );
}

const statusPillStyle: Record<ProductStatus, string> = {
  active: "bg-[#dcecd8] text-[#2b5c2a]",
  draft: "bg-[#eee1c4] text-forest-800",
  archived: "bg-[#e6e0d8] text-forest-500"
};

const statusPillLabel: Record<ProductStatus, string> = {active: "Active", draft: "Draft", archived: "Archived"};

// A body is required for a brand new Bag/Doll (enforced server-side in
// attributesForType), but an existing product migrated from the old
// Small/Medium/Large size system may still be unassigned  -  that option is
// only ever shown for a product that's already in that state, so a fresh
// create-mode form never lets an admin pick it back into "unassigned."
function BodyShapeField({
  bodyShapeId,
  bodyShapes,
  onChange
}: {
  bodyShapeId: string;
  bodyShapes: AdminBodyShape[];
  onChange: (value: string) => void;
}) {
  const active = bodyShapes.filter((shape) => !shape.isArchived || shape.id === bodyShapeId);

  if (!active.length) {
    return (
      <div className="rounded-lg border border-dashed border-[#d4c5ab] bg-[#fffdf9] px-4 py-3 text-sm text-forest-500">
        No body shapes in the catalog yet.{" "}
        <Link href="/mimin?tab=add-body-shape" className="font-semibold text-forest-700 underline underline-offset-2">
          Add one
        </Link>{" "}
        before saving this product.
      </div>
    );
  }

  return (
    <label className="block">
      <span className="sr-only">Body</span>
      <SelectField value={bodyShapeId} onChange={onChange}>
        {!bodyShapeId ? <option value="">Choose a body</option> : null}
        {active.map((shape) => (
          <option key={shape.id} value={shape.id}>
            {bodyShapeLabel(shape.name)} · {summarizeBodyShapeDimensions(shape)}
            {shape.inStock ? "" : " · out of stock"}
            {shape.isArchived ? " · archived" : ""}
          </option>
        ))}
      </SelectField>
    </label>
  );
}

// Small, Medium or Large, picked by the admin. Until one is picked, the size worked out from the
// body (lib/size-standard.ts) is the one selected, so there is a sensible starting point.
function BagSizeField({
  form,
  onChange,
  bodyShapes,
  error
}: {
  form: ProductFormState;
  onChange: (next: ProductFormState) => void;
  bodyShapes: AdminBodyShape[];
  error: string | null;
}) {
  const resolved = bagSizeForForm(form, bodyShapes);
  if (!resolved) return null;

  return (
    <div className="space-y-3">
      <PillSingleSelect
        bare
        label="Size"
        options={shopSizes}
        getLabel={(option) => sizeLabels[option].en}
        getCode={(option) => sizeCodes[option]}
        value={resolved.size}
        onChange={(sizeOverride) => onChange({...form, sizeOverride})}
      />
      {error ? <p data-form-problem className="text-sm font-medium text-red-600">{error}</p> : null}
    </div>
  );
}

// Numbered options read in numeric order (1, 2, 3...), whatever order the
// storefront filter lists them in.
const materialsByCode = [...bagMaterials].sort((a, b) => Number(materialCodes[a]) - Number(materialCodes[b]));

// One attribute per row: the name (and a short hint on how to choose) on the
// left, the choices on the right, hairlines between rows. Stacks on narrow
// screens. Every attribute reads the same way, so the section scans top to
// bottom instead of being a mix of columns and wrapped pills.
function AttributeRow({label, hint, children}: {label: string; hint?: string; children: ReactNode}) {
  return (
    <div className="grid gap-3 py-5 first:pt-0 last:pb-0 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-8">
      <div className="sm:pt-2">
        <span className="muted block">{label}</span>
        {hint ? <span className="mt-1 block text-xs text-forest-500">{hint}</span> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

// Fixed physical/taxonomic properties that drive the catalogue's own filter
// sidebar (Size, Shape, Handle type, Materials, Accessory sub-category) and
// the storefront's Dimensions accordion (Body)  -  distinct from Product
// Options (Customer Choices), which is what a customer actively
// chooses when buying. Size is a coarse admin-assigned browsing tag, not
// tied to Body's real measurements  -  see the comment on products.size in
// lib/db/schema.ts. Returns null for types with nothing left to show
// (Apparels) so the card itself can be skipped rather than rendered empty.
function AttributeFields({
  form,
  onChange,
  bodyShapes,
  sizeError
}: {
  form: ProductFormState;
  onChange: (next: ProductFormState) => void;
  bodyShapes: AdminBodyShape[];
  sizeError: string | null;
}) {
  const bodyRow = (
    <AttributeRow label="Body" hint="Sets the real dimensions">
      <BodyShapeField
        bodyShapeId={form.bodyShapeId}
        bodyShapes={bodyShapes}
        onChange={(value) => onChange(pickBody(form, value, bodyShapes))}
      />
    </AttributeRow>
  );

  const sizeRow = (
    <AttributeRow label="Size" hint="Choose one">
      <PillSingleSelect
        bare
        label="Size"
        options={shopSizes}
        getLabel={(option) => sizeLabels[option].en}
        getCode={(option) => sizeCodes[option]}
        value={form.size}
        onChange={(value) => onChange({...form, size: value})}
      />
    </AttributeRow>
  );

  if (form.productType === "Bags") {
    return (
      <div className="divide-y divide-[#eadfc9]">
        {bodyRow}
        <AttributeRow label="Material" hint="Choose one">
          <PillSingleSelect
            bare
            label="Material"
            options={materialsByCode}
            getLabel={(option) => (option === "Water Hyacinth" ? "Eceng" : materialLabels[option].en)}
            getCode={(option) => materialCodes[option]}
            value={form.materials[0] ?? null}
            onChange={(value) => onChange({...form, materials: [value]})}
          />
          {form.materials.length > 1 ? (
            <p className="mt-2 text-xs text-forest-500">
              This product has {form.materials.length} materials saved. Only one can be kept now, so picking one replaces
              the rest.
            </p>
          ) : null}
        </AttributeRow>
        <AttributeRow label="Shape" hint="Choose one">
          <PillSingleSelect
            bare
            label="Shape"
            options={shopShapes}
            getLabel={(option) => shapeLabels[option].en}
            getCode={(option) => shapeCodes[option]}
            value={form.shape}
            onChange={(value) => onChange({...form, shape: value})}
          />
        </AttributeRow>
        <AttributeRow label="Size" hint="Choose one">
          <BagSizeField form={form} onChange={onChange} bodyShapes={bodyShapes} error={sizeError} />
        </AttributeRow>
        <AttributeRow label="Handle" hint="Choose any that apply">
          <PillMultiSelect
            bare
            label="Handle"
            options={shopHandles}
            getLabel={(option) => handleLabels[option].en}
            value={form.handles}
            onChange={(value) => onChange({...form, handles: value})}
          />
        </AttributeRow>
      </div>
    );
  }

  if (form.productType === "Dolls") {
    return (
      <div className="divide-y divide-[#eadfc9]">
        {bodyRow}
        {sizeRow}
      </div>
    );
  }

  if (form.productType === "Accessories") {
    return (
      <AttributeRow label="Category" hint="Choose one">
        <PillSingleSelect
          bare
          label="Accessory category"
          options={accessoryCategories}
          getLabel={(option) => accessoryCategoryLabels[option].en}
          value={form.accessoryCategory}
          onChange={(value) => onChange({...form, accessoryCategory: value})}
        />
      </AttributeRow>
    );
  }

  return null;
}

export function ProductForm({
  mode,
  form,
  onChange,
  onSubmit,
  submitting,
  errorMessage,
  imageSlug,
  onCancel,
  product,
  onDeactivate,
  onActivate,
  onDelete,
  onDuplicate,
  onNavigate,
  hasPrev,
  hasNext,
  onPreview,
  previewing,
  bodyShapes,
  products
}: {
  mode: "create" | "edit";
  form: ProductFormState;
  // Also accepts an updater function (same shape as React's own
  // Dispatch<SetStateAction<...>>, which is what admin-dashboard.tsx passes
  // as setEditForm/setCreateForm)  -  several fields below need the latest
  // state read fresh rather than closing over a stale `form` snapshot from
  // whichever render scheduled the update.
  onChange: (next: ProductFormState | ((prev: ProductFormState) => ProductFormState)) => void;
  onSubmit: (event: FormEvent) => void;
  submitting: boolean;
  errorMessage: string | null;
  // Used only to name uploaded image blobs readably  -  doesn't need to be
  // the real, final slug (a create-mode product doesn't have one yet).
  imageSlug: string;
  onCancel?: () => void;
  // Edit-mode only  -  lets the form itself hide/unhide/delete the product
  // being edited, the same actions available from the list row.
  product?: AdminProduct;
  onDeactivate?: () => void;
  onActivate?: () => void;
  onDelete?: () => void;
  // Clones the current product into a new, unsaved create-mode draft.
  onDuplicate?: () => void;
  // Moves to the previous/next product in the current list order, staying
  // in the edit form.
  onNavigate?: (direction: -1 | 1) => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  // Stages the current (possibly unsaved) form state as a draft and opens
  // /catalogue/[slug]?preview=1 in a new tab  -  edit-mode only, since a
  // create-mode product has no slug/URL yet.
  onPreview?: () => void;
  previewing?: boolean;
  bodyShapes: AdminBodyShape[];
  // Every product, to keep each design code to one of them.
  products: AdminProduct[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [triedToSave, setTriedToSave] = useState(false);
  const [sizeError, setSizeError] = useState<string | null>(null);
  const showAttributes =
    form.productType === "Bags" || form.productType === "Dolls" || form.productType === "Accessories";
  const productUrl = product ? `natlovers.com/catalogue/${product.slug}` : null;

  // A new product, or one that already has a code, can't be saved with the
  // generated SKU half-built or with another product's design code; a legacy code
  // is kept as-is and a code-less existing product may stay code-less.
  const needsSku = !form.skuLegacyCode && (mode === "create" || Boolean(product?.productCode));
  const designOwner = needsSku ? findDesignOwner(form.skuDesign, products, product?.slug) : undefined;
  const skuIssue = !needsSku
    ? null
    : designOwner
      ? `The design code ${form.skuDesign} is already used by "${designOwner.name}".`
      : skuProblem(skuPartsFromForm(form, bodyShapes));
  // The code field already says what is wrong with a design code as it is typed.
  const saidByField = Boolean(designOwner) || (form.skuDesign.length > 0 && !isDesignCode(form.skuDesign));

  function handleSubmit(event: FormEvent) {
    setTriedToSave(true);

    // A bag needs a size (an existing one without any keeps saving as it is).
    const bag = bagSizeForForm(form, bodyShapes);
    const sizeProblem = bag && !bag.size && mode === "create" ? "Pick a size." : null;
    setSizeError(sizeProblem);

    if (skuIssue || sizeProblem) {
      event.preventDefault();
      // Save is at the end of the form, so bring the message into view.
      window.requestAnimationFrame(() =>
        formRef.current?.querySelector("[data-form-problem]")?.scrollIntoView({behavior: "smooth", block: "center"})
      );
      return;
    }
    onSubmit(event);
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="max-w-[78rem]">
      <div>
        <Link href="/mimin?tab=manage" className="inline-flex items-center gap-1 py-1.5 max-lg:min-h-11 text-sm font-medium text-forest-600 hover:text-forest-900">
          <ChevronLeft className="h-4 w-4" aria-hidden /> Products
        </Link>
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-3xl text-forest-900">{mode === "create" ? "Add product" : form.name.trim() || "Edit product"}</h1>
            {mode === "edit" ? (
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusPillStyle[form.status]}`}>
                {statusPillLabel[form.status]}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === "edit" && product ? (
              <Link
                href={`/catalogue/${product.slug}`}
                target="_blank"
                className="glass-btn-secondary flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium text-forest-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View product
              </Link>
            ) : null}

            {mode === "edit" && onPreview ? (
              <button
                type="button"
                onClick={onPreview}
                disabled={previewing}
                title="Stage your unsaved edits and open them in a new tab, admin-only, not visible to customers"
                className="glass-btn-secondary flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium text-forest-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Eye className="h-3.5 w-3.5" />
                {previewing ? "Opening..." : "Preview"}
              </button>
            ) : null}

            {onDuplicate ? (
              <button type="button" onClick={onDuplicate} className="glass-btn-secondary flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium text-forest-700">
                <Copy className="h-3.5 w-3.5" />
                Duplicate
              </button>
            ) : null}

            {onNavigate ? (
              <div className="glass-btn-secondary flex items-center overflow-hidden rounded-full">
                <button
                  type="button"
                  onClick={() => onNavigate(-1)}
                  disabled={!hasPrev}
                  aria-label="Previous product"
                  className="flex h-10 w-10 items-center justify-center text-forest-700 hover:bg-[#eee7d8] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="h-5 w-px bg-[#cdbfa6]" />
                <button
                  type="button"
                  onClick={() => onNavigate(1)}
                  disabled={!hasNext}
                  aria-label="Next product"
                  className="flex h-10 w-10 items-center justify-center text-forest-700 hover:bg-[#eee7d8] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="glass-btn-primary rounded-full px-6 py-2.5 text-sm font-semibold text-sand-50 disabled:cursor-not-allowed disabled:opacity-50 max-lg:hidden"
            >
              {submitting ? "Saving..." : mode === "create" ? "Save product" : "Save changes"}
            </button>
          </div>
        </div>
      </div>

      {errorMessage ? <p className="text-sm font-medium text-red-600">{errorMessage}</p> : null}

      {/* One column, in the order a product is put together, so it is filled in with a single scroll:
          photos, name, price, words, attributes, the code they build, options, making and stock,
          search listing, then status and Save. */}
      <SectionCard
        title="Photographs"
        description="Drag to change the order. The first one is the cover. Square pictures of 2000 × 2000 px work best."
        action={
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-forest-700">
            Customers can zoom in
            <GlassToggle
              checked={form.imageZoomEnabled}
              onChange={(checked) => onChange((prev) => ({...prev, imageZoomEnabled: checked}))}
              label="Enable image zoom"
            />
          </label>
        }
      >
        <ImageDropzone images={form.images} onImagesChange={(images) => onChange({...form, images})} slug={imageSlug} />
      </SectionCard>

      <SectionCard title="Name and category">
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="space-y-2 text-sm text-forest-700">
            <span className="muted">Product name</span>
            <input
              value={form.name}
              onChange={(event) => {
                const name = event.target.value;
                // Suggest a design abbreviation for a new product, but never
                // overwrite one the admin has typed themselves.
                onChange((prev) =>
                  mode === "create" && !prev.skuDesignTouched
                    ? {...prev, name, skuDesign: suggestDesignAbbreviation(name, products.flatMap((item) => designInCode(item.productCode) ?? []))}
                    : {...prev, name}
                );
              }}
              required
              className={fieldClass}
            />
          </label>

          <label className="space-y-2 text-sm text-forest-700">
            <span className="muted">{product ? "Web address" : "Web address (made on save)"}</span>
            <input
              value={product?.slug ?? ""}
              readOnly
              disabled
              className={`${fieldClass} cursor-not-allowed text-forest-500`}
            />
          </label>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className="space-y-2 text-sm text-forest-700">
            <span className="muted">Category</span>
            <SelectField
              value={form.productType}
              onChange={(value) => onChange((prev) => followAttributes(prev, {...prev, productType: value as ProductFormState["productType"]}, bodyShapes))}
            >
              {shopProductTypes.map((option) => (
                <option key={option} value={option}>
                  {productTypeLabels[option].en}
                </option>
              ))}
            </SelectField>
          </label>

          <label className="space-y-2 text-sm text-forest-700">
            <span className="muted">Collection</span>
            <input
              value={form.collections[0] ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                onChange((prev) => ({...prev, collections: value ? [value, ...prev.collections.slice(1)] : prev.collections.slice(1)}));
              }}
              className={fieldClass}
            />
          </label>

        </div>
      </SectionCard>

      <SectionCard title="Price" description="Each currency has its own fixed price. Nothing is converted.">
        {/* Two fixed prices, set by hand: nothing on the site is converted at an exchange rate. */}
        <div className="grid max-w-xl gap-4 sm:grid-cols-2">
          <label className="block space-y-2 text-sm text-forest-700">
            <span className="muted">Price in rupiah</span>
            <div className="flex items-center overflow-hidden rounded-lg border border-[#d4c5ab] bg-[#fffdf9] focus-within:border-forest-400">
              <span className="pl-4 text-base text-forest-500">Rp</span>
              <input
                type="number"
                min={1}
                value={form.priceIdr}
                onChange={(event) => onChange({...form, priceIdr: event.target.value})}
                required
                className="w-full min-w-0 bg-transparent py-3 pl-1 pr-4 text-base text-forest-900 outline-none"
              />
            </div>
          </label>
          <label className="block space-y-2 text-sm text-forest-700">
            <span className="muted">Price in US dollars</span>
            <div className="flex items-center overflow-hidden rounded-lg border border-[#d4c5ab] bg-[#fffdf9] focus-within:border-forest-400">
              <span className="pl-4 text-base text-forest-500">$</span>
              <input
                type="number"
                min={1}
                step="0.01"
                value={form.priceUsd}
                onChange={(event) => onChange({...form, priceUsd: event.target.value})}
                required
                className="w-full min-w-0 bg-transparent py-3 pl-1 pr-4 text-base text-forest-900 outline-none"
              />
            </div>
          </label>
        </div>
      </SectionCard>

      <SectionCard title="Description">
        <label className="block space-y-2 text-sm text-forest-700">
          <span className="muted">Short description (optional)</span>
          <textarea
            value={form.shortDescription}
            onChange={(event) => onChange({...form, shortDescription: event.target.value.slice(0, SHORT_DESCRIPTION_MAX)})}
            rows={2}
            className={fieldClass}
          />
          <CharCount value={form.shortDescription} max={SHORT_DESCRIPTION_MAX} />
        </label>

        {/* A div, not a <label>: a label forwards any click inside it (including the
            mouseup that ends a drag-selection) to its first labelable descendant,
            which here is the toolbar's Bold button. */}
        <div className="block space-y-2 text-sm text-forest-700">
          <span id="product-description-label" className="muted">
            Full description (optional)
          </span>
          <RichTextEditor
            labelledBy="product-description-label"
            value={form.description}
            onChange={(html) => onChange((prev) => ({...prev, description: html}))}
            maxLength={2000}
          />
        </div>
      </SectionCard>

      {showAttributes ? (
        <SectionCard
          title="Attributes"
          description="What the piece is made of, its body and its size. These also build the product code."
          action={
            // The live code, repeated here so it can be watched while the choices are made.
            <p className="text-sm text-forest-600" aria-live="polite">
              Product code
              <span className="mt-0.5 block font-mono text-sm tracking-wider text-forest-900">
                {form.skuLegacyCode ?? displaySku(skuPartsFromForm(form, bodyShapes))}
              </span>
            </p>
          }
        >
          <AttributeFields
            form={form}
            onChange={(next) => onChange(followAttributes(form, next, bodyShapes))}
            bodyShapes={bodyShapes}
            sizeError={sizeError}
          />
        </SectionCard>
      ) : null}

      <SectionCard title="Product code">
        <div className="space-y-2">
          <SkuField form={form} bodyShapes={bodyShapes} products={products} ownSlug={product?.slug} onChange={onChange} />
          {triedToSave && skuIssue ? (
            <p data-form-problem className={saidByField ? "h-0 overflow-hidden" : "text-sm font-medium text-red-600"} aria-hidden={saidByField}>
              {skuIssue}
            </p>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard title="Customer choices" description="Switch on only what customers may choose when they buy this product.">
        <ProductOptionsCard key={product?.slug ?? "new"} form={form} onChange={onChange} />
      </SectionCard>

      <SectionCard title="Availability" description="Whether the piece is finished and in stock, or made once it is ordered.">
        <AvailabilityFields form={form} onChange={onChange} />
      </SectionCard>

      <SeoCard form={form} onChange={onChange} productUrl={productUrl} />

      <PublishCard form={form} onChange={onChange} product={product} />

      {errorMessage ? <p role="alert" className="text-sm font-medium text-red-600">{errorMessage}</p> : null}

      <div className="flex flex-wrap gap-3 border-t border-[#d4c5ab] py-8 max-lg:hidden">
        <button
          type="submit"
          disabled={submitting}
          className="glass-btn-primary rounded-full px-8 py-3 text-sm font-semibold text-sand-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Saving..." : mode === "create" ? "Save product" : "Save changes"}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="glass-btn-secondary rounded-full px-6 py-3 text-sm font-semibold text-forest-800"
          >
            Cancel
          </button>
        ) : null}
      </div>

      {product ? <CustomerActivityCard product={product} /> : null}

      {mode === "edit" && product ? (
        <SectionCard title="Hide or delete" description="Hiding keeps the product and its history. Deleting removes it for good.">
          <div className="flex flex-wrap gap-3">
            {product.isActive ? (
              <button
                type="button"
                onClick={onDeactivate}
                className="glass-btn-secondary flex items-center gap-2 rounded-full px-5 py-3 text-sm font-medium text-forest-700"
              >
                <Eye className="h-4 w-4" />
                Hide from the shop
              </button>
            ) : (
              <button
                type="button"
                onClick={onActivate}
                className="glass-btn-secondary flex items-center gap-2 rounded-full px-5 py-3 text-sm font-medium text-forest-700"
              >
                <RotateCcw className="h-4 w-4" />
                Show in the shop
              </button>
            )}
            <button
              type="button"
              onClick={onDelete}
              className="glass-btn-secondary flex items-center gap-2 rounded-full px-5 py-3 text-sm font-medium is-danger"
            >
              <Trash2 className="h-4 w-4" />
              Delete permanently
            </button>
          </div>
        </SectionCard>
      ) : null}

      {/* Phones and tablets: Save stays at the bottom of the screen all the way down the form,
          so it never has to be hunted for. */}
      <div className="admin-save-bar lg:hidden">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="glass-btn-secondary rounded-full px-5 py-3.5 text-base font-medium text-forest-700"
          >
            Cancel
          </button>
        ) : null}
        <button
          type="submit"
          disabled={submitting}
          className="glass-btn-primary flex-1 rounded-full px-6 py-3.5 text-base font-semibold text-sand-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Saving..." : mode === "create" ? "Save product" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
