"use client";

import Image from "next/image";
import Link from "next/link";
import type {Route} from "next";
import {useCallback, useEffect, useRef, useState} from "react";
import {ChevronDown, Download, Paperclip, Plus, Search} from "lucide-react";
import {DaisyLoader} from "@/components/daisy-loader";
import {useLiveTick} from "@/components/live-updates";
import {Money, OrderTotal} from "@/components/money";
import {Dropdown, GlassTabs} from "@/components/stockist/glass";
import {PageHead, mainButton, quietButton} from "@/components/stockist/ui";
import {MAX_DOCUMENTS_PER_SALE, PROOF_TYPES, guessDocumentKind, saleChannelLabels, saleName, storeReceipt, type SaleChannel, type SaleDocumentView, type SaleFormData, type SaleView, type SalesListData} from "@/lib/sale-shared";
import {periodOptions} from "@/lib/sales-periods";
import {DEFAULT_PAGE_SIZE, PageSize, PaginationBar} from "./pagination-bar";
import {SavedProof, send, sendJson, uploadProof, type PendingFile} from "./proof-files";
import {SaleForm, formatRupiah} from "./sale-form";
import {SaleFormState, createPayload, detailsPayload, emptySaleForm, formFromSale} from "./sale-form-state";
import {Toast, ToastState} from "./toast";
import {useConfirm} from "./use-confirm";

const channelStyles: Record<SaleChannel, string> = {
  website: "bg-[#dbe6f2] text-[#2a4a70]",
  direct: "bg-[#dcead0] text-[#2f5b2b]",
  beli_putus: "bg-[#eee4cd] text-forest-700",
  consignment: "bg-[#f6ddc9] text-[#8a4a1f]"
};

