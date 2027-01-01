"use client";

import {useRouter} from "next/navigation";
import {useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode} from "react";
import {Paperclip, Plus, X} from "lucide-react";
import {useConfirm} from "@/components/admin/use-confirm";
import {productTypeLabels, type ShopProductType} from "@/app/catalogue/shop-data";
import {ProductPicker, Stepper, type ProductChoice} from "@/components/admin/product-picker";
import {ProofFiles, SavedProof, send, shrinkPhoto, uploadProof, type PendingFile} from "@/components/admin/proof-files";
import {jakartaDate, storeReceipt, type SaleDocumentView} from "@/lib/sale-shared";
import {addComment, cancelBill, countStock, createBill, deleteDelivery, deleteFile, importTable, recordSale, saveDelivery, saveProduct, saveStockist, setArchived, setPaid, showSaved, updateSale, validateDelivery, voidSale, type Result} from "@/lib/stockist/actions";
import type {ProductOption, StockistOption} from "@/lib/stockist/read";
import {dealTypeLabels, dealTypes, isSarinah, lineAmounts, rupiah, soldAt, suggestedVendorPrice, type DealType, type DeliveryKind} from "@/lib/stockist/shared";
import {MapPlace} from "./map-place";
import type {Pin} from "./pin-map";
import {Dropdown, GlassTabs} from "./glass";
import {useQuickSave} from "./quick-save";
import {fieldClass, mainButton, quietButton, to} from "./ui";
import {usePending} from "./use-pending";

// Every form and button in the portal. The server checks everything again (lib/stockist/write.ts).

const OFFLINE = "Could not reach the server. Please try again.";

// Runs a change, shows what went wrong, and stays busy until the updated page is on screen.
export function useSave() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = usePending();
  const running = useRef(false);
  function save<T>(work: () => Promise<Result<T>>, then?: (data: T) => string | void): Promise<boolean> {
    // Set the instant a button is pressed, so a fast second press can't send it again.
    if (running.current) return Promise.resolve(false);
    running.current = true;
    setError(null);
    return new Promise((resolve) => {
      start(async () => {
        const result = await work().catch((): Result<T> => ({error: OFFLINE}));
        running.current = false;
        if (result.error !== undefined) {
          setError(result.error);
          return resolve(false);
        }
        const href = then?.(result.data as T);
        if (href) start(() => router.push(to(href)));
        resolve(true);
      });
    });
  }
  return {save, error, setError, busy};
}

export const Problem = ({children}: {children: string | null}) =>
  children ? (
    <p role="alert" className="text-sm font-medium text-[#a4402b]">
      {children}
    </p>
  ) : null;

