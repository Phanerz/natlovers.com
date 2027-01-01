"use client";

import Link from "next/link";
import type {Route} from "next";
import {FormEvent, ReactNode, useEffect, useState} from "react";
import {Plus, X} from "lucide-react";
import {bagMaterials, materialLabels, productTypeLabels, shapeLabels, shopProductTypes, shopShapes, shopSizes, sizeLabels} from "@/app/catalogue/shop-data";
import {PhoneInput} from "@/components/phone-input";
import {GlassTabs} from "@/components/stockist/glass";
import {mainButton, quietButton} from "@/components/stockist/ui";
import {findDesignOwner, materialCodes, normalizeDesign, normalizeVariant, shapeCodes, sizeCodes} from "@/lib/product-sku";
import {jakartaDate, saleName, saleNumber, type SaleDocumentView, type SaleFormData, type SaleProductOption, type SaleView} from "@/lib/sale-shared";
import {PillSingleSelect} from "./pill-select";
import {ProductPicker, Stepper, type ProductChoice} from "./product-picker";
import {ProofFiles, SavedProof, send} from "./proof-files";
import {CUSTOM, SaleFormState, SaleLine, designOf, emptyLine, finalPrice, lineDiscount, lineSku, lineTotal, saleFormProblem} from "./sale-form-state";
import {SectionCard} from "./section-card";

const fieldClass = "h-11 w-full min-w-0 rounded-lg border border-[#d4c5ab] bg-[#fffdf9] px-3.5 text-base text-forest-900 outline-none focus:border-forest-400";
const areaClass = fieldClass.replace("h-11", "py-2.5");

export const formatRupiah = (value: number) => `Rp${value.toLocaleString("en-GB")}`;
const digits = (value: string) => value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10);
const grouped = (value: string) => (value ? Number(value).toLocaleString("en-GB") : "");

// A name above a field. Not a <label> where the field is made of several parts.
function Field({label, hint, group, children}: {label: string; hint?: ReactNode; group?: boolean; children: ReactNode}) {
  const Tag = group ? "div" : "label";
  return (
    <Tag className="block min-w-0 space-y-1.5">
      <span className="block text-sm font-medium text-forest-700">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-forest-600">{hint}</span> : null}
    </Tag>
  );
}

const Prefixed = ({children}: {children: ReactNode}) => (
  <span className="relative block">
    <span aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base text-forest-500">Rp</span>
    {children}
  </span>
);

const choicesFrom = (products: SaleProductOption[]): ProductChoice[] =>
  shopProductTypes.flatMap((type) =>
    products
      .filter((product) => product.productType === type)
      .map((product) => ({
        id: product.slug, name: product.name, code: product.productCode?.replace(/-X+$/, ""), image: product.image, section: productTypeLabels[type].en, price: formatRupiah(product.priceIdr),
        note: [product.stock === null ? "" : `${product.stock} in stock`, product.isActive ? "" : "Hidden from the shop"].filter(Boolean).join(" · ") || undefined
      }))
  );

// The name and kind of a piece that is not in the catalogue, and its SKU if it should have one.
function CustomPiece({line, products, onChange}: {line: SaleLine; products: SaleProductOption[]; onChange: (line: SaleLine) => void}) {
  const owner = findDesignOwner(designOf(line), products);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Product name"><input value={line.name} maxLength={160} onChange={(event) => onChange({...line, name: event.target.value})} className={fieldClass} /></Field>
        <Field label="Kind of product" group>
          <GlassTabs label="Kind of product" className="text-xs" value={line.productType} options={shopProductTypes.map((type) => ({value: type, label: productTypeLabels[type].en}))} onChange={(productType) => onChange({...line, productType})} />
        </Field>
      </div>
      {line.withSku ? (
        <div className="space-y-4">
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
            <Field label="Design code" hint={owner ? `Already used by ${owner.name}. Choose that product, or use another code.` : "Exactly 4 letters"}>
              <input value={designOf(line)} onChange={(event) => onChange({...line, design: normalizeDesign(event.target.value)})} className={fieldClass} />
            </Field>
            <Field label="Variant" hint="One digit"><input value={line.variant} inputMode="numeric" onChange={(event) => onChange({...line, variant: normalizeVariant(event.target.value)})} className={fieldClass} /></Field>
          </div>
        </div>
      ) : null}
      <button type="button" onClick={() => onChange({...line, withSku: !line.withSku})} className="text-sm font-medium text-forest-700 underline underline-offset-4">
        {line.withSku ? "No SKU for this piece" : "Give this piece an SKU"}
      </button>
    </div>
  );
}

