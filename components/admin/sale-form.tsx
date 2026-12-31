"use client";

import Link from "next/link";
import type {Route} from "next";
import {FormEvent, ReactNode, useRef, useState} from "react";
import {Paperclip, Plus, X} from "lucide-react";
import {bagMaterials, materialLabels, productTypeLabels, shapeLabels, shopProductTypes, shopShapes, shopSizes, sizeLabels} from "@/app/catalogue/shop-data";
import {materialCodes, normalizeDesign, normalizeVariant, shapeCodes, sizeCodes} from "@/lib/product-sku";
import {
  MAX_DOCUMENTS_PER_SALE,
  formatSerial,
  isHotelChannel,
  jakartaDate,
  manualSaleChannels,
  saleChannelLabels,
  saleDocumentKindLabels,
  saleDocumentKinds,
  type SaleDocumentKind,
  type SaleHotelOption,
  type SaleProductOption,
  type SaleView
} from "@/lib/sale-shared";
import {PillSingleSelect} from "./pill-select";
import {SectionCard} from "./section-card";
import {SelectField} from "./select-field";
import {CUSTOM, SaleFormState, SaleLine, designOf, emptyLine, lineSku, lineTotal, saleFormProblem} from "./sale-form-state";

const fieldClass =
  "w-full rounded-lg border border-[#d4c5ab] bg-[#fffdf9] px-4 py-3 text-base text-forest-900 outline-none focus:border-forest-400";

export const formatRupiah = (value: number) => `Rp${value.toLocaleString("en-GB")}`;

function Field({label, hint, children}: {label: string; hint?: string; children: ReactNode}) {
  return (
    <label className="block min-w-0 space-y-2">
      <span className="muted block">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-forest-500">{hint}</span> : null}
    </label>
  );
}