export function Field({label, hint, wide, children}: {label: string; hint?: string; wide?: boolean; children: ReactNode}) {
  return (
    <label className={`block min-w-0 space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}>
      <span className="block text-sm font-medium text-forest-700">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-forest-500">{hint}</span> : null}
    </label>
  );
}

// The same, for a control made of several parts.
const Part = ({label, children}: {label: string; children: ReactNode}) => (
  <div className="block min-w-0 space-y-1.5">
    <span className="block text-sm font-medium text-forest-700">{label}</span>
    {children}
  </div>
);
const Notice = ({children}: {children: string | null}) => (children ? <p role="status" className="text-sm font-medium text-[#8a4a1f]">{children}</p> : null);

const digits = (value: string) => value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10);
function Money({value, onChange, label}: {value: string; onChange: (value: string) => void; label?: string}) {
  return (
    <span className="relative block">
      <span aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base text-forest-500">Rp</span>
      <input inputMode="numeric" aria-label={label} value={value ? Number(value).toLocaleString("en-GB") : ""} onChange={(event) => onChange(digits(event.target.value))} className={`${fieldClass} pl-10 tabular-nums`} />
    </span>
  );
}
function Whole({value, onChange, label}: {value: string; onChange: (value: string) => void; label?: string}) {
  return <input inputMode="numeric" aria-label={label} value={value} onChange={(event) => onChange(digits(event.target.value).slice(0, 4))} className={`${fieldClass} tabular-nums`} />;
}
function Percent({value, onChange, label}: {value: string; onChange: (value: string) => void; label?: string}) {
  return (
    <span className="relative block">
      <input inputMode="decimal" aria-label={label} value={value} onChange={(event) => onChange(event.target.value.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 6))} className={`${fieldClass} pr-9 tabular-nums`} />
      <span aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-forest-500">%</span>
    </span>
  );
}
const number = (value: string): number | null => (value.trim() && Number.isFinite(Number(value)) ? Number(value) : null);

function StockistSelect({stockists, value, onChange}: {stockists: StockistOption[]; value: string; onChange: (id: string) => void}) {
  const shown = stockists.filter((stockist) => stockist.isActive || stockist.id === value);
  const groups = [...new Set(shown.map((stockist) => stockist.groupName ?? ""))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  return (
    <Dropdown
      look="field"
      placeholder="Select a stockist"
      value={value}
      onChange={onChange}
      options={groups.flatMap((group) => shown.filter((stockist) => (stockist.groupName ?? "") === group).map((stockist) => ({value: stockist.id, label: stockist.name, group: groups.length > 1 ? group || "Hotels" : undefined})))}
    />
  );
}

// The products that can be sold at one outlet, each with its photo: the main catalogue everywhere, and the
// Sarinah database at Sarinah only.
const choicesFor = (products: ProductOption[], outlet: StockistOption | undefined, note: (product: ProductOption) => Pick<ProductChoice, "note" | "price">): ProductChoice[] => {
  if (!outlet) return [];
  const both = isSarinah(outlet.groupName);
  return products
    .filter((product) => soldAt(outlet.groupName, product))
    .sort((a, b) => Number(!a.productSlug) - Number(!b.productSlug))
    .map((product) => ({
      id: product.id, name: product.name, code: product.code, image: product.image,
      section: !product.productSlug ? "Sarinah database" : both ? "Main catalogue" : (productTypeLabels[product.productType as ShopProductType]?.en ?? "Main catalogue"),
      ...note(product)
    }));
};
const CHOOSE_FIRST = "Choose the outlet first. What it can sell is listed here after that.";
// What to say when the outlet was changed to one that can't sell a product already on the form.
const notHere = (names: string[], outlet: string) => `${names.join(", ")} ${names.length === 1 ? "is" : "are"} from the Sarinah database, so ${names.length === 1 ? "it was" : "they were"} taken off. Choose from the main catalogue for ${outlet}.`;

// ---------------------------------------------------------------------------
// Stockist and product
// ---------------------------------------------------------------------------

type StockistValues = {id: string; name: string; reportName: string | null; groupName: string | null; dealType: string; sharePct: number | null; taxPct: number; address: string | null; contactName: string | null; phone: string | null; email: string | null; notes: string | null; onMap: boolean; latitude: number | null; longitude: number | null};
export function StockistForm({stockist, groups}: {stockist?: StockistValues; groups: string[]}) {
  const {save, error, busy} = useSave();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    name: stockist?.name ?? "", reportName: stockist?.reportName ?? "", groupName: stockist?.groupName ?? "", dealType: (stockist?.dealType ?? "consignment") as DealType, sharePct: stockist?.sharePct?.toString() ?? "", taxPct: (stockist?.taxPct ?? 11).toString(),
    address: stockist?.address ?? "", contactName: stockist?.contactName ?? "", phone: stockist?.phone ?? "", email: stockist?.email ?? "", notes: stockist?.notes ?? "", onMap: stockist?.onMap ?? true
  });
  const [pin, setPin] = useState<Pin | null>(stockist && stockist.latitude !== null && stockist.longitude !== null ? {latitude: stockist.latitude, longitude: stockist.longitude} : null);
  const [place, setPlace] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => {
    setForm((current) => ({...current, ...patch}));
    setSaved(false);
  };
  const putPin = useCallback((next: Pin) => {
    setPin(next);
    setPlace(null);
    setSaved(false);
  }, []);
  const text = (name: "name" | "reportName" | "groupName" | "address" | "contactName" | "phone" | "email", list?: string) => <input value={form[name]} list={list} onChange={(event) => set({[name]: event.target.value})} className={fieldClass} />;
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await save(
      () => saveStockist({...form, ...(pin ?? {}), id: stockist?.id, sharePct: number(form.sharePct), taxPct: number(form.taxPct)}),
      (id) => (stockist ? undefined : `/stockist/locations/${id}`)
    );
    setSaved(ok);
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">{text("name")}</Field>
        <Field label="Address">{text("address")}</Field>
        <Field label="Arrangement">
          <Dropdown look="field" value={form.dealType} onChange={(deal) => set({dealType: deal as DealType})} options={dealTypes.map((deal) => ({value: deal, label: dealTypeLabels[deal]}))} />
        </Field>
        <Field label="Natlovers share"><Percent value={form.sharePct} onChange={(sharePct) => set({sharePct})} /></Field>
      </div>
      <div className="space-y-3 border-t border-[#e7ddc6] pt-5">
        <label className="flex items-start gap-2.5 text-sm font-medium text-forest-800">
          <input type="checkbox" checked={form.onMap} onChange={(event) => set({onMap: event.target.checked})} className="mt-0.5 h-5 w-5 accent-[#344332]" />
          <span>Show on the Outlets map of the website<span className="block text-xs font-normal text-forest-500">Visitors see the name, the address and the pin.</span></span>
        </label>
        {form.onMap ? <MapPlace address={form.address} pin={pin} onPin={putPin} message={place} onMessage={setPlace} /> : null}
      </div>
      <details className="border-t border-[#e7ddc6] pt-4">
        <summary className="w-fit cursor-pointer py-1.5 max-lg:py-3 text-sm font-semibold text-forest-700">More details</summary>
        <div className="grid gap-4 pt-3 sm:grid-cols-2">
          <Field label="Contact person">{text("contactName")}</Field>
          <Field label="Phone">{text("phone")}</Field>
          <Field label="Email">{text("email")}</Field>
          <Field label="Group" hint="The company it belongs to, so its branches add up together.">
            {text("groupName", "stockist-groups")}
            <datalist id="stockist-groups">{groups.map((group) => <option key={group} value={group} />)}</datalist>
          </Field>
          <Field label="Name in their sales report" hint="Only if their report calls it something else.">{text("reportName")}</Field>
          <Field label="Tax in the price"><Percent value={form.taxPct} onChange={(taxPct) => set({taxPct})} /></Field>
          <Field label="Notes" wide><textarea rows={3} value={form.notes} onChange={(event) => set({notes: event.target.value})} className={fieldClass} /></Field>
        </div>
      </details>
      <Problem>{error}</Problem>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={mainButton}>{busy ? "Saving..." : stockist ? "Save changes" : "Add stockist"}</button>
        {saved && !busy ? <span role="status" className="text-sm text-forest-600">Saved</span> : null}
      </div>
    </form>
  );
}

type ProductValues = {id: string; code: string; name: string; variant: string | null; description: string | null; productSlug: string | null; images: string[]; retailPriceIdr: number; vendorPriceIdr: number};
export function ProductForm({product, catalogue}: {product?: ProductValues; catalogue: {slug: string; name: string}[]}) {
  const {save, error, setError, busy} = useSave();
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    code: product?.code ?? "", name: product?.name ?? "", variant: product?.variant ?? "", description: product?.description ?? "", productSlug: product?.productSlug ?? "", images: product?.images ?? [],
    retail: product?.retailPriceIdr.toString() ?? "", vendor: product?.vendorPriceIdr.toString() ?? "", status: "validated"
  });
  const set = (patch: Partial<typeof form>) => {
    setForm((current) => ({...current, ...patch}));
    setSaved(false);
  };
  async function addPhotos(files: File[]) {
    setUploading(true);
    setError(null);
    for (const file of files.slice(0, 8 - form.images.length)) {
      const data = new FormData();
      data.set("file", await shrinkPhoto(file));
      data.set("slug", "stockist");
      const answer = await fetch("/api/admin/products/images", {method: "POST", body: data}).then((response) => response.json()).catch(() => ({error: OFFLINE}));
      if (answer.url) setForm((current) => ({...current, images: [...current.images, answer.url]}));
      else setError(`${file.name}: ${answer.error ?? OFFLINE}`);
    }
    setSaved(false);
    setUploading(false);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const {retail, vendor, ...rest} = form;
    const ok = await save(() => saveProduct({...rest, id: product?.id, retailPriceIdr: number(retail), vendorPriceIdr: number(vendor)}), (id) => (product ? undefined : `/stockist/products/${id}`));
    setSaved(ok);
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" hint="The stockist's code, or the code on your nota."><input value={form.code} onChange={(event) => set({code: event.target.value})} className={fieldClass} /></Field>
        <Field label="Name"><input value={form.name} onChange={(event) => set({name: event.target.value})} className={fieldClass} /></Field>
        <Field label="Retail price"><Money value={form.retail} onChange={(retail) => set({retail})} /></Field>
        <div className="space-y-1.5">
          <Field label="Natlovers revenue"><Money value={form.vendor} onChange={(vendor) => set({vendor})} /></Field>
          {form.retail && Number(form.vendor) !== suggestedVendorPrice(Number(form.retail)) ? (
            <button type="button" onClick={() => set({vendor: String(suggestedVendorPrice(Number(form.retail)))})} className="text-xs font-medium text-forest-700 underline underline-offset-2 max-lg:py-3 max-lg:text-sm">
              Use {rupiah(suggestedVendorPrice(Number(form.retail)))} (60% after 11% tax)
            </button>
          ) : null}
        </div>
        <Field label="Variant (optional)"><input value={form.variant} onChange={(event) => set({variant: event.target.value})} className={fieldClass} /></Field>
        <Field label="Same piece on the website (optional)" hint="Pieces sent out then come off the website's stock. Adding a product here never puts it on the website.">
          <Dropdown look="field" value={form.productSlug} onChange={(productSlug) => set({productSlug})} options={[{value: "", label: "Only for stockists"}, ...catalogue.map((item) => ({value: item.slug, label: item.name}))]} />
        </Field>
        <Field label="Description" wide><textarea rows={3} value={form.description} onChange={(event) => set({description: event.target.value})} className={fieldClass} /></Field>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-forest-700">Photos</p>
        <div className="flex flex-wrap gap-3">
          {form.images.map((url) => (
            <div key={url} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="h-28 w-28 rounded-lg border border-[#d4c5ab] object-cover" />
              <button type="button" aria-label="Remove photo" onClick={() => set({images: form.images.filter((image) => image !== url)})} className="absolute right-1 top-1 grid h-8 w-8 max-lg:h-10 max-lg:w-10 place-items-center rounded-full border border-[#d4c5ab] bg-[#fffdf9] text-forest-800">
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
          {form.images.length < 8 ? (
            <label className="grid h-28 w-28 cursor-pointer place-items-center rounded-lg border border-dashed border-[#d4c5ab] text-center text-xs font-medium text-forest-700 focus-within:border-forest-400">
              {uploading ? "Uploading..." : "Add photos"}
              <input type="file" multiple disabled={uploading} accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (files.length) void addPhotos(files);
              }} />
            </label>
          ) : null}
        </div>
      </div>
      <Problem>{error}</Problem>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy || uploading} className={mainButton}>{busy ? "Saving..." : product ? "Save changes" : "Add product"}</button>
        {saved && !busy ? <span role="status" className="text-sm text-forest-600">Saved</span> : null}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Delivery and return
// ---------------------------------------------------------------------------

type Stock = Record<string, Record<string, number>>;
type DeliveryLine = {key: string; productId: string; quantity: string; price: string};
type DeliveryValues = {id: string; stockistId: string; dealType: string; internalReference: string | null; deliveredOn: string; note: string | null; items: {id: string; productId: string; quantity: number; unitPriceIdr: number}[]};

export function DeliveryForm({kind, stockists, products, stock, delivery, stockistId = ""}: {kind: DeliveryKind; stockists: StockistOption[]; products: ProductOption[]; stock: Stock; delivery?: DeliveryValues; stockistId?: string}) {
  const {save, error, busy} = useSave();
  const [key] = useState(() => crypto.randomUUID());
  const blank = (): DeliveryLine => ({key: crypto.randomUUID(), productId: "", quantity: "1", price: ""});
  const [form, setForm] = useState({
    stockistId: delivery?.stockistId ?? stockistId, dealType: (delivery?.dealType ?? stockists.find((stockist) => stockist.id === stockistId)?.dealType ?? "consignment") as DealType,
    deliveredOn: delivery?.deliveredOn ?? jakartaDate(), internalReference: delivery?.internalReference ?? "", note: delivery?.note ?? ""
  });
  const [lines, setLines] = useState<DeliveryLine[]>(() => delivery?.items.map((item) => ({key: item.id, productId: item.productId, quantity: String(item.quantity), price: String(item.unitPriceIdr)})) ?? [blank()]);
  const isReturn = kind === "return";
  const priced = !isReturn && form.dealType === "beli_putus";
  const there = stock[form.stockistId] ?? {};
  const [added, setAdded] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const change = (id: string, patch: Partial<DeliveryLine>) => setLines((current) => current.map((line) => (line.key === id ? {...line, ...patch} : line)));
  const outlet = stockists.find((stockist) => stockist.id === form.stockistId);
  const choices = (line: DeliveryLine): ProductChoice[] =>
    isReturn
      // Whatever is there can come back.
      ? choicesFor(products.filter((product) => product.id === line.productId || there[product.id] > 0), outlet && {...outlet, groupName: "Sarinah"}, (product) => ({note: `${there[product.id] ?? 0} there`}))
      : choicesFor(products.filter((product) => product.id === line.productId || product.isActive), outlet, (product) => ({price: rupiah(product.vendorPriceIdr)}));
  function chooseOutlet(id: string) {
    const next = stockists.find((stockist) => stockist.id === id);
    const wrong = isReturn ? [] : products.filter((product) => lines.some((line) => line.productId === product.id) && !soldAt(next?.groupName, product));
    if (wrong.length) setLines(lines.map((line) => (wrong.some((product) => product.id === line.productId) ? {...line, productId: "", price: ""} : line)));
    setNotice(wrong.length ? notHere(wrong.map((product) => product.name), next?.name ?? "") : null);
    setForm({...form, stockistId: id, dealType: (next?.dealType ?? form.dealType) as DealType});
  }
  const total = lines.reduce((sum, line) => sum + Number(line.price || 0) * Number(line.quantity || 0), 0);
  async function submit(event: FormEvent) {
    event.preventDefault();
    await save(
      () => saveDelivery({...form, id: delivery?.id, idempotencyKey: key, kind, items: lines.map((line) => ({productId: line.productId, quantity: number(line.quantity), unitPriceIdr: priced ? number(line.price) : Number(line.price || 0)}))}),
      (id) => (delivery ? undefined : `/stockist/deliveries/${id}`)
    );
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={isReturn ? "Returned from" : "Sent to"}>
          <StockistSelect stockists={stockists} value={form.stockistId} onChange={chooseOutlet} />
        </Field>
        <Field label="Date"><input type="date" value={form.deliveredOn} onChange={(event) => setForm({...form, deliveredOn: event.target.value})} className={fieldClass} /></Field>
        {isReturn ? null : (
          <Field label="Arrangement" hint={priced ? "Becomes a sale as soon as it is received." : "Stays Natlovers' stock until it is sold."}>
            <Dropdown look="field" value={form.dealType} onChange={(deal) => setForm({...form, dealType: deal as DealType})} options={dealTypes.map((deal) => ({value: deal, label: dealTypeLabels[deal]}))} />
          </Field>
        )}
        <Field label="Your own number (optional)"><input value={form.internalReference} onChange={(event) => setForm({...form, internalReference: event.target.value})} className={fieldClass} /></Field>
      </div>
      <div className="space-y-3">
        <p className="text-sm font-medium text-forest-700">Products</p>
        <Notice>{notice}</Notice>
        {lines.map((line) => (
          <div key={line.key} className={`grid items-end gap-3 border-t border-[#e7ddc6] pt-3 ${priced ? "grid-cols-[9rem_minmax(0,1fr)_2.75rem] lg:grid-cols-[minmax(0,1fr)_9rem_11rem_2.75rem]" : "grid-cols-[minmax(0,1fr)_2.75rem] sm:grid-cols-[minmax(0,1fr)_9rem_2.75rem]"}`}>
            <div className={`col-span-full ${priced ? "lg:col-span-1" : "sm:col-span-1"}`}>
              <ProductPicker
                choices={choices(line)}
                value={line.productId}
                startOpen={line.key === added}
                empty={!outlet ? CHOOSE_FIRST : isReturn ? "Nothing is recorded there." : "Add products on the Products page first."}
                onChange={(id) => change(line.key, {productId: id, price: String(products.find((product) => product.id === id)?.vendorPriceIdr ?? "")})}
              />
            </div>
            <Part label="Pieces"><Stepper label="Pieces" most={9999} value={line.quantity} onChange={(quantity) => change(line.key, {quantity})} /></Part>
            {priced ? <Field label="Price each"><Money value={line.price} onChange={(price) => change(line.key, {price})} /></Field> : null}
            <button type="button" disabled={lines.length === 1} aria-label="Remove this product" onClick={() => setLines(lines.filter((item) => item.key !== line.key))} className="grid h-11 w-11 place-items-center rounded-full text-forest-600 hover:text-[#a4402b] disabled:opacity-30">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => { const line = blank(); setAdded(line.key); setLines([...lines, line]); }} className={quietButton}><Plus className="h-4 w-4" /> Add another product</button>
          {priced ? <p className="text-sm text-forest-700">Total <span className="text-lg font-semibold text-forest-900">{rupiah(total)}</span></p> : null}
        </div>
      </div>
      <Field label="Note (optional)"><textarea rows={2} value={form.note} onChange={(event) => setForm({...form, note: event.target.value})} className={fieldClass} /></Field>
      <Problem>{error}</Problem>
      <button type="submit" disabled={busy} className={mainButton}>{busy ? "Saving..." : delivery ? "Save changes" : isReturn ? "Save return" : "Save delivery"}</button>
    </form>
  );
}

export function ReceiveForm({id, isReturn, sells, items}: {id: string; isReturn: boolean; sells: boolean; items: {id: string; code: string; name: string; quantity: number}[]}) {
  const {save, error, busy} = useSave();
  const [counts, setCounts] = useState<Record<string, string>>(() => Object.fromEntries(items.map((item) => [item.id, String(item.quantity)])));
  const {confirm, dialog} = useConfirm();
  async function submit(event: FormEvent) {
    event.preventDefault();
    const sure = await confirm({
      title: isReturn ? "Did this return arrive?" : "Did this delivery arrive?",
      description: sells ? "It becomes an outright purchase and can't be edited afterwards." : "The stock changes now, and it can't be edited afterwards.",
      confirmLabel: "Mark as received"
    });
    if (sure) await save(() => validateDelivery(id, items.map((item) => ({itemId: item.id, received: number(counts[item.id] ?? "")}))));
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="text-sm text-forest-600">{isReturn ? "Count what came back to the studio." : "Fill in how many the stockist confirmed receiving."}</p>
      <ul>
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-4 border-t border-[#e7ddc6] py-3">
            <span className="min-w-0 text-sm text-forest-900">{item.name}<span className="block text-xs text-forest-500">{item.code}</span></span>
            <span className="flex shrink-0 items-center gap-2 text-sm text-forest-600">
              <span className="w-20"><Whole label={`Received: ${item.name}`} value={counts[item.id] ?? ""} onChange={(value) => setCounts({...counts, [item.id]: value})} /></span> of {item.quantity}
            </span>
          </li>
        ))}
      </ul>
      <Problem>{error}</Problem>
      <button type="submit" disabled={busy} className={mainButton}>{busy ? "Saving..." : "Mark as received"}</button>
      {dialog}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Consignment sale and stock count
// ---------------------------------------------------------------------------

type SaleLineState = {key: string; productId: string; quantity: string; price: string; disc: string; fixDisc: string; partnerDisc: string; discounted: boolean};

export function ConsignmentSaleForm({stockists, products, stock, stockistId = ""}: {stockists: StockistOption[]; products: ProductOption[]; stock: Stock; stockistId?: string}) {
  const {save, error, busy} = useSave();
  const [key] = useState(() => crypto.randomUUID());
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const blank = (): SaleLineState => ({key: crypto.randomUUID(), productId: "", quantity: "1", price: "", disc: "", fixDisc: "", partnerDisc: "", discounted: false});
  const first = stockists.find((stockist) => stockist.id === stockistId);
  const [form, setForm] = useState({stockistId: first?.id ?? "", soldOn: jakartaDate(), referenceNumber: "", note: "", sharePct: first?.sharePct?.toString() ?? ""});
  // The tax in the price is set once, on the stockist, and taken off before the share is worked out.
  const outlet = stockists.find((stockist) => stockist.id === form.stockistId);
  const taxPct = outlet?.taxPct ?? 11;
  const [lines, setLines] = useState<SaleLineState[]>(() => [blank()]);
  // What is known to be at this outlet comes first in its section.
  const there = stock[form.stockistId] ?? {};
  const held = (id: string) => Math.max(0, there[id] ?? 0);
  const choices = choicesFor(
    products.filter((product) => product.isActive || held(product.id) > 0).sort((a, b) => Number(held(b.id) > 0) - Number(held(a.id) > 0)),
    outlet,
    (product) => ({price: rupiah(product.retailPriceIdr), note: held(product.id) ? `${held(product.id)} at this outlet` : undefined})
  );
  const change = (id: string, patch: Partial<SaleLineState>) => setLines((current) => current.map((line) => (line.key === id ? {...line, ...patch} : line)));
  const amounts = lines.map((line) =>
    lineAmounts({quantity: Number(line.quantity || 0), priceIdr: Number(line.price || 0), discPct: number(line.disc) ?? 0, fixDiscIdr: Number(line.fixDisc || 0), taxPct, sharePct: number(form.sharePct) ?? 0, partnerDiscPct: number(line.partnerDisc) ?? 0})
  );
  const net = amounts.reduce((sum, line) => sum + line.netIdr, 0);
  const payout = amounts.reduce((sum, line) => sum + line.payoutIdr, 0);
  async function submit(event: FormEvent) {
    event.preventDefault();
    await save(
      async () => {
        const saved = await recordSale({
          ...form, idempotencyKey: key, sharePct: number(form.sharePct),
          items: lines.map((line) => ({productId: line.productId, quantity: number(line.quantity), priceIdr: number(line.price), discPct: number(line.disc) ?? 0, fixDiscIdr: Number(line.fixDisc || 0), partnerDiscPct: number(line.partnerDisc) ?? 0}))
        });
        if (saved.error !== undefined) return saved;
        const failed = await uploadProof(saved.data, files, (done) => setProgress(`Uploading proof ${done} of ${files.length}...`));
        setProgress(null);
        return {data: {id: saved.data, failed: failed.length}};
      },
      // The sale itself is safe by now. Its own page says which proof still has to be added.
      ({id, failed}) => (failed ? `/stockist/sales/${id}?missing=${failed}` : `/stockist/sales?from=${form.soldOn.slice(0, 7)}-01&to=${jakartaDate()}&stockist=${form.stockistId}`)
    );
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Sold by">
          <StockistSelect
            stockists={stockists}
            value={form.stockistId}
            onChange={(id) => {
              const next = stockists.find((option) => option.id === id);
              const wrong = products.filter((product) => lines.some((line) => line.productId === product.id) && !soldAt(next?.groupName, product));
              if (wrong.length) setLines(lines.map((line) => (wrong.some((product) => product.id === line.productId) ? {...line, productId: "", price: ""} : line)));
              setNotice(wrong.length ? notHere(wrong.map((product) => product.name), next?.name ?? "") : null);
              setForm({...form, stockistId: id, sharePct: next?.sharePct?.toString() ?? ""});
            }}
          />
        </Field>
        <Field label="Date sold"><input type="date" max={jakartaDate()} value={form.soldOn} onChange={(event) => setForm({...form, soldOn: event.target.value})} className={fieldClass} /></Field>
      </div>
      <div className="space-y-3">
        <p className="text-sm font-medium text-forest-700">Products</p>
        <Notice>{notice}</Notice>
        {lines.map((line) => (
            <div key={line.key} className="space-y-3 border-t border-[#e7ddc6] pt-3">
              <div className="grid grid-cols-[9rem_minmax(0,1fr)_2.75rem] items-end gap-3 lg:grid-cols-[minmax(0,1fr)_9rem_11rem_2.75rem]">
                <div className="col-span-full lg:col-span-1">
                  <ProductPicker
                    choices={choices}
                    value={line.productId}
                    startOpen={line.key === added}
                    empty={outlet ? "Add products on the Products page first." : CHOOSE_FIRST}
                    onChange={(id) => change(line.key, {productId: id, price: String(products.find((product) => product.id === id)?.retailPriceIdr ?? "")})}
                  />
                </div>
                <Part label="Pieces"><Stepper label="Pieces" most={9999} value={line.quantity} onChange={(quantity) => change(line.key, {quantity})} /></Part>
                <Field label="Price each"><Money value={line.price} onChange={(price) => change(line.key, {price})} /></Field>
                <button type="button" disabled={lines.length === 1} aria-label="Remove this product" onClick={() => setLines(lines.filter((item) => item.key !== line.key))} className="grid h-11 w-11 place-items-center rounded-full text-forest-600 hover:text-[#a4402b] disabled:opacity-30">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {line.discounted ? (
                <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
                  <Field label="Discount"><Percent value={line.disc} onChange={(disc) => change(line.key, {disc})} /></Field>
                  <Field label="Fixed discount"><Money value={line.fixDisc} onChange={(fixDisc) => change(line.key, {fixDisc})} /></Field>
                  <Field label="Part Natlovers carries"><Percent value={line.partnerDisc} onChange={(partnerDisc) => change(line.key, {partnerDisc})} /></Field>
                  {/* Closing it also clears it, so a discount that is not on screen is never counted. */}
                  <button type="button" onClick={() => change(line.key, {discounted: false, disc: "", fixDisc: "", partnerDisc: ""})} className={`${quietButton} h-11 whitespace-nowrap`}><X className="h-4 w-4" /> Remove discount</button>
                </div>
              ) : (
                <button type="button" onClick={() => change(line.key, {discounted: true})} className="py-1 max-lg:py-3 text-sm font-medium text-forest-700 underline underline-offset-4">Sold with a discount</button>
              )}
            </div>
          ))}
        <button type="button" onClick={() => { const line = blank(); setAdded(line.key); setLines([...lines, line]); }} className={quietButton}><Plus className="h-4 w-4" /> Add another product</button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Natlovers share"><Percent value={form.sharePct} onChange={(sharePct) => setForm({...form, sharePct})} /></Field>
        <Field label="Store's receipt number (optional)" hint="Printed on the store's own receipt or sales report."><input value={form.referenceNumber} placeholder="Example: 10114-001-0059" onChange={(event) => setForm({...form, referenceNumber: event.target.value})} className={fieldClass} /></Field>
      </div>
      <Part label="Proof (optional)">
        <p className="pb-1 text-xs text-forest-500">Nota, resi, transfer receipt or sales report.</p>
        <ProofFiles files={files} onChange={setFiles} />
      </Part>
      <Field label="Note (optional)"><textarea rows={2} value={form.note} onChange={(event) => setForm({...form, note: event.target.value})} className={fieldClass} /></Field>
      <dl className="flex flex-wrap gap-x-8 gap-y-2 border-t border-[#e7ddc6] pt-4">
        <div><dt className="text-xs text-forest-600">Retail sales</dt><dd className="text-lg font-semibold text-forest-900">{rupiah(net)}</dd></div>
        <div><dt className="text-xs text-forest-600">{taxPct > 0 ? "Natlovers revenue, after tax" : "Natlovers revenue"}</dt><dd className="text-lg font-semibold text-forest-900">{form.sharePct ? rupiah(payout) : "Fill in the share"}</dd></div>
      </dl>
      <Problem>{error}</Problem>
      <button type="submit" disabled={busy} className={mainButton}>{progress ?? (busy ? "Saving..." : "Save sale")}</button>
    </form>
  );
}

// A sale made earlier: the store's receipt number, its note and its proof, also for one brought in from a report.
export function SaleDetailsForm({sale}: {sale: {id: string; referenceNumber: string | null; note: string | null; documents: SaleDocumentView[]}}) {
  const {save, error, setError, busy} = useSave();
  const {confirm, dialog} = useConfirm();
  const [form, setForm] = useState({referenceNumber: storeReceipt(sale.referenceNumber), note: sale.note ?? ""});
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    const ok = await save(async () => {
      const result = await updateSale(sale.id, {...form, referenceNumber: form.referenceNumber === storeReceipt(sale.referenceNumber) ? sale.referenceNumber ?? "" : form.referenceNumber});
      if (result.error !== undefined) return result;
      const failed = await uploadProof(sale.id, files, (done) => setProgress(`Uploading proof ${done} of ${files.length}...`));
      setProgress(null);
      // What is already saved leaves the list, so trying again never sends it twice.
      setFiles(failed.map(({file}) => file));
      if (files.length) await showSaved().catch(() => undefined);
      return failed.length ? {error: `The sale is saved, but not all of its proof. ${failed.map(({file, error}) => `${file.file.name}: ${error}`).join(" ")}`} : result;
    });
    setSaved(ok);
  }
  async function remove(document: SaleDocumentView) {
    if (!(await confirm({title: "Remove this proof?", description: `"${document.fileName}" will be deleted for good.`, confirmLabel: "Remove", tone: "danger"}))) return;
    const result = await send(`/api/admin/sales/${sale.id}/documents/${document.id}`, {method: "DELETE"});
    if (result.error) return setError(result.error);
    await save(() => showSaved());
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <Part label="Proof">
        <div className="space-y-3">
          {sale.documents.map((document) => <SavedProof key={document.id} saleId={sale.id} document={document} disabled={busy} onRemove={() => remove(document)} />)}
          <ProofFiles files={files} onChange={(next) => { setFiles(next); setSaved(false); }} saved={sale.documents.length} />
        </div>
      </Part>
      <Field label="Store's receipt number" hint="Printed on the store's own receipt or sales report."><input value={form.referenceNumber} maxLength={80} onChange={(event) => { setForm({...form, referenceNumber: event.target.value}); setSaved(false); }} className={fieldClass} /></Field>
      <Field label="Note"><textarea rows={3} maxLength={1000} value={form.note} onChange={(event) => { setForm({...form, note: event.target.value}); setSaved(false); }} className={fieldClass} /></Field>
      <Problem>{error}</Problem>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={busy} className={mainButton}>{progress ?? (busy ? "Saving..." : "Save changes")}</button>
        {saved && !busy ? <span role="status" className="text-sm font-medium text-forest-700">✓ Saved</span> : null}
      </div>
      {dialog}
    </form>
  );
}