function LineEditor({line, startOpen, removable, products, choices, nextSerial, onChange, onRemove}: {line: SaleLine; startOpen: boolean; removable: boolean; products: SaleProductOption[]; choices: ProductChoice[]; nextSerial: number; onChange: (line: SaleLine) => void; onRemove: () => void}) {
  const product = products.find((option) => option.slug === line.product) ?? null;
  const custom = line.product === CUSTOM;
  const sku = lineSku(line, products, nextSerial);
  const quantity = Number(line.quantity || 0);
  const discount = lineDiscount(line);
  return (
    <div className="space-y-4 border-t border-[#e7ddc6] pt-5 first:border-t-0 first:pt-0">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <ProductPicker
            choices={choices}
            value={line.product}
            empty="There are no products in the catalogue yet."
            startOpen={startOpen}
            other={{label: "Something that is not in the catalogue", onPick: () => onChange({...line, product: CUSTOM, price: "", discount: ""})}}
            otherName={custom ? line.name || "Another product" : undefined}
            // The price comes from the product. Another product starts without the discount of the one before.
            onChange={(slug) => onChange({...line, product: slug, price: String(products.find((option) => option.slug === slug)?.priceIdr ?? ""), discount: ""})}
          />
        </div>
        {removable ? (
          <button type="button" aria-label="Remove this product" onClick={onRemove} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-forest-600 hover:text-[#a4402b]"><X className="h-4 w-4" /></button>
        ) : null}
      </div>

      {custom ? <CustomPiece line={line} products={products} onChange={onChange} /> : null}

      {line.product ? (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-[9.5rem_minmax(0,1fr)_minmax(0,1fr)]">
            <Field label="Quantity" group><Stepper label="Quantity" value={line.quantity} onChange={(value) => onChange({...line, quantity: value})} /></Field>
            <Field label="Price each">
              <Prefixed><input value={grouped(line.price)} inputMode="numeric" aria-label="Price each in rupiah" onChange={(event) => onChange({...line, price: digits(event.target.value)})} className={`${fieldClass} pl-10 tabular-nums`} /></Prefixed>
            </Field>
            <div className="max-lg:col-span-2">
              <Field label="Discount on each (optional)" group>
                <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
                  <input
                    value={line.discountKind === "rupiah" ? grouped(line.discount) : line.discount}
                    inputMode={line.discountKind === "rupiah" ? "numeric" : "decimal"}
                    aria-label={line.discountKind === "rupiah" ? "Discount on each in rupiah" : "Discount in percent"}
                    placeholder={line.discountKind === "rupiah" ? "50,000" : "10"}
                    onChange={(event) => onChange({...line, discount: line.discountKind === "rupiah" ? digits(event.target.value) : (event.target.value.replace(",", ".").match(/^\d{0,3}(\.\d{0,2})?/)?.[0] ?? "")})}
                    className={`${fieldClass} tabular-nums`}
                  />
                  <GlassTabs label="Discount in" value={line.discountKind} options={[{value: "percent", label: "%", title: "Percent"}, {value: "rupiah", label: "Rp", title: "Rupiah"}]} onChange={(discountKind) => onChange({...line, discountKind, discount: ""})} />
                </div>
              </Field>
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 text-sm">
            <div className="min-w-0 text-xs text-forest-600">
              <p>{sku ? <>SKU <span className="break-all font-medium text-forest-800">{sku}</span></> : custom ? "No SKU. The sale number identifies it." : "This product has no SKU yet. The sale number identifies it."}</p>
              {product && product.stock !== null ? (
                <p className={quantity > product.stock ? "font-medium text-[#a4402b]" : ""}>
                  {quantity > product.stock ? `Only ${product.stock} recorded in stock. It can still be saved; the stock becomes 0.` : `Stock after this sale: ${product.stock - quantity}`}
                </p>
              ) : null}
            </div>
            <p className="ml-auto text-right tabular-nums">
              {discount ? (
                <span className="block text-xs text-forest-600">
                  {formatRupiah(Number(line.price || 0))} less {discount.kind === "percent" ? `${discount.value}%` : formatRupiah(discount.value)} = <span className="font-semibold text-forest-900">{formatRupiah(finalPrice(line))} each</span>
                </span>
              ) : null}
              <span className="text-base font-semibold text-forest-900">{formatRupiah(lineTotal(line))}</span>
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
}

// Logs a new direct sale, or corrects one already logged (`editing`). What was sold is fixed once
// logged, because its number is already out in the world.
export function SaleForm({
  form,
  onChange,
  onSubmit,
  onCancel,
  data,
  editing,
  submitting,
  errorMessage,
  onRemoveDocument
}: {
  form: SaleFormState;
  onChange: (form: SaleFormState) => void;
  onSubmit: (another: boolean) => void;
  onCancel: () => void;
  data: SaleFormData;
  editing: SaleView | null;
  submitting: string | null;
  errorMessage: string | null;
  onRemoveDocument: (document: SaleDocumentView) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [nota, setNota] = useState({day: jakartaDate(), number: data.nota});
  // The line just added opens its product window by itself.
  const [added, setAdded] = useState<string | null>(null);
  const choices = choicesFrom(data.products);
  const total = form.lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const before = form.lines.reduce((sum, line) => sum + Number(line.price || 0) * Number(line.quantity || 0), 0);
  const set = (patch: Partial<SaleFormState>) => {
    setProblem(null);
    onChange({...form, ...patch});
  };

  useEffect(() => setNota({day: jakartaDate(), number: data.nota}), [data.nota]);
  // Another day has its own count, so its next nota number is asked for.
  const {soldOn} = form;
  useEffect(() => {
    if (editing || !soldOn || soldOn === nota.day) return;
    let stopped = false;
    void send<{nota: string}>(`/api/admin/sales/form?on=${soldOn}`, {cache: "no-store"}).then((result) => {
      if (!stopped && result.data) setNota({day: soldOn, number: result.data.nota});
    });
    return () => {
      stopped = true;
    };
  }, [soldOn, nota.day, editing]);

  function submit(another: boolean) {
    const found = saleFormProblem(form);
    setProblem(found);
    if (!found) onSubmit(another);
  }

  const message = problem ?? errorMessage;
  const number = editing ? saleName(editing) : soldOn ? saleNumber(soldOn, data.nextSerial) : "";

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit(false);
      }}
      noValidate
      className="max-w-[72rem]"
    >
      <h1 className="pb-4 font-display text-3xl text-forest-900">{editing ? `Edit sale ${number}` : "Log a sale"}</h1>
      <SectionCard
        title="Sale details"
        description={editing ? "The sale number stays as it is." : "For a retail sale made directly to a customer, for example over WhatsApp."}
        action={
          editing ? undefined : (
            <Link href={"/stockist/sales/new" as Route} className="text-sm font-medium text-forest-700 underline underline-offset-4">Sold by a hotel or store? Record it here</Link>
          )
        }
      >
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Date of sale"><input value={form.soldOn} type="date" max={jakartaDate()} onChange={(event) => set({soldOn: event.target.value})} className={fieldClass} /></Field>
          <Field label="Sale number" hint="Given automatically" group><output className="flex h-11 items-center text-lg font-semibold tabular-nums text-forest-900">{number}</output></Field>
          <Field
            label="Nota number (optional)"
            group
            hint={
              form.nota === null ? "Date, then the count of that day. You can change it."
              : editing ? undefined
              : <button type="button" onClick={() => set({nota: null})} className="font-medium text-forest-700 underline underline-offset-4">Use {nota.number} again</button>
            }
          >
            <input aria-label="Nota number" value={form.nota ?? (soldOn === nota.day ? nota.number : "")} maxLength={80} autoComplete="off" onChange={(event) => set({nota: event.target.value})} className={`${fieldClass} tabular-nums`} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Customer">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Name"><input value={form.buyerName} maxLength={160} autoComplete="off" onChange={(event) => set({buyerName: event.target.value})} className={fieldClass} /></Field>
          <Field label="Phone number (optional)" group><PhoneInput compact value={form.buyerPhone} onChange={(buyerPhone) => set({buyerPhone})} /></Field>
        </div>
        <Field label="Delivery address (optional)"><textarea value={form.address} rows={2} maxLength={500} onChange={(event) => set({address: event.target.value})} className={areaClass} /></Field>
      </SectionCard>

      {editing ? null : (
        <SectionCard title="Products" description="The price comes from the catalogue. With a discount, the price after the discount is the one recorded.">
          <div className="space-y-5">
            {form.lines.map((line) => (
              <LineEditor
                key={line.key}
                line={line}
                startOpen={line.key === added}
                removable={form.lines.length > 1}
                products={data.products}
                choices={choices}
                nextSerial={data.nextSerial}
                onChange={(next) => set({lines: form.lines.map((item) => (item.key === next.key ? next : item))})}
                onRemove={() => set({lines: form.lines.filter((item) => item.key !== line.key)})}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-[#e7ddc6] pt-5">
            <button
              type="button"
              disabled={form.lines.length >= 50}
              onClick={() => {
                const line = emptyLine();
                setAdded(line.key);
                set({lines: [...form.lines, line]});
              }}
              className={quietButton}
            >
              <Plus className="h-4 w-4" /> Add another product
            </button>
            <dl className="ml-auto grid grid-cols-[auto_auto] items-baseline gap-x-6 gap-y-1 text-right text-sm tabular-nums text-forest-700">
              {before !== total ? (
                <>
                  <dt>Before discount</dt><dd>{formatRupiah(before)}</dd>
                  <dt>Discount</dt><dd>−{formatRupiah(before - total)}</dd>
                </>
              ) : null}
              <dt className="font-medium text-forest-900">Total</dt><dd className="text-xl font-semibold text-forest-900">{formatRupiah(total)}</dd>
            </dl>
          </div>
        </SectionCard>
      )}

      <SectionCard title="Proof" description="Optional. The nota, the transfer receipt, a screenshot of the WhatsApp chat or the resi. It can also be added later. Only admins can open it.">
        {editing?.documents.map((document) => <SavedProof key={document.id} saleId={editing.id} document={document} disabled={Boolean(submitting)} onRemove={() => onRemoveDocument(document)} />)}
        <ProofFiles files={form.files} onChange={(files) => set({files})} saved={editing?.documents.length ?? 0} />
      </SectionCard>

      <SectionCard title="Note" description="Optional. Anything to remember about this sale.">
        <textarea aria-label="Note" value={form.note} rows={3} maxLength={1000} onChange={(event) => set({note: event.target.value})} className={areaClass} />
      </SectionCard>

      <div className="space-y-4 border-t border-[#e7ddc6] pt-6">
        {message ? <p role="alert" className="text-sm font-medium text-[#a4402b]">{message}</p> : null}
        <div className={`grid gap-3 ${editing ? "sm:max-w-md sm:grid-cols-2" : "sm:max-w-2xl sm:grid-cols-3"}`}>
          <button type="submit" disabled={Boolean(submitting)} className={`${mainButton} h-11`}>{submitting ?? (editing ? "Save changes" : "Save sale")}</button>
          {editing ? null : <button type="button" disabled={Boolean(submitting)} onClick={() => submit(true)} className={`${quietButton} h-11 whitespace-nowrap`}>Save and log another</button>}
          <button type="button" disabled={Boolean(submitting)} onClick={onCancel} className={`${quietButton} h-11`}>Cancel</button>
        </div>
      </div>
    </form>
  );
}
