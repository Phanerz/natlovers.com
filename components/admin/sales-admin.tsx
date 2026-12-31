"use client";

import Link from "next/link";
import type {Route} from "next";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {ChevronDown, FileText, Paperclip, Plus, Search, X} from "lucide-react";
import {OrderTotal} from "@/components/money";
import {
  MAX_DOCUMENTS_PER_SALE,
  formatSerial,
  saleChannelLabels,
  saleDocumentKindLabels,
  saleDocumentKinds,
  type SaleChannel,
  type SaleDocumentKind,
  type SaleDocumentView,
  type SaleView,
  type SalesPageData
} from "@/lib/sale-shared";
import {DEFAULT_PAGE_SIZE, PageSize, PaginationBar} from "./pagination-bar";
import {SaleForm, formatRupiah} from "./sale-form";
import {SaleFormState, createPayload, detailsPayload, emptySaleForm, formFromSale, shrinkPhoto} from "./sale-form-state";
import {Toast, ToastState} from "./toast";
import {useConfirm} from "./use-confirm";

const channelStyles: Record<SaleChannel, string> = {
  website: "bg-[#dbe6f2] text-[#2a4a70]",
  direct: "bg-[#dcead0] text-[#2f5b2b]",
  beli_putus: "bg-[#eee4cd] text-forest-700",
  consignment: "bg-[#f6ddc9] text-[#8a4a1f]"
};

const OFFLINE = "Could not reach the server. Please try again.";
const formatDay = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"});
const destination = (sale: SaleView) => sale.locationName ?? sale.buyerName ?? "-";
const filterClass = "rounded-full border border-[#d4c5ab] bg-[#fffdf9] px-4 py-2.5 text-sm font-medium text-forest-800 outline-none focus:border-forest-400";

async function send<T>(url: string, init: RequestInit): Promise<{data?: T; error?: string}> {
  try {
    const response = await fetch(url, init);
    const data = await response.json().catch(() => null);
    return response.ok && data ? {data: data as T} : {error: data?.error ?? "Something went wrong. Please try again."};
  } catch {
    return {error: OFFLINE};
  }
}
const sendJson = <T,>(url: string, method: string, body: unknown) => send<T>(url, {method, headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});

async function uploadProof(saleId: string, file: File, kind: SaleDocumentKind) {
  const formData = new FormData();
  formData.set("file", await shrinkPhoto(file));
  formData.set("kind", kind);
  return send<{document: SaleDocumentView}>(`/api/admin/sales/${saleId}/documents`, {method: "POST", body: formData});
}

function Detail({label, value}: {label: string; value: string | null}) {
  return value ? (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-500">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-forest-900">{value}</dd>
    </div>
  ) : null;
}