export function CountForm({stockistId, products}: {stockistId: string; products: ProductOption[]}) {
  const {save, error, busy} = useSave();
  const blank = {productId: "", counted: "", note: ""};
  const [form, setForm] = useState(blank);
  async function submit(event: FormEvent) {
    event.preventDefault();
    await save(() => countStock({...form, stockistId, counted: number(form.counted)}), () => setForm(blank));
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <p className="text-sm text-forest-600">Use this for what was already there before these records, or when a count differs.</p>
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_6rem_minmax(0,1fr)_auto]">
        <ProductPicker choices={choicesFor(products, {groupName: "Sarinah"} as StockistOption, () => ({}))} value={form.productId} onChange={(productId) => setForm({...form, productId})} empty="Add products on the Products page first." />
        <Field label="Pieces there"><Whole value={form.counted} onChange={(counted) => setForm({...form, counted})} /></Field>
        <Field label="Why (optional)"><input value={form.note} maxLength={300} onChange={(event) => setForm({...form, note: event.target.value})} className={fieldClass} /></Field>
        <button type="submit" disabled={busy} className={quietButton}>{busy ? "Saving..." : "Set count"}</button>
      </div>
      <Problem>{error}</Problem>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Single buttons
// ---------------------------------------------------------------------------

type Press =
  | {do: "void"; id: string}
  | {do: "delete-delivery"; id: string; back: string}
  | {do: "archive" | "restore"; what: "stockist" | "product"; id: string}
  | {do: "create-bill"; stockistId: string; month: string}
  | {do: "cancel"; id: string}
  | {do: "delete-file"; id: string; name: string};

const questions: Partial<Record<Press["do"], {title: string; description: string; confirmLabel: string}>> = {
  void: {title: "Cancel this sale?", description: "The whole order is cancelled and its pieces go back into stock. This cannot be undone.", confirmLabel: "Cancel sale"},
  "delete-delivery": {title: "Delete this?", description: "It has not changed any stock. This cannot be undone.", confirmLabel: "Delete"},
  cancel: {title: "Cancel this bill?", description: "Its sales can then be put on a new bill. The cancelled bill keeps its number.", confirmLabel: "Cancel bill"},
  "delete-file": {title: "Delete this document?", description: "It will be deleted for good.", confirmLabel: "Delete"}
};

export function PressButton({press, tone = "quiet", children}: {press: Press; tone?: "quiet" | "main" | "danger"; children: ReactNode}) {
  const {save, error, busy} = useSave();
  const {confirm, dialog} = useConfirm();
  async function run() {
    const question = questions[press.do];
    if (question && !(await confirm({...question, tone: "danger"}))) return;
    if (press.do === "void") await save(() => voidSale(press.id));
    else if (press.do === "delete-delivery") await save(() => deleteDelivery(press.id), () => press.back);
    else if (press.do === "archive" || press.do === "restore") await save(() => setArchived(press.what, press.id, press.do === "archive"));
    else if (press.do === "create-bill") await save(() => createBill(press.stockistId, press.month), (id) => `/stockist/bills/${id}`);
    else if (press.do === "delete-file") await save(() => deleteFile(press.id));
    else await save(() => cancelBill(press.id));
  }
  return (
    <span className="inline-flex min-w-0 flex-col items-start gap-1">
      <button type="button" disabled={busy} onClick={run} className={tone === "main" ? mainButton : tone === "danger" ? "py-1.5 text-xs font-semibold text-[#a4402b] hover:underline disabled:opacity-50" : quietButton}>
        {busy ? "Working..." : children}
      </button>
      <Problem>{error}</Problem>
      {dialog}
    </span>
  );
}

// Paid or not paid: press the side that is true. Works for one order, one bill, or a stockist's month.
export function PaidSwitch({of, paid, about}: {of: {saleId: string} | {billId: string} | {stockistId: string; month: string}; paid: boolean | null; about: string}) {
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [seen, setSeen] = useState(paid);
  const {state, save} = useQuickSave((value: boolean) => setPaid({paid: value, of}), () => setWanted(null));
  // Shows the press at once, and what the page says again as soon as the page has caught up.
  if (seen !== paid) {
    setSeen(paid);
    if (state.kind !== "saving") setWanted(null);
  }
  const shown = wanted ?? paid;
  return (
    <span className="inline-block w-44 max-w-full text-left align-top">
      <GlassTabs
        label={`Payment of ${about}`}
        tone={shown ? "green" : "amber"}
        className="!h-10 text-xs"
        value={shown === null ? null : shown ? "yes" : "no"}
        options={[{value: "no", label: "Unpaid"}, {value: "yes", label: "Paid"}]}
        onChange={(value) => {
          setWanted(value === "yes");
          save(value === "yes");
        }}
      />
      <Problem>{state.kind === "error" ? state.message : null}</Problem>
    </span>
  );
}

export const PrintButton = () => <button type="button" onClick={() => window.print()} className={quietButton}>Print</button>;

// ---------------------------------------------------------------------------
// Notes, documents and tables
// ---------------------------------------------------------------------------

export function CommentForm({subject, subjectId}: {subject: "product" | "delivery" | "bill"; subjectId: string}) {
  const {save, error, busy} = useSave();
  const [body, setBody] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save(() => addComment({subject, subjectId, body}), () => setBody(""));
      }}
      className="space-y-3"
    >
      <Field label="Add a note"><textarea rows={2} maxLength={2000} value={body} onChange={(event) => setBody(event.target.value)} className={fieldClass} /></Field>
      <Problem>{error}</Problem>
      <button type="submit" disabled={busy || !body.trim()} className={quietButton}>{busy ? "Saving..." : "Save note"}</button>
    </form>
  );
}

