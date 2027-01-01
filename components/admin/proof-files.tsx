"use client";

import {useEffect, useState, type DragEvent} from "react";
import {FileText, ImagePlus, X} from "lucide-react";
import {Dropdown} from "@/components/stockist/glass";
import {MAX_DOCUMENTS_PER_SALE, MAX_DOCUMENT_BYTES, PROOF_TYPES, guessDocumentKind, saleDocumentKindLabels, saleDocumentKinds, type SaleDocumentKind, type SaleDocumentView} from "@/lib/sale-shared";

// The proof of a sale: a nota, a transfer receipt, a WhatsApp screenshot, a resi or a report. Files are
// chosen here and sent when the form is saved; what is already saved is listed with them.

export type PendingFile = {key: string; file: File; kind: SaleDocumentKind};

const OFFLINE = "Could not reach the server. Please try again.";
export async function send<T>(url: string, init: RequestInit): Promise<{data?: T; error?: string}> {
  try {
    const response = await fetch(url, init);
    const data = await response.json().catch(() => null);
    return response.ok && data ? {data: data as T} : {error: data?.error ?? "Something went wrong. Please try again."};
  } catch {
    return {error: OFFLINE};
  }
}
export const sendJson = <T,>(url: string, method: string, body: unknown) => send<T>(url, {method, headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});

const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;
const LONGEST_SIDE = 2400;

// Phone photos are often larger than one upload may be. They are made smaller here, still sharp
// enough to read a nota. PDFs, tables and small pictures are sent as they are.
export async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= SHRINK_ABOVE_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", {type: "image/jpeg"}) : file;
  } catch {
    return file;
  }
}

// Sends files one at a time, because the hosting limits one request, and returns the ones that failed.
export async function uploadProof(saleId: string, files: PendingFile[], onProgress?: (done: number) => void): Promise<{file: PendingFile; error: string}[]> {
  const failed: {file: PendingFile; error: string}[] = [];
  for (const [index, file] of files.entries()) {
    onProgress?.(index + 1);
    const body = new FormData();
    body.set("file", await shrinkPhoto(file.file));
    body.set("kind", file.kind);
    const {error} = await send(`/api/admin/sales/${saleId}/documents`, {method: "POST", body});
    if (error) failed.push({file, error});
  }
  return failed;
}

const kindOptions = saleDocumentKinds.map((kind) => ({value: kind, label: saleDocumentKindLabels[kind]}));
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

function Preview({file}: {file: File}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return <Thumbnail src={url} />;
}
// eslint-disable-next-line @next/next/no-img-element -- a picture still on this device, or one only admins can open
export const Thumbnail = ({src}: {src: string | null}) => (src ? <img src={src} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg border border-[#e7ddc6] object-cover" /> : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border border-[#e7ddc6] bg-[#eee7d8]"><FileText className="h-5 w-5 text-forest-600" /></span>);

export function SavedProof({saleId, document, onRemove, disabled}: {saleId: string; document: SaleDocumentView; onRemove?: () => void; disabled?: boolean}) {
  const url = `/api/admin/sales/${saleId}/documents/${document.id}`;
  return (
    <div className="flex items-center gap-3">
      <a href={url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-3">
        <Thumbnail src={document.contentType.startsWith("image/") ? url : null} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-forest-900 underline decoration-[#d4c5ab] underline-offset-4">{document.fileName}</span>
          <span className="block text-xs text-forest-600">{saleDocumentKindLabels[document.kind]} · {size(document.sizeBytes)}</span>
        </span>
      </a>
      {onRemove ? <button type="button" disabled={disabled} aria-label={`Remove ${document.fileName}`} onClick={onRemove} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-forest-600 hover:text-[#a4402b] disabled:opacity-40"><X className="h-4 w-4" /></button> : null}
    </div>
  );
}

export function ProofFiles({files, onChange, saved = 0}: {files: PendingFile[]; onChange: (files: PendingFile[]) => void; saved?: number}) {
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const room = MAX_DOCUMENTS_PER_SALE - saved - files.length;
  function add(list: File[]) {
    // A large photo is made smaller before it is sent; anything else over the limit can't be.
    const fits = list.filter((file) => file.size > 0 && (file.type.startsWith("image/") || file.size <= MAX_DOCUMENT_BYTES));
    const refused = list.filter((file) => !fits.includes(file));
    setProblem(
      refused.length ? `${refused.map((file) => file.name).join(", ")}: over 4 MB or empty, so it was not added.`
      : fits.length > room ? `A sale can hold up to ${MAX_DOCUMENTS_PER_SALE} files. The last ${fits.length - room} were not added.`
      : null
    );
    onChange([...files, ...fits.slice(0, Math.max(0, room)).map((file) => ({key: crypto.randomUUID(), file, kind: guessDocumentKind(file.name)}))]);
  }
  const drag = (inside: boolean) => (event: DragEvent) => {
    event.preventDefault();
    setOver(inside);
  };
  return (
    <div className="space-y-3">
      {room > 0 ? (
        <label
          onDragOver={drag(true)}
          onDragLeave={drag(false)}
          onDrop={(event) => {
            drag(false)(event);
            add(Array.from(event.dataTransfer.files));
          }}
          className={`proof-drop flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed px-4 py-4 sm:px-5 ${over ? "is-over" : ""}`}
        >
          <span className="glass-icon-btn grid h-11 w-11 shrink-0 place-items-center rounded-full text-forest-800"><ImagePlus className="h-5 w-5" /></span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-forest-900">Add photos or files</span>
            <span className="block text-xs text-forest-600">Photo, PDF, Excel or CSV. You can choose several at once.</span>
          </span>
          <input type="file" multiple accept={PROOF_TYPES} className="sr-only" onChange={(event) => {
            const list = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (list.length) add(list);
          }} />
        </label>
      ) : null}
      {files.map((item) => (
        <div key={item.key} className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-x-2 gap-y-2 sm:grid-cols-[minmax(0,1fr)_13rem_2.75rem]">
          <span className="flex min-w-0 items-center gap-3">
            <Preview file={item.file} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-forest-900">{item.file.name}</span>
              <span className="block text-xs text-forest-600">{size(item.file.size)}</span>
            </span>
          </span>
          <span className="max-sm:order-last max-sm:col-span-2">
            <Dropdown label={`What is ${item.file.name}`} options={kindOptions} value={item.kind} onChange={(kind) => onChange(files.map((file) => (file.key === item.key ? {...file, kind: kind as SaleDocumentKind} : file)))} />
          </span>
          <button type="button" aria-label={`Remove ${item.file.name}`} onClick={() => onChange(files.filter((file) => file.key !== item.key))} className="grid h-11 w-11 place-items-center rounded-full text-forest-600 hover:text-[#a4402b]"><X className="h-4 w-4" /></button>
        </div>
      ))}
      {problem ? <p role="alert" className="text-sm font-medium text-[#a4402b]">{problem}</p> : null}
    </div>
  );
}