function SaleRow({
  sale,
  open,
  busy,
  onToggle,
  onEdit,
  onVoid,
  onAddFiles,
  onRemoveFile
}: {
  sale: SaleView;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onVoid: () => void;
  onAddFiles: (files: File[], kind: SaleDocumentKind) => void;
  onRemoveFile: (document: SaleDocumentView) => void;
}) {
  const [kind, setKind] = useState<SaleDocumentKind>("nota");
  const isVoid = sale.status === "void";
  const pieces = sale.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <li className="border-t border-[#e7ddc6]">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 py-4 text-left sm:gap-5">
        <span className={`w-14 shrink-0 font-display text-xl text-forest-900 ${isVoid ? "line-through opacity-60" : ""}`}>{formatSerial(sale.serial)}</span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-forest-900">{destination(sale)}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${channelStyles[sale.channel]}`}>{saleChannelLabels[sale.channel]}</span>
            {isVoid ? <span className="rounded-full bg-[#ece7e1] px-2.5 py-0.5 text-[11px] font-semibold text-[#5a5248]">Void</span> : null}
          </span>
          <span className="block text-sm text-forest-700">{sale.items.map((item) => `${item.productName} ×${item.quantity}`).join(", ")}</span>
          <span className="flex flex-wrap gap-x-3 text-xs text-forest-500">
            <span>{formatDay(sale.soldOn)}</span>
            <span>
              {pieces} {pieces === 1 ? "piece" : "pieces"}
            </span>
            <span>{sale.documents.length ? `${sale.documents.length} proof ${sale.documents.length === 1 ? "file" : "files"}` : "No proof yet"}</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-sm font-semibold text-forest-900">
          <span className={`text-right ${isVoid ? "line-through opacity-60" : ""}`}><OrderTotal order={sale} /></span>
          <ChevronDown className={`h-4 w-4 text-forest-500 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open ? (
        <div className="space-y-5 pb-6 sm:pl-[4.75rem]">
          <ul className="space-y-2">
            {sale.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm">
                <span className="min-w-0 text-forest-900">
                  {item.productName} <span className="text-forest-500">×{item.quantity}</span>
                  <span className="block break-all text-xs font-semibold text-forest-700">{item.sku ?? `No. ${formatSerial(sale.serial)}`}</span>
                </span>
                <span className="text-forest-700"><OrderTotal order={{currency: sale.currency, totalIdr: item.priceIdr, totalUsdCents: item.priceUsdCents, rate: sale.rate}} /> each</span>
              </li>
            ))}
          </ul>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Detail label="Sent to" value={[sale.locationName, sale.address].filter(Boolean).join("\n") || null} />
            <Detail label={sale.locationName ? "Contact person" : "Buyer"} value={[sale.buyerName, sale.buyerPhone, sale.buyerEmail].filter(Boolean).join("\n") || null} />
            <Detail label="Website order" value={sale.orderRef} />
            <Detail label="Nota number" value={sale.referenceNumber} />
            <Detail label="Note" value={sale.note} />
            <Detail label={sale.channel === "website" ? "Payment confirmed by" : "Logged by"} value={sale.recordedByEmail} />
            <Detail label="Voided by" value={sale.voidedByEmail} />
          </dl>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-500">Proof</p>
            {sale.documents.map((document) => (
              <div key={document.id} className="flex items-center gap-2 text-sm">
                <FileText className="h-4 w-4 shrink-0 text-forest-500" />
                <a href={`/api/admin/sales/${sale.id}/documents/${document.id}`} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate font-medium text-forest-800 underline underline-offset-2">
                  {document.fileName}
                </a>
                <span className="shrink-0 text-xs text-forest-500">{saleDocumentKindLabels[document.kind]}</span>
                <button type="button" disabled={busy} aria-label={`Remove ${document.fileName}`} onClick={() => onRemoveFile(document)} className="shrink-0 p-1 text-forest-500 hover:text-red-700 disabled:opacity-50">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {sale.documents.length < MAX_DOCUMENTS_PER_SALE ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <select value={kind} aria-label="Kind of proof" onChange={(event) => setKind(event.target.value as SaleDocumentKind)} className="rounded-full border border-[#d4c5ab] bg-[#fffdf9] px-3 py-2 text-xs font-medium text-forest-800 outline-none focus:border-forest-400">
                  {saleDocumentKinds.map((option) => (
                    <option key={option} value={option}>
                      {saleDocumentKindLabels[option]}
                    </option>
                  ))}
                </select>
                <label className={`flex cursor-pointer items-center gap-1.5 rounded-full border border-[#d4c5ab] px-4 py-2 text-xs font-semibold text-forest-700 focus-within:border-forest-400 ${busy ? "pointer-events-none opacity-50" : ""}`}>
                  <Paperclip className="h-3.5 w-3.5" /> {busy ? "Saving..." : "Add files"}
                  <input
                    type="file"
                    multiple
                    disabled={busy}
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    onChange={(event) => {
                      const files = Array.from(event.target.files ?? []);
                      event.target.value = "";
                      if (files.length) onAddFiles(files, kind);
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
            ) : null}
          </div>

          {sale.stockistId ? (
            <Link href={"/stockist/sales?from=2000-01-01" as Route} className="text-sm font-semibold text-forest-700 underline underline-offset-2">
              Open in the stockist portal
            </Link>
          ) : null}
          {sale.channel !== "website" && !sale.stockistId && !isVoid ? (
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" disabled={busy} onClick={onEdit} className="rounded-full border border-[#d4c5ab] px-4 py-2 text-xs font-semibold text-forest-700 disabled:opacity-50">
                Edit details
              </button>
              <button type="button" disabled={busy} onClick={onVoid} className="text-xs font-medium text-red-700 hover:text-red-900 disabled:opacity-50">
                Void this sale
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function SalesAdmin() {
  const [data, setData] = useState<SalesPageData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<SaleFormState | null>(null);
  const [editing, setEditing] = useState<SaleView | null>(null);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState<SaleChannel | "">("");
  const [hotel, setHotel] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);
  const {confirm, dialog} = useConfirm();
  const top = useRef<HTMLDivElement>(null);
  // Set the instant Save is pressed, so a fast second press can't send the files again.
  const saving = useRef(false);

  const load = useCallback(async () => {
    const result = await send<SalesPageData>("/api/admin/sales", {cache: "no-store"});
    if (result.data) setData(result.data);
    setLoadError(result.error ?? null);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    // An error stays until it is dismissed: it may name a file that still has to be added.
    if (toast?.type !== "success") return;
    const timeout = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  function openForm(next: SaleFormState, sale: SaleView | null) {
    setForm(next);
    setEditing(sale);
    setErrorMessage(null);
    window.requestAnimationFrame(() => top.current?.scrollIntoView({behavior: "smooth", block: "start"}));
  }

  function closeForm() {
    setForm(null);
    setEditing(null);
  }

  // Sends files one at a time and returns what went wrong, if anything.
  async function uploadAll(saleId: string, files: {file: File; kind: SaleDocumentKind}[], onProgress?: (done: number) => void): Promise<string[]> {
    const failed: string[] = [];
    for (const [index, item] of files.entries()) {
      onProgress?.(index + 1);
      const result = await uploadProof(saleId, item.file, item.kind);
      if (result.error) failed.push(`${item.file.name}: ${result.error}`);
    }
    return failed;
  }

  async function submit() {
    if (!form || saving.current) return;
    saving.current = true;
    setSubmitting("Saving...");
    setErrorMessage(null);
    const result = editing
      ? await sendJson<{sale: SaleView}>(`/api/admin/sales/${editing.id}`, "PATCH", detailsPayload(form))
      : await sendJson<{sale: SaleView}>("/api/admin/sales", "POST", createPayload(form));
    if (!result.data) {
      setErrorMessage(result.error ?? OFFLINE);
      setSubmitting(null);
      saving.current = false;
      return;
    }
    const {sale} = result.data;
    const failed = editing ? [] : await uploadAll(sale.id, form.files, (done) => setSubmitting(`Uploading proof ${done} of ${form.files.length}...`));
    const label = `Sale ${formatSerial(sale.serial)}`;
    setToast(failed.length ? {type: "error", message: `${label} is saved, but not all of its proof. ${failed.join(" ")} Add it again from the sale below.`} : {type: "success", message: `${label} saved.`});
    setSearch("");
    setChannel("");
    setHotel("");
    if (!editing) setPage(1);
    setOpenId(sale.id);
    await load();
    setSubmitting(null);
    saving.current = false;
    closeForm();
  }

  async function act(saleId: string, work: () => Promise<string | null>, done: string) {
    setBusyId(saleId);
    const error = await work();
    setToast(error ? {type: "error", message: error} : {type: "success", message: done});
    await load();
    setBusyId(null);
  }

  async function voidSale(sale: SaleView) {
    const confirmed = await confirm({
      title: `Void sale ${formatSerial(sale.serial)}?`,
      description: "It stays in the list marked Void, its number is not used again, and any stock it took is put back. This cannot be undone.",
      confirmLabel: "Void sale",
      tone: "danger"
    });
    if (confirmed) await act(sale.id, async () => (await sendJson(`/api/admin/sales/${sale.id}`, "PATCH", {action: "void"})).error ?? null, `Sale ${formatSerial(sale.serial)} voided.`);
  }

  async function removeFile(sale: SaleView, document: SaleDocumentView) {
    const confirmed = await confirm({title: "Remove this proof?", description: `"${document.fileName}" will be deleted for good.`, confirmLabel: "Remove", tone: "danger"});
    if (confirmed) await act(sale.id, async () => (await send(`/api/admin/sales/${sale.id}/documents/${document.id}`, {method: "DELETE"})).error ?? null, "Proof removed.");
  }

  const sales = useMemo(() => data?.sales ?? [], [data]);
  // Hotels are matched by name, so one since removed from the map can still be looked up.
  const hotelNames = useMemo(() => [...new Set(sales.flatMap((sale) => (sale.locationName ? [sale.locationName] : [])))].sort(), [sales]);
  const filtered = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return sales.filter((sale) => {
      if (channel && sale.channel !== channel) return false;
      if (hotel && sale.locationName !== hotel) return false;
      const text = [formatSerial(sale.serial), sale.orderRef, sale.locationName, sale.buyerName, sale.buyerPhone, sale.buyerEmail, sale.address, sale.referenceNumber, sale.note, ...sale.items.flatMap((item) => [item.productName, item.sku])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [sales, search, channel, hotel]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div ref={top} className="scroll-mt-28 space-y-6">
      {form && data ? (
        <SaleForm
          key={editing?.id ?? form.idempotencyKey}
          form={form}
          onChange={setForm}
          onSubmit={submit}
          onCancel={closeForm}
          products={data.products}
          hotels={data.hotels}
          nextSerial={data.nextSerial}
          editing={editing}
          submitting={submitting}
          errorMessage={errorMessage}
        />
      ) : (
        <div className="card space-y-5 p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl text-forest-900">Confirmed sales ({sales.filter((sale) => sale.status === "confirmed").length})</h2>
              {data ? <p className="mt-1 text-sm text-forest-600">Next number: {formatSerial(data.nextSerial)}</p> : null}
            </div>
            <button
              type="button"
              disabled={!data}
              onClick={() => openForm(emptySaleForm(), null)}
              className="glass-btn-primary flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold text-sand-50 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Log a sale
            </button>
          </div>

          {sales.length ? (
            <div className="flex flex-wrap gap-3">
              <label className="relative min-w-0 flex-1 basis-56">
                <span className="sr-only">Search by number, SKU, product, buyer or hotel</span>
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-full border border-[#d4c5ab] bg-[#fffdf9] py-2.5 pl-10 pr-4 text-sm text-forest-900 outline-none focus:border-forest-400"
                />
              </label>
              <select
                aria-label="Kind of sale"
                value={channel}
                onChange={(event) => {
                  setChannel(event.target.value as SaleChannel | "");
                  setPage(1);
                }}
                className={filterClass}
              >
                <option value="">All kinds</option>
                {(Object.keys(saleChannelLabels) as SaleChannel[]).map((option) => (
                  <option key={option} value={option}>
                    {saleChannelLabels[option]}
                  </option>
                ))}
              </select>
              {hotelNames.length ? (
                <select
                  aria-label="Hotel"
                  value={hotel}
                  onChange={(event) => {
                    setHotel(event.target.value);
                    setPage(1);
                  }}
                  className={`${filterClass} max-w-full`}
                >
                  <option value="">All hotels</option>
                  {hotelNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
          ) : null}

          {loadError ? (
            <div className="space-y-3 py-6 text-center text-sm text-red-600">
              <p role="alert">{data ? `This list may be out of date. ${loadError}` : loadError}</p>
              <button type="button" onClick={load} className="rounded-full border border-[#d4c5ab] px-4 py-2 text-xs font-semibold text-forest-700">
                Try again
              </button>
            </div>
          ) : null}
          {!data && !loadError ? <p className="py-10 text-center text-sm text-forest-600">Loading sales...</p> : null}
          {data && !sales.length ? (
            <p className="py-10 text-center text-sm text-forest-600">No sales yet. Website orders appear here once you mark them as paid.</p>
          ) : null}
          {sales.length && !filtered.length ? <p className="py-10 text-center text-sm text-forest-600">No sale matches that.</p> : null}

          {pageItems.length ? (
            <ul>
              {pageItems.map((sale) => (
                <SaleRow
                  key={sale.id}
                  sale={sale}
                  open={openId === sale.id}
                  busy={busyId === sale.id}
                  onToggle={() => setOpenId(openId === sale.id ? null : sale.id)}
                  onEdit={() => openForm(formFromSale(sale), sale)}
                  onVoid={() => voidSale(sale)}
                  onAddFiles={(files, kind) =>
                    act(sale.id, async () => (await uploadAll(sale.id, files.map((file) => ({file, kind})))).join(" ") || null, files.length === 1 ? "Proof added." : `${files.length} files added.`)
                  }
                  onRemoveFile={(document) => removeFile(sale, document)}
                />
              ))}
            </ul>
          ) : null}

          {filtered.length ? (
            <PaginationBar
              page={currentPage}
              totalPages={totalPages}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          ) : null}
        </div>
      )}

      {dialog}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
