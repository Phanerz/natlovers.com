"use client";

import {ReactNode} from "react";
import {
  DESIGN_RULE,
  SKU_DESIGN_LENGTH,
  cleanRegistration,
  designInCode,
  findDesignOwner,
  isDesignCode,
  normalizeDesign,
  normalizeVariant,
  skuSegments,
  suggestDesignAbbreviation
} from "@/lib/product-sku";
import type {AdminBodyShape} from "./body-shape-types";
import {AdminProduct, ProductFormState, skuPartsFromForm} from "./types";

// Colours live in .sku-* (globals.css) so dark mode can restyle every part;
// the hard-coded utility colours were remapped there and left digits unreadable.
const autoCell =
  "sku-cell flex h-9 min-w-9 items-center justify-center rounded-md px-2 font-mono text-[15px] tracking-wider select-none";
const pendingCell =
  "sku-cell-pending flex h-9 min-w-9 items-center justify-center rounded-md border border-dashed px-2 font-mono text-[15px] tracking-wider select-none";
const inputCell =
  "sku-input h-9 rounded-md border px-2 text-center font-mono text-[15px] uppercase tracking-wider outline-none focus:ring-2 focus:ring-forest-400/30";

// One part of the code with its name printed underneath, so the structure is
// readable at a glance without a separate legend to decode.
function Part({label, children, className = ""}: {label: string; children: ReactNode; className?: string}) {
  return (
    <div className={`flex flex-col items-center gap-1.5 ${className}`}>
      {children}
      <span className="sku-label text-[10px] font-medium uppercase tracking-[0.14em]">{label}</span>
    </div>
  );
}

// Each piece travels with the dash in front of it, so when the code wraps on a
// narrow screen a dash never dangles at the end of a line.
function Unit({children}: {children: ReactNode}) {
  return (
    <div className="flex items-start gap-2">
      {dash}
      {children}
    </div>
  );
}

// The four one-digit parts (Var, Material, Shape, Size) share one width and one
// gap, so the boxes sit at even intervals whatever their label length.
const EQUAL_PART = "w-[4.5rem] max-[379px]:w-12";

const dash = (
  <span className="sku-dash flex h-9 select-none items-center font-mono" aria-hidden>
    -
  </span>
);

// Sections the admin never types into are rendered as plain, read-only text
// (not disabled inputs), so the generated parts can't be edited by accident.
export function SkuField({
  form,
  bodyShapes,
  products,
  ownSlug,
  onChange
}: {
  form: ProductFormState;
  bodyShapes: AdminBodyShape[];
  products: AdminProduct[];
  ownSlug?: string;
  onChange: (updater: (prev: ProductFormState) => ProductFormState) => void;
}) {
  const owner = findDesignOwner(form.skuDesign, products, ownSlug);
  const short = form.skuDesign.length > 0 && !isDesignCode(form.skuDesign);
  const others = products.flatMap((product) => (product.slug === ownSlug ? [] : (designInCode(product.productCode) ?? [])));
  const suggestion = owner || short ? suggestDesignAbbreviation(form.name, others) : "";
  const offered = isDesignCode(suggestion) && !others.includes(suggestion) ? suggestion : null;
  const segments = skuSegments(skuPartsFromForm(form, bodyShapes));
  const byKey = Object.fromEntries(segments.map((segment) => [segment.key, segment]));

  function readOnly(key: string, hint: string, equal = false) {
    const segment = byKey[key];
    return (
      <Part label={segment.label} className={equal ? EQUAL_PART : ""}>
        <span className={`${segment.pending ? pendingCell : autoCell}${equal ? " w-10 px-0" : ""}`} title={`${segment.label}: ${hint}`}>
          {segment.value}
        </span>
      </Part>
    );
  }

  if (form.skuLegacyCode) {
    return (
      <div className="space-y-2 text-sm text-forest-700">
        <span className="muted">The code on the label (SKU)</span>
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#d4c5ab] bg-[#f7f1e2] px-4 py-3">
          <span className="font-mono text-[15px] tracking-wider text-forest-900">{form.skuLegacyCode}</span>
          <button
            type="button"
            onClick={() => onChange((prev) => ({...prev, skuLegacyCode: null}))}
            className="glass-btn-secondary rounded-full px-3 py-1 text-xs font-medium text-forest-700"
          >
            Regenerate from attributes
          </button>
        </div>
        <p className="text-xs text-forest-500">
          Saved code kept as-is; it doesn&apos;t follow the current structure or no longer matches this product&apos;s
          attributes.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2 text-sm text-forest-700">
      <span className="muted">The code on the label (SKU)</span>
      <div className="flex flex-wrap items-start gap-x-2 gap-y-3 rounded-lg border px-4 pb-3 pt-3.5 sku-box">
        {readOnly("brand", "brand identifier")}
        <Unit>{readOnly("category", "set automatically from the product category")}</Unit>
        <Unit>
          <Part label="Design">
            <input
              value={form.skuDesign}
              onChange={(event) =>
                onChange((prev) => ({
                  ...prev,
                  skuDesign: normalizeDesign(event.target.value),
                  skuDesignTouched: true
                }))
              }
              maxLength={SKU_DESIGN_LENGTH}
              aria-label="Design code, 4 letters"
              aria-invalid={Boolean(owner) || short}
              aria-describedby="design-code-note"
              title="Design: 4 letters, different for every product"
              className={`${inputCell} w-[4.75rem]${owner || short ? " is-wrong" : ""}`}
            />
          </Part>
        </Unit>
        <Unit>
          <div className="flex items-start gap-1">
            <Part label="Var" className={EQUAL_PART}>
              <input
                value={form.skuVariant}
                onChange={(event) =>
                  onChange((prev) => ({
                    ...prev,
                    skuVariant: normalizeVariant(event.target.value)
                  }))
                }
                inputMode="numeric"
                maxLength={1}
                aria-label="SKU variant digit"
                title="Variant: a single digit to tell versions of the same design apart"
                className={`${inputCell} w-10 px-0`}
              />
            </Part>
            {readOnly("material", "set automatically from the selected material", true)}
            {readOnly("shape", "set automatically from the selected shape", true)}
            {readOnly("size", "set automatically from the selected size", true)}
          </div>
        </Unit>
        <Unit>
          <Part label="Serial No.">
            <input
              value={form.skuRegistration}
              onChange={(event) =>
                onChange((prev) => ({
                  ...prev,
                  skuRegistration: cleanRegistration(event.target.value)
                }))
              }
              onFocus={(event) => event.target.select()}
              maxLength={4}
              aria-label="SKU serial number"
              title="Serial No.: XXXX until a real number is assigned"
              className={`${inputCell} w-[4.75rem]`}
            />
          </Part>
        </Unit>
      </div>
      <div id="design-code-note" role="status" className="min-h-5 text-[0.8125rem] leading-relaxed">
        {owner || short ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-medium text-red-700 dark:text-[#ff9d92]">
            {owner ? <span>{form.skuDesign} is already used by {owner.name}.</span> : <span>{DESIGN_RULE}</span>}
            {offered ? (
              <button
                type="button"
                onClick={() => onChange((prev) => ({...prev, skuDesign: offered, skuDesignTouched: true}))}
                className="font-semibold text-forest-900 underline underline-offset-4"
              >
                Use {offered}
              </button>
            ) : null}
          </p>
        ) : (
          <p className="text-forest-500">Design is 4 letters, different for every product. The shaded parts fill themselves in.</p>
        )}
      </div>
    </div>
  );
}