const formatDay = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"});
const formatMoment = (value: string) => new Date(value).toLocaleString("en-GB", {day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"});
const filesFrom = (list: FileList | null): PendingFile[] => Array.from(list ?? []).map((file) => ({key: crypto.randomUUID(), file, kind: guessDocumentKind(file.name)}));
const sayFailed = (failed: {file: PendingFile; error: string}[]) => failed.map(({file, error}) => `${file.file.name}: ${error}`).join(" ");

function Detail({label, value}: {label: string; value: string | null}) {
  return value ? (
    <div className="min-w-0">
      <dt className="text-xs text-forest-600">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-forest-900">{value}</dd>
    </div>
  ) : null;
}

function SaleRow({sale, open, busy, onToggle, onEdit, onVoid, onAddFiles, onRemoveFile}: {sale: SaleView; open: boolean; busy: boolean; onToggle: () => void; onEdit: () => void; onVoid: () => void; onAddFiles: (files: PendingFile[]) => void; onRemoveFile: (document: SaleDocumentView) => void}) {
  const isVoid = sale.status === "void";
  const pieces = sale.items.reduce((sum, item) => sum + item.quantity, 0);
  const name = saleName(sale);
  return (
    <li className="border-t border-[#e7ddc6] first:border-t-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 py-4 text-left sm:grid-cols-[6.5rem_minmax(0,1fr)_auto] sm:gap-x-6">
        <span className="min-w-0 max-sm:col-start-1">
          <span className={`block break-words text-sm font-semibold tabular-nums text-forest-900 ${isVoid ? "line-through opacity-60" : ""}`}>{name}</span>
          <span className="block text-xs text-forest-600">{formatDay(sale.soldOn)}</span>
        </span>
        <span className="min-w-0 space-y-1 max-sm:col-span-2 max-sm:row-start-2">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-forest-900">{sale.locationName ?? sale.buyerName ?? "-"}</span>
            <span className={`glass-chip rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${channelStyles[sale.channel]}`}>{saleChannelLabels[sale.channel]}</span>
            {isVoid ? <span className="glass-chip rounded-full bg-[#ece7e1] px-2.5 py-0.5 text-[11px] font-semibold text-[#5a5248]">Void</span> : null}
          </span>
          <span className="block text-sm text-forest-700">{sale.items.map((item) => (item.quantity > 1 ? `${item.productName} × ${item.quantity}` : item.productName)).join(", ")}</span>
          <span className="flex flex-wrap gap-x-3 text-xs text-forest-600">
            {sale.referenceNumber && sale.number && sale.referenceNumber !== sale.number ? <span>{sale.stockistId ? `Store's receipt ${storeReceipt(sale.referenceNumber)}` : `Nota ${sale.referenceNumber}`}</span> : null}
            <span>{pieces} {pieces === 1 ? "piece" : "pieces"}</span>
            <span>{sale.documents.length ? `${sale.documents.length} proof ${sale.documents.length === 1 ? "file" : "files"}` : "No proof yet"}</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-sm font-semibold tabular-nums text-forest-900 max-sm:col-start-2 max-sm:row-start-1">
          <span className={`text-right ${isVoid ? "line-through opacity-60" : ""}`}><OrderTotal order={sale} /></span>
          <ChevronDown aria-hidden className={`h-4 w-4 text-forest-500 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open ? (
        <div className="space-y-6 pb-6 sm:pl-32">
          <ul className="space-y-3">
            {sale.items.map((item) => (
              <li key={item.id} className="flex items-start gap-3 text-sm">
                {item.imageUrl ? <Image src={item.imageUrl} alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-lg border border-[#e7ddc6] object-cover" /> : <span aria-hidden className="h-12 w-12 shrink-0 rounded-lg border border-[#e7ddc6] bg-[#eee7d8]" />}
                <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4 gap-y-0.5">
                  <span className="min-w-0 text-forest-900">
                    {item.productName} <span className="text-forest-600">× {item.quantity}</span>
                    <span className="block break-all text-xs text-forest-600">{item.sku ?? "No SKU"}</span>
                  </span>
                  <span className="text-right tabular-nums text-forest-800">
                    <OrderTotal order={{currency: sale.currency, totalIdr: item.priceIdr, totalUsdCents: item.priceUsdCents, rate: sale.rate}} /> each
                    {item.listPriceIdr ? <span className="block text-xs text-forest-600">{formatRupiah(item.listPriceIdr)} less {item.discPct ? `${item.discPct}%` : formatRupiah(item.listPriceIdr - item.priceIdr)}</span> : null}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Detail label={sale.locationName ? "Outlet" : "Delivery address"} value={[sale.locationName, sale.address].filter(Boolean).join("\n") || null} />
            <Detail label={sale.locationName ? "Contact person" : "Customer"} value={[sale.buyerName, sale.buyerPhone, sale.buyerEmail].filter(Boolean).join("\n") || null} />
            <Detail label="Website order" value={sale.orderRef} />
            <Detail label={sale.stockistId ? "Store's receipt number" : "Nota number"} value={sale.stockistId ? storeReceipt(sale.referenceNumber) : sale.referenceNumber} />
            <Detail label="Note" value={sale.note} />
            <Detail label={sale.channel === "website" ? "Payment confirmed by" : "Logged by"} value={`${sale.recordedByEmail}\n${formatMoment(sale.createdAt)}`} />
            <Detail label="Voided by" value={sale.voidedByEmail} />
          </dl>

          <div className="space-y-3">
            <p className="text-xs text-forest-600">Proof</p>
            {sale.documents.map((document) => <SavedProof key={document.id} saleId={sale.id} document={document} disabled={busy} onRemove={() => onRemoveFile(document)} />)}
            {sale.documents.length < MAX_DOCUMENTS_PER_SALE ? (
              <label className={`${quietButton} cursor-pointer ${busy ? "pointer-events-none opacity-50" : ""}`}>
                <Paperclip className="h-4 w-4" /> {busy ? "Saving..." : "Add photos or files"}
                <input
                  type="file"
                  multiple
                  disabled={busy}
                  accept={PROOF_TYPES}
                  onChange={(event) => {
                    const files = filesFrom(event.target.files);
                    event.target.value = "";
                    if (files.length) onAddFiles(files);
                  }}
                  className="sr-only"
                />
              </label>
            ) : null}
          </div>

          {sale.changes.length ? (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium text-forest-700">Corrections ({sale.changes.length})</summary>
              <ul className="mt-2 space-y-2">
                {sale.changes.map((change) => (
                  <li key={change.id} className="text-forest-800">{change.text}<span className="block text-xs text-forest-600">{formatMoment(change.at)}{change.by ? `, ${change.by}` : ""}</span></li>
                ))}
              </ul>
            </details>
          ) : null}

          {sale.stockistId ? <Link href={`/stockist/sales/${sale.id}` as Route} className="inline-block text-sm font-semibold text-forest-700 underline underline-offset-4">Open in the stockist portal</Link> : null}
          {sale.channel === "direct" && !isVoid ? (
            <div className="flex flex-wrap items-center gap-5">
              <button type="button" disabled={busy} onClick={onEdit} className={quietButton}>Edit this sale</button>
              <button type="button" disabled={busy} onClick={onVoid} className="py-2 text-sm font-medium text-[#a4402b] hover:underline disabled:opacity-50">Void this sale</button>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

type Side = "retail" | "stockist" | "all";
type Filters = {q: string; side: Side; place: string; period: string; page: number; size: PageSize};
const everything = {place: "", period: "all", page: 1};
const queryOf = ({q, side, place, period, page, size}: Filters, whole = false) => {
  const query = new URLSearchParams({side, period});
  if (q.trim()) query.set("q", q.trim());
  if (place) query.set("place", place);
  if (!whole) {
    query.set("page", String(page));
    query.set("size", String(size));
  }
  return query.toString();
};

export function SalesAdmin({startSearch = ""}: {startSearch?: string}) {
  const [data, setData] = useState<SalesListData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // What is typed, and what the list is asked for a moment later.
  const [typed, setTyped] = useState(startSearch);
  const [filters, setFilters] = useState<Filters>({q: startSearch, side: "retail", size: DEFAULT_PAGE_SIZE, ...everything});
  const [formData, setFormData] = useState<SaleFormData | null>(null);
  const [form, setForm] = useState<SaleFormState | null>(null);
  const [editing, setEditing] = useState<SaleView | null>(null);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const {confirm, dialog} = useConfirm();
  const top = useRef<HTMLDivElement>(null);
  const tick = useLiveTick();
  // Set the instant Save is pressed, so a fast second press can't send the sale again.
  const saving = useRef(false);
  // Only the answer to the last question counts, however late an earlier one comes in.
  const asked = useRef(0);

  const load = useCallback(async (wanted: Filters) => {
    const turn = (asked.current += 1);
    setLoading(true);
    const result = await send<SalesListData>(`/api/admin/sales?${queryOf(wanted)}`, {cache: "no-store"});
    if (turn !== asked.current) return;
    if (result.data) setData(result.data);
    setLoadError(result.error ?? null);
    setLoading(false);
  }, []);
  const loadForm = useCallback(async () => {
    const result = await send<SaleFormData>("/api/admin/sales/form", {cache: "no-store"});
    if (result.data) setFormData(result.data);
    return result;
  }, []);

  useEffect(() => void load(filters), [load, filters, tick]);
  // Another admin's sale moves the next numbers on, also while the form is open.
  useEffect(() => void loadForm(), [loadForm, tick]);
  useEffect(() => {
    if (typed === filters.q) return;
    const timeout = window.setTimeout(() => setFilters((now) => ({...now, q: typed, page: 1})), 250);
    return () => window.clearTimeout(timeout);
  }, [typed, filters.q]);
  useEffect(() => {
    // An error stays until it is dismissed: it may name a file that still has to be added.
    if (toast?.type !== "success") return;
    const timeout = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const narrow = (patch: Partial<Filters>) => setFilters((now) => ({...now, page: 1, ...patch}));
  const toTop = () => window.requestAnimationFrame(() => top.current?.scrollIntoView({behavior: "smooth", block: "start"}));

  async function openForm(next: SaleFormState, sale: SaleView | null) {
    setErrorMessage(null);
    if (!formData) {
      const {error} = await loadForm();
      if (error) return setToast({type: "error", message: error});
    }
    setForm(next);
    setEditing(sale);
    toTop();
  }
  function closeForm() {
    setForm(null);
    setEditing(null);
    setErrorMessage(null);
  }

  async function submit(another: boolean) {
    if (!form || saving.current) return;
    saving.current = true;
    setSubmitting("Saving...");
    setErrorMessage(null);
    const result = editing
      ? await sendJson<{sale: SaleView}>(`/api/admin/sales/${editing.id}`, "PATCH", detailsPayload(form))
      : await sendJson<{sale: SaleView}>("/api/admin/sales", "POST", createPayload(form));
    if (!result.data) {
      setErrorMessage(result.error ?? null);
      setSubmitting(null);
      saving.current = false;
      return;
    }
    const {sale} = result.data;
    const failed = await uploadProof(sale.id, form.files, (done) => setSubmitting(`Uploading proof ${done} of ${form.files.length}...`));
    const label = `Sale ${saleName(sale)}${sale.referenceNumber && sale.referenceNumber !== sale.number ? `, nota ${sale.referenceNumber},` : ""}`;
    setToast(failed.length ? {type: "error", message: `${label} is saved, but not all of its proof. ${sayFailed(failed)} Open the sale to add it again.`} : {type: "success", message: `${label} is saved.`});
    if (another) {
      setForm(emptySaleForm(form.soldOn));
      toTop();
    } else {
      closeForm();
      setOpenId(sale.id);
      // Shown whatever the list was narrowed to before.
      if (!editing) {
        setTyped("");
        setFilters((now) => ({...now, ...everything, q: "", side: "retail"}));
      }
      toTop();
    }
    await Promise.all([load(editing ? filters : {...filters, ...everything, q: "", side: "retail"}), loadForm()]);
    setSubmitting(null);
    saving.current = false;
  }

  async function act(saleId: string, work: () => Promise<string | null>, done: string) {
    setBusyId(saleId);
    const error = await work();
    setToast(error ? {type: "error", message: error} : {type: "success", message: done});
    await load(filters);
    setBusyId(null);
    return !error;
  }

  async function voidSale(sale: SaleView) {
    const confirmed = await confirm({
      title: `Void sale ${saleName(sale)}?`,
      description: "It stays in the list marked Void, its number is not used again, and any stock it took is put back. This cannot be undone.",
      confirmLabel: "Void sale",
      tone: "danger"
    });
    if (confirmed) await act(sale.id, async () => (await sendJson(`/api/admin/sales/${sale.id}`, "PATCH", {action: "void"})).error ?? null, `Sale ${saleName(sale)} voided.`);
  }

  async function removeFile(sale: SaleView, document: SaleDocumentView) {
    const confirmed = await confirm({title: "Remove this proof?", description: `"${document.fileName}" will be deleted for good.`, confirmLabel: "Remove", tone: "danger"});
    if (!confirmed) return;
    const removed = await act(sale.id, async () => (await send(`/api/admin/sales/${sale.id}/documents/${document.id}`, {method: "DELETE"})).error ?? null, "Proof removed.");
    if (removed) setEditing((now) => (now?.id === sale.id ? {...now, documents: now.documents.filter((item) => item.id !== document.id)} : now));
  }

  if (form && formData) {
    return (
      <div ref={top} className="scroll-mt-28">
        <SaleForm
          key={editing?.id ?? form.idempotencyKey}
          form={form}
          onChange={setForm}
          onSubmit={submit}
          onCancel={closeForm}
          data={formData}
          editing={editing}
          submitting={submitting}
          errorMessage={errorMessage}
          onRemoveDocument={(document) => editing && removeFile(editing, document)}
        />
        {dialog}
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </div>
    );
  }

  const filtering = Boolean(filters.q || filters.place || filters.period !== "all");
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / filters.size));
  return (
    <div ref={top} className="scroll-mt-28 space-y-6">
      <PageHead title="Sales" intro="Paid website orders, direct sales and stockist sales.">
        {data?.total ? <a href={`/api/admin/sales/export?${queryOf(filters, true)}`} className={`${quietButton} h-11`}><Download className="h-4 w-4" aria-hidden /> Download</a> : null}
        <button type="button" onClick={() => openForm(emptySaleForm(), null)} className={`${mainButton} h-11`}><Plus className="h-4 w-4" aria-hidden /> Log a sale</button>
      </PageHead>
      <div className="card space-y-5 p-5 sm:px-7 sm:py-6">
        <div className={`grid gap-3 ${filters.side === "retail" ? "lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)_minmax(0,3fr)]" : "lg:grid-cols-2"}`}>
          <GlassTabs
            label="Sales through"
            className="w-full"
            value={filters.side}
            options={[{value: "retail", label: "Retail"}, {value: "stockist", label: "Stockists"}, {value: "all", label: "All sales"}]}
            onChange={(side) => narrow({side, place: ""})}
          />
          <label className="relative block min-w-0">
            <span className="sr-only">Search by number, SKU, product, customer or phone</span>
            <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-500" />
            <input type="search" placeholder="Search number, product, customer or phone" value={typed} onChange={(event) => setTyped(event.target.value)} className="glass-field h-11 w-full rounded-full pl-10 pr-4 text-sm text-forest-900 outline-none" />
          </label>
          <Dropdown label="Period" options={periodOptions(data?.firstYear ?? null)} value={filters.period} onChange={(period) => narrow({period})} />
          {filters.side === "retail" ? null : (
            <Dropdown label="Outlet" options={[{value: "", label: "All outlets"}, ...(data?.places ?? []).map((name) => ({value: name, label: name}))]} value={filters.place} onChange={(place) => narrow({place})} />
          )}
        </div>

        {loadError ? (
          <div className="space-y-3 py-6 text-center text-sm text-[#a4402b]">
            <p role="alert">{data ? `This list may be out of date. ${loadError}` : loadError}</p>
            <button type="button" onClick={() => load(filters)} className={quietButton}>Try again</button>
          </div>
        ) : null}
        {!data && !loadError ? <div className="py-10"><DaisyLoader /></div> : null}

        {data ? (
          <div className={`space-y-4 transition-opacity duration-200 ${loading ? "opacity-60" : ""}`}>
            {data.total ? (
              <p className="text-sm text-forest-700">
                <span className="font-semibold text-forest-900">{data.confirmed.toLocaleString("en-GB")}</span> {data.confirmed === 1 ? "sale" : "sales"}, <span className="font-semibold text-forest-900"><Money {...data.revenue} /></span> Natlovers revenue
                {data.total > data.confirmed ? `. ${data.total - data.confirmed} void, not counted` : ""}
              </p>
            ) : (
              <p className="py-10 text-center text-sm text-forest-600">
                {filtering ? "No sale matches that." : filters.side === "retail" ? "No retail sales yet. Website orders appear here once they are marked as paid, and direct sales once they are logged." : "No sales yet."}
              </p>
            )}
            {data.sales.length ? (
              <ul>
                {data.sales.map((sale) => (
                  <SaleRow
                    key={sale.id}
                    sale={sale}
                    open={openId === sale.id}
                    busy={busyId === sale.id}
                    onToggle={() => setOpenId(openId === sale.id ? null : sale.id)}
                    onEdit={() => openForm(formFromSale(sale), sale)}
                    onVoid={() => voidSale(sale)}
                    onAddFiles={(files) => act(sale.id, async () => sayFailed(await uploadProof(sale.id, files)) || null, files.length === 1 ? "Proof added." : `${files.length} files added.`)}
                    onRemoveFile={(document) => removeFile(sale, document)}
                  />
                ))}
              </ul>
            ) : null}
            {data.total ? (
              <PaginationBar page={data.page} totalPages={totalPages} totalItems={data.total} pageSize={filters.size} onPageChange={(page) => setFilters((now) => ({...now, page}))} onPageSizeChange={(size) => narrow({size})} />
            ) : null}
          </div>
        ) : null}
      </div>
      {dialog}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