export const DOCUMENT_TYPES = ".xlsx,.xls,.csv,application/pdf,image/jpeg,image/png,image/webp";
export async function uploadFile(file: File, link: Record<string, string>): Promise<string | null> {
  const data = new FormData();
  data.set("file", await shrinkPhoto(file));
  for (const [name, value] of Object.entries(link)) data.set(name, value);
  try {
    const response = await fetch("/api/admin/stockist/files", {method: "POST", body: data});
    return response.ok ? null : ((await response.json().catch(() => null))?.error ?? "Something went wrong. Please try again.");
  } catch {
    return OFFLINE;
  }
}

export function UploadButton({link = {}, label = "Add documents"}: {link?: {stockistId?: string; deliveryId?: string; billId?: string; folderId?: string}; label?: string}) {
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = usePending();
  async function add(files: File[]) {
    const failed: string[] = [];
    for (const [index, file] of files.entries()) {
      setProgress(files.length > 1 ? `Uploading ${index + 1} of ${files.length}...` : "Uploading...");
      const problem = await uploadFile(file, Object.fromEntries(Object.entries(link).filter(([, value]) => value)) as Record<string, string>);
      if (problem) failed.push(`${file.name}: ${problem}`);
    }
    if (failed.length < files.length) start(async () => void (await showSaved().catch(() => undefined)));
    setError(failed.join(" ") || null);
    setProgress(null);
  }
  return (
    <div className="space-y-1">
      <label className={`${quietButton} w-fit cursor-pointer focus-within:border-forest-400 ${progress ? "pointer-events-none opacity-50" : ""}`}>
        <Paperclip className="h-4 w-4" /> {progress ?? label}
        <input type="file" multiple accept={DOCUMENT_TYPES} disabled={Boolean(progress)} className="sr-only" onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) void add(files);
        }} />
      </label>
      <Problem>{error}</Problem>
    </div>
  );
}