function LineEditor({
  line,
  index,
  removable,
  products,
  nextSerial,
  onChange,
  onRemove
}: {
  line: SaleLine;
  index: number;
  removable: boolean;
  products: SaleProductOption[];
  nextSerial: number;
  onChange: (line: SaleLine) => void;
  onRemove: () => void;
}) {
  const product = products.find((option) => option.slug === line.product) ?? null;
  const custom = line.product === CUSTOM;
  const sku = lineSku(line, products, nextSerial);
  const quantity = Number(line.quantity || 0);

  function pickProduct(value: string) {
    const picked = products.find((option) => option.slug === value);
    // The catalogue price is a starting point; the price actually agreed can be typed over it.
    onChange({...line, product: value, price: picked ? String(picked.priceIdr) : ""});
  }

  return (
    <div className="space-y-5 rounded-xl border border-[#d4c5ab] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold text-forest-900">Product {index + 1}</span>
        {removable ? (
          <button type="button" onClick={onRemove} className="text-xs font-semibold text-red-700 hover:text-red-900">
            Remove
          </button>
        ) : null}
      </div>

      <Field label="Product">
        <SelectField value={line.product} onChange={pickProduct}>
          <option value="">Choose a product</option>
          {shopProductTypes.map((type) => {
            const options = products.filter((option) => option.productType === type);
            return options.length ? (
              <optgroup key={type} label={productTypeLabels[type].en}>
                {options.map((option) => (
                  <option key={option.slug} value={option.slug}>
                    {option.name}
                    {option.isActive ? "" : " (hidden from the shop)"}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
          <optgroup label="Something else">
            <option value={CUSTOM}>Not in the catalogue</option>
          </optgroup>
        </SelectField>
      </Field>

      {custom ? (
        <div className="space-y-5">
          <PillSingleSelect
            label="Product type"
            options={shopProductTypes}
            getLabel={(option) => productTypeLabels[option].en}
            value={line.productType}
            onChange={(productType) => onChange({...line, productType})}
          />
          <Field label="Product name">
            <input value={line.name} maxLength={160} onChange={(event) => onChange({...line, name: event.target.value})} className={fieldClass} />
          </Field>
          {line.productType === "Bags" ? (
            <>
              <PillSingleSelect label="Material" options={bagMaterials} getLabel={(option) => (option === "Water Hyacinth" ? "Eceng" : materialLabels[option].en)} getCode={(option) => materialCodes[option]} value={line.material} onChange={(material) => onChange({...line, material})} />
              <PillSingleSelect label="Shape" options={shopShapes} getLabel={(option) => shapeLabels[option].en} getCode={(option) => shapeCodes[option]} value={line.shape} onChange={(shape) => onChange({...line, shape})} />
            </>
          ) : null}
          {line.productType === "Bags" || line.productType === "Dolls" ? (
            <PillSingleSelect label="Size" options={shopSizes} getLabel={(option) => sizeLabels[option].en} getCode={(option) => sizeCodes[option]} value={line.size} onChange={(size) => onChange({...line, size})} />
          ) : null}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Design code" hint="Up to 4 letters or numbers">
              <input value={designOf(line)} onChange={(event) => onChange({...line, design: normalizeDesign(event.target.value)})} className={fieldClass} />
            </Field>
            <Field label="Variant" hint="One digit">
              <input value={line.variant} inputMode="numeric" onChange={(event) => onChange({...line, variant: normalizeVariant(event.target.value)})} className={fieldClass} />
            </Field>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-4">
        <Field label="Quantity">
          <input value={line.quantity} inputMode="numeric" onChange={(event) => onChange({...line, quantity: event.target.value.replace(/\D/g, "").slice(0, 3)})} className={fieldClass} />
        </Field>
        <Field label="Price each (Rp)">
          <input
            value={line.price ? Number(line.price).toLocaleString("en-GB") : ""}
            inputMode="numeric"
            onChange={(event) => onChange({...line, price: event.target.value.replace(/\D/g, "").slice(0, 10)})}
            className={fieldClass}
          />
        </Field>
      </div>

      {line.product ? (
        <div className="space-y-1 text-sm text-forest-700">
          <p>
            SKU: <span className="break-all font-semibold text-forest-900">{sku ?? (custom ? "complete the choices above" : "this product has no code yet, so only the number is kept")}</span>
          </p>
          {product && product.stock !== null ? (
            <p className={quantity > product.stock ? "font-medium text-red-600" : "text-forest-500"}>
              {quantity > product.stock ? `Only ${product.stock} in stock. You can still save; stock will go to 0.` : `Stock goes from ${product.stock} to ${product.stock - quantity}.`}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// Logs a new sale, or corrects the details of one already logged (`editing`). What was sold is
// fixed once logged, because its number is already out in the world.
export function SaleForm({
  form,
  onChange,
  onSubmit,
  onCancel,
  products,
  hotels,
  nextSerial,
  editing,
  submitting,
  errorMessage
}: {
  form: SaleFormState;
  onChange: (form: SaleFormState) => void;
  onSubmit: () => void;
  onCancel: () => void;
  products: SaleProductOption[];
  hotels: SaleHotelOption[];
  nextSerial: number;
  editing: SaleView | null;
  submitting: string | null;
  errorMessage: string | null;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const toHotel = isHotelChannel(form.channel);
  const hotel = hotels.find((option) => option.id === form.locationId) ?? null;
  // A hotel since taken off the map: its name is still on the record.
  const savedHotelName = editing && !editing.locationId ? editing.locationName : null;
  const total = form.lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const set = (patch: Partial<SaleFormState>) => onChange({...form, ...patch});

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const found = saleFormProblem(form, savedHotelName);
    setProblem(found);
    if (!found) onSubmit();
  }

  function addFiles(list: FileList | null) {
    const added = Array.from(list ?? []).map((file) => ({key: crypto.randomUUID(), file, kind: "nota" as SaleDocumentKind}));
    set({files: [...form.files, ...added].slice(0, MAX_DOCUMENTS_PER_SALE)});
    if (fileInput.current) fileInput.current.value = "";
  }

  const message = problem ?? errorMessage;

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto max-w-4xl space-y-6">
      <SectionCard
        title={editing ? `Edit sale ${formatSerial(editing.serial)}` : "Log a sale"}
        description={editing ? "The products and the number stay as they are." : `This sale will be number ${formatSerial(nextSerial)}.`}
      >
        {editing && isHotelChannel(editing.channel) ? (
          <PillSingleSelect label="Kind of sale" options={manualSaleChannels.filter(isHotelChannel)} getLabel={(option) => saleChannelLabels[option]} value={form.channel} onChange={(channel) => set({channel})} />
        ) : (
          // Hotel sales have one place, so none is ever counted twice.
          <p className="text-sm text-forest-600">
            For a direct sale to a customer. Sales to or through a hotel or store are recorded in the{" "}
            <Link href={"/stockist" as Route} className="font-semibold text-forest-700 underline underline-offset-2">
              stockist portal
            </Link>
            .
          </p>
        )}

        {toHotel ? (
          <div className="space-y-2">
            <Field label="Hotel">
              <SelectField value={form.locationId} onChange={(locationId) => set({locationId})}>
                <option value="">{savedHotelName ?? "Choose a hotel"}</option>
                {hotels.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                    {option.isActive ? "" : " (hidden on the map)"}
                  </option>
                ))}
              </SelectField>
            </Field>
            <p className="text-xs text-forest-500">
              {hotel ? `${hotel.address}. ` : ""}These are the places on your map.{" "}
              <Link href={"/mimin/outlets" as Route} className="font-semibold text-forest-700 underline underline-offset-2">
                Add a hotel
              </Link>
            </p>
          </div>
        ) : null}

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={toHotel ? "Contact person (optional)" : "Sold to"}>
            <input value={form.buyerName} maxLength={160} onChange={(event) => set({buyerName: event.target.value})} className={fieldClass} />
          </Field>
          <Field label="Phone (optional)">
            <input value={form.buyerPhone} type="tel" maxLength={60} onChange={(event) => set({buyerPhone: event.target.value})} className={fieldClass} />
          </Field>
          <Field label="Date of sale">
            <input value={form.soldOn} type="date" max={jakartaDate()} onChange={(event) => set({soldOn: event.target.value})} className={fieldClass} />
          </Field>
          <Field label="Nota number (optional)">
            <input value={form.referenceNumber} maxLength={80} onChange={(event) => set({referenceNumber: event.target.value})} className={fieldClass} />
          </Field>
        </div>
        {toHotel ? null : (
          <Field label="Sent to, address (optional)">
            <textarea value={form.address} rows={2} maxLength={500} onChange={(event) => set({address: event.target.value})} className={fieldClass} />
          </Field>
        )}
      </SectionCard>

      {editing ? null : (
        <SectionCard title="Products">
          <div className="space-y-4">
            {form.lines.map((line, index) => (
              <LineEditor
                key={line.key}
                line={line}
                index={index}
                removable={form.lines.length > 1}
                products={products}
                nextSerial={nextSerial}
                onChange={(next) => set({lines: form.lines.map((item) => (item.key === next.key ? next : item))})}
                onRemove={() => set({lines: form.lines.filter((item) => item.key !== line.key)})}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={form.lines.length >= 50}
              onClick={() => set({lines: [...form.lines, emptyLine()]})}
              className="flex items-center gap-1.5 rounded-full border border-[#d4c5ab] px-4 py-2.5 text-sm font-semibold text-forest-700"
            >
              <Plus className="h-4 w-4" /> Add another product
            </button>
            <p className="text-sm text-forest-700">
              Total <span className="ml-1 text-lg font-semibold text-forest-900">{formatRupiah(total)}</span>
            </p>
          </div>
        </SectionCard>
      )}

      <SectionCard title={editing ? "Note" : "Proof and note"} description={editing ? undefined : "Nota, kwitansi, an email or any other proof. PDF or photo, up to 4 MB each. Only admins can open these."}>
        {editing ? null : (
          <div className="space-y-3">
            {form.files.map((item) => (
              <div key={item.key} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#d4c5ab] p-3">
                <Paperclip className="h-4 w-4 shrink-0 text-forest-500" />
                <span className="min-w-0 flex-1 basis-32 truncate text-sm text-forest-900">{item.file.name}</span>
                <select
                  value={item.kind}
                  aria-label={`Kind of proof for ${item.file.name}`}
                  onChange={(event) => set({files: form.files.map((file) => (file.key === item.key ? {...file, kind: event.target.value as SaleDocumentKind} : file))})}
                  className="rounded-full border border-[#d4c5ab] bg-[#fffdf9] px-3 py-1.5 text-xs font-medium text-forest-800 outline-none focus:border-forest-400"
                >
                  {saleDocumentKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {saleDocumentKindLabels[kind]}
                    </option>
                  ))}
                </select>
                <button type="button" aria-label={`Remove ${item.file.name}`} onClick={() => set({files: form.files.filter((file) => file.key !== item.key)})} className="p-1 text-forest-600 hover:text-red-700">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
            {form.files.length < MAX_DOCUMENTS_PER_SALE ? (
              <label className="flex w-fit cursor-pointer items-center gap-1.5 rounded-full border border-[#d4c5ab] px-4 py-2.5 text-sm font-semibold text-forest-700 focus-within:border-forest-400">
                <Paperclip className="h-4 w-4" /> Add files
                <input ref={fileInput} type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => addFiles(event.target.files)} className="sr-only" />
              </label>
            ) : null}
          </div>
        )}
        <Field label="Note (optional)">
          <textarea value={form.note} rows={3} maxLength={1000} onChange={(event) => set({note: event.target.value})} className={fieldClass} />
        </Field>
      </SectionCard>

      {message ? (
        <p role="alert" className="text-sm font-medium text-red-600">
          {message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={Boolean(submitting)} className="glass-btn-primary rounded-full px-6 py-3 text-sm font-semibold text-sand-50 disabled:cursor-not-allowed disabled:opacity-60">
          {submitting ?? (editing ? "Save changes" : "Save sale")}
        </button>
        <button type="button" disabled={Boolean(submitting)} onClick={onCancel} className="rounded-full border border-[#d4c5ab] px-6 py-3 text-sm font-semibold text-forest-700">
          Cancel
        </button>
      </div>
    </form>
  );
}