export function ImportPanel({kind, groups = []}: {kind: "products" | "sales"; groups?: string[]}) {
  const {save, error, setError, busy} = useSave();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [createStockists, setCreate] = useState(false);
  const [groupName, setGroup] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<string[]>([]);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  const word = kind === "sales" ? "sale" : "product";
  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    setRowErrors([]);
    await save(
      () => importTable(kind, text, {createStockists, groupName}),
      (result) => {
        if (result.errors.length) return setRowErrors(result.errors);
        const parts = [`${result.added} ${word}${result.added === 1 ? "" : "s"} added`, result.updated ? `${result.updated} updated` : "", result.skipped ? `${result.skipped} already here` : ""];
        setMessage(`${parts.filter(Boolean).join(", ")}.`);
        setText("");
      }
    );
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={quietButton}>{kind === "sales" ? "Import past sales" : "Upload products"}</button>;
  return (
    <form onSubmit={submit} className="card w-full basis-full space-y-4 p-4 max-sm:col-span-2 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-forest-900">{kind === "sales" ? "Import past sales" : "Upload products"}</h2>
          <p className="mt-1 max-w-2xl text-sm text-forest-600">
            {kind === "sales"
              ? "Open the sales report in Excel, select everything including the column names, copy, and paste it here. Sarinah's report works as it is. Past sales count in the yearly figures, and lower a store's stock from its first recorded delivery on, and nothing comes in twice. You can mark each one as paid or not paid afterwards."
              : "Copy the rows from Excel, including the column names Code, Name and Retail price, and paste them here. Vendor price (Natlovers revenue), Variant and Description are optional. A code that is already here is updated."}
          </p>
        </div>
        <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-forest-600"><X className="h-4 w-4" /></button>
      </div>
      <Field label="Table data"><textarea ref={box} rows={7} value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} className={`${fieldClass} whitespace-pre font-mono text-xs`} /></Field>
      <label className={`${quietButton} w-fit cursor-pointer focus-within:border-forest-400`}>
        <Paperclip className="h-4 w-4" /> Or choose a CSV file
        <input type="file" accept=".csv,.txt,.tsv,text/csv" className="sr-only" onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (file.size > 900_000) return setError("That file is too large to import at once. Split it by year.");
          setError(null);
          setText(await file.text());
        }} />
      </label>
      {kind === "sales" ? (
        <div className="space-y-3">
          <label className="flex items-start gap-2.5 text-sm text-forest-800">
            <input type="checkbox" checked={createStockists} onChange={(event) => setCreate(event.target.checked)} className="mt-0.5 h-5 w-5 accent-[#344332]" />
            Add locations that are not a stockist yet
          </label>
          {createStockists ? (
            <div className="max-w-sm">
              <Field label="Group for the new ones (optional)">
                <input value={groupName} list="import-groups" onChange={(event) => setGroup(event.target.value)} className={fieldClass} />
                <datalist id="import-groups">{groups.map((group) => <option key={group} value={group} />)}</datalist>
              </Field>
            </div>
          ) : null}
        </div>
      ) : null}
      <Problem>{error}</Problem>
      {rowErrors.length ? (
        <div role="alert" className="space-y-1 text-sm text-[#a4402b]">
          <p className="font-medium">Nothing was brought in. Fix these and try again:</p>
          <ul className="list-disc pl-5">{rowErrors.slice(0, 12).map((item) => <li key={item}>{item}</li>)}</ul>
          {rowErrors.length > 12 ? <p>and {rowErrors.length - 12} more.</p> : null}
        </div>
      ) : null}
      {message ? <p role="status" className="text-sm font-medium text-forest-800">{message}</p> : null}
      <button type="submit" disabled={busy || !text.trim()} className={mainButton}>{busy ? "Importing..." : "Import"}</button>
    </form>
  );
}
