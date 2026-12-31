"use client";

import Link from "next/link";
import {useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode} from "react";
import {ChevronRight, Download, ExternalLink, FileSpreadsheet, FileText, Folder as FolderIcon, FolderInput, FolderPlus, LayoutGrid, List, MoreVertical, Pencil, Trash2, Upload} from "lucide-react";
import {useConfirm} from "@/components/admin/use-confirm";
import {createFolder, deleteFile, deleteFolder, moveItem, renameItem, showSaved} from "@/lib/stockist/actions";
import type {Drive as DriveData, FileRow, Folder} from "@/lib/stockist/read";
import {DOCUMENT_TYPES, Problem, uploadFile, useSave} from "./forms";
import {fieldClass, mainButton, quietButton, to} from "./ui";
import {usePending} from "./use-pending";

// Documents, laid out like Google Drive: folders first, then files, as pictures or as a list. Open a
// folder by pressing it, drop files in to upload them, and drag things onto a folder or use the dots.

type Item = {kind: "folder" | "file"; id: string; name: string};
type Asking = {do: "new"} | {do: "rename" | "move"; item: Item};

const DRAGGED = "application/x-natlovers-item";
const address = (folder: string | null) => to(folder ? `/stockist/documents?folder=${folder}` : "/stockist/documents");
const fileAddress = (id: string, query = "") => `/api/admin/stockist/files/${id}${query}`;
const day = (value: Date) => value.toLocaleDateString("en-GB", {timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric"});
const size = (bytes: number) => (bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const things = (count: number) => (count ? `${count} ${count === 1 ? "item" : "items"}` : "Empty");

function FileIcon({file, className}: {file: FileRow; className: string}) {
  return file.contentType === "application/pdf" || file.contentType.startsWith("image/") ? <FileText className={`${className} text-[#a4402b]`} /> : <FileSpreadsheet className={`${className} text-[#3f7a4a]`} />;
}

export function Drive({data, folder, searching}: {data: DriveData; folder: string | null; searching: boolean}) {
  // The dialog below saves through this too: it is gone before the page has been updated, and a save
  // has to be followed until then (see use-pending.ts).
  const saver = useSave();
  const {save, error, setError, busy} = saver;
  const {confirm, dialog} = useConfirm();
  const [, start] = usePending();
  const [view, setView] = useState<"grid" | "list">("grid");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  // The folder something is being held over; "here" is the open folder itself, for files from the computer.
  const [over, setOver] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (localStorage.getItem("stockist-documents-view") === "list") setView("list");
  }, []);
  const look = (next: "grid" | "list") => {
    setView(next);
    localStorage.setItem("stockist-documents-view", next);
  };

  async function upload(files: File[], into: string | null) {
    const failed: string[] = [];
    setError(null);
    for (const [index, file] of files.entries()) {
      setProgress(files.length > 1 ? `Uploading ${index + 1} of ${files.length}...` : "Uploading...");
      const problem = await uploadFile(file, into ? {folderId: into} : {});
      if (problem) failed.push(`${file.name}: ${problem}`);
    }
    if (failed.length < files.length) start(async () => void (await showSaved().catch(() => undefined)));
    setError(failed.join(" ") || null);
    setProgress(null);
  }

  // What can be dropped on a folder (or on a step of the path above): files from the computer, or an item from here.
  const target = (id: string | null, key: string) => ({
    onDragOver: (event: DragEvent) => {
      const kinds = event.dataTransfer.types;
      if (!kinds.includes(DRAGGED) && !kinds.includes("Files")) return;
      event.preventDefault();
      event.stopPropagation();
      if (over !== key) setOver(key);
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setOver(null);
      const held = event.dataTransfer.getData(DRAGGED);
      if (held) {
        const item = JSON.parse(held) as Item & {from: string | null};
        if (item.id !== id && item.from !== id) void save(() => moveItem({kind: item.kind, id: item.id}, id));
      } else if (event.dataTransfer.files.length && !progress) void upload(Array.from(event.dataTransfer.files), id);
    }
  });
  const source = (item: Item, from: string | null) => ({
    draggable: true,
    onDragStart: (event: DragEvent) => {
      event.dataTransfer.setData(DRAGGED, JSON.stringify({...item, from}));
      event.dataTransfer.effectAllowed = "move";
    },
    onDragEnd: () => setOver(null)
  });

  async function remove(item: Item) {
    const sure = await confirm({title: item.kind === "folder" ? "Delete this folder?" : "Delete this document?", description: item.kind === "folder" ? `${item.name} will be deleted. A folder can only be deleted when it is empty.` : `${item.name} will be deleted for good.`, confirmLabel: "Delete", tone: "danger"});
    if (sure) await save(() => (item.kind === "folder" ? deleteFolder(item.id) : deleteFile(item.id)));
  }
  const menu = (item: Item) => (
    <Menu label={`More for ${item.name}`}>
      {item.kind === "file" ? (
        <>
          <a href={fileAddress(item.id)} target="_blank" rel="noopener"><ExternalLink /> Open</a>
          <a href={fileAddress(item.id, "?download")} download><Download /> Download</a>
        </>
      ) : null}
      <button type="button" onClick={() => setAsking({do: "rename", item})}><Pencil /> Rename</button>
      <button type="button" onClick={() => setAsking({do: "move", item})}><FolderInput /> Move to...</button>
      <button type="button" onClick={() => void remove(item)} className="!text-[#a4402b]"><Trash2 /> Delete</button>
    </Menu>
  );
  const opened = (file: FileRow, className: string, children: ReactNode) => <a href={fileAddress(file.id)} target="_blank" rel="noopener" draggable={false} title={file.fileName} className={className}>{children}</a>;
  const held = (key: string) => (over === key ? "!border-forest-400 !bg-[#e4ead6]" : "");
  const empty = !data.folders.length && !data.files.length;
  const here = searching ? {} : target(folder, "here");

  return (
    <section className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <nav aria-label="Folder" className="flex min-w-0 flex-wrap items-center gap-0.5 text-lg text-forest-900">
          {[{id: null as string | null, name: "Documents"}, ...(searching ? [] : data.path)].map((step, index, all) => (
            <span key={step.id ?? "top"} className="flex min-w-0 items-center gap-0.5">
              {index ? <ChevronRight className="h-4 w-4 shrink-0 text-forest-500" /> : null}
              {index === all.length - 1 && !searching ? (
                <span aria-current="page" className="min-w-0 break-words px-2.5 py-1.5 font-semibold">{step.name}</span>
              ) : (
                <Link href={address(step.id)} {...target(step.id, `path-${step.id}`)} className={`min-w-0 break-words rounded-full border border-transparent px-2.5 py-1.5 hover:bg-[#eee7d8] ${held(`path-${step.id}`)}`}>{step.name}</Link>
              )}
            </span>
          ))}
          {searching ? <span className="flex items-center gap-0.5"><ChevronRight className="h-4 w-4 text-forest-500" /><span className="px-2.5 py-1.5 font-semibold">Search results</span></span> : null}
        </nav>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_6rem] lg:w-[29rem]">
          <button type="button" disabled={busy || searching} onClick={() => setAsking({do: "new"})} className={quietButton}><FolderPlus className="h-4 w-4" /> New folder</button>
          <button type="button" disabled={Boolean(progress) || searching} onClick={() => picker.current?.click()} className={mainButton}><Upload className="h-4 w-4" /> {progress ?? "Upload"}</button>
          <input ref={picker} type="file" multiple accept={DOCUMENT_TYPES} aria-label="Choose files to upload" tabIndex={-1} className="sr-only" onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (files.length) void upload(files, folder);
          }} />
          <span role="group" aria-label="View" className="col-span-2 grid h-11 grid-cols-2 gap-0.5 rounded-full border border-[#d4c5ab] bg-[#fffdf9] p-1 sm:col-span-1">
            {([["grid", LayoutGrid, "Show as pictures"], ["list", List, "Show as a list"]] as const).map(([name, Icon, label]) => (
              <button key={name} type="button" aria-label={label} title={label} aria-pressed={view === name} onClick={() => look(name)} className={`grid place-items-center rounded-full ${view === name ? "flat-nav-active text-sand-50" : "text-forest-700 hover:bg-[#eee7d8]"}`}><Icon className="h-4 w-4" /></button>
            ))}
          </span>
        </div>
      </div>
      <Problem>{asking ? null : error}</Problem>
      <div {...here} aria-busy={busy} className={`card min-h-80 space-y-6 border p-4 transition-opacity sm:p-6 ${busy ? "opacity-60" : ""} ${held("here")}`}>
        {empty ? (
          <div className="grid min-h-64 place-items-center text-center text-sm text-forest-600">
            {searching ? "Nothing has that name." : <span><Upload className="mx-auto mb-3 h-8 w-8 text-forest-500" />Drop files here, or press Upload.<span className="mt-1 block text-xs text-forest-500">PDF, Excel, CSV and photos, up to 4 MB each.</span></span>}
          </div>
        ) : view === "grid" ? (
          <>
            {data.folders.length ? (
              <div>
                <h2 className="pb-3 text-sm font-semibold text-forest-700">Folders</h2>
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {data.folders.map((row) => (
                    <li key={row.id} {...source({kind: "folder", id: row.id, name: row.name}, folder)} {...target(row.id, row.id)} className={`flex min-w-0 items-center rounded-xl border border-[#d4c5ab] bg-[#fffdf9] pr-1 hover:border-forest-400 ${held(row.id)}`}>
                      <Link href={address(row.id)} draggable={false} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">
                        <FolderIcon className="h-6 w-6 shrink-0 fill-[#d9b45c] text-[#b98f35]" />
                        <span className="min-w-0"><span className="block truncate text-sm font-semibold text-forest-900" title={row.name}>{row.name}</span><span className="block text-xs text-forest-500">{things(row.items)}</span></span>
                      </Link>
                      {menu({kind: "folder", id: row.id, name: row.name})}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {data.files.length ? (
              <div>
                <h2 className="pb-3 text-sm font-semibold text-forest-700">Files</h2>
                <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                  {data.files.map((file) => (
                    <li key={file.id} {...source({kind: "file", id: file.id, name: file.fileName}, file.folderId)} className="min-w-0 rounded-xl border border-[#d4c5ab] bg-[#fffdf9] hover:border-forest-400">
                      {opened(file, "grid h-32 place-items-center overflow-hidden rounded-t-xl bg-[#eee7d8]", file.contentType.startsWith("image/") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={fileAddress(file.id, "?thumb")} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                      ) : <FileIcon file={file} className="h-10 w-10" />)}
                      <div className="flex items-center pr-1">
                        {opened(file, "min-w-0 flex-1 py-2.5 pl-3", <><span className="block truncate text-sm font-semibold text-forest-900">{file.fileName}</span><span className="block truncate text-xs text-forest-500">{file.place ?? day(file.createdAt)}</span></>)}
                        {menu({kind: "file", id: file.id, name: file.fileName})}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <div>
            <div aria-hidden className="grid grid-cols-[minmax(0,1fr)_2.75rem] gap-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-500 sm:grid-cols-[minmax(0,1fr)_8rem_6rem_2.75rem]">
              <span>Name</span><span className="hidden sm:block">{searching ? "Folder" : "Added"}</span><span className="hidden sm:block">Size</span><span />
            </div>
            <ul className="text-sm text-forest-900">
              {data.folders.map((row) => (
                <li key={row.id} {...source({kind: "folder", id: row.id, name: row.name}, folder)} {...target(row.id, row.id)} className={`grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-3 border-t border-[#e7ddc6] hover:bg-[#eee7d8] sm:grid-cols-[minmax(0,1fr)_8rem_6rem_2.75rem] ${held(row.id)}`}>
                  <Link href={address(row.id)} draggable={false} className="flex min-w-0 items-center gap-3 py-3"><FolderIcon className="h-5 w-5 shrink-0 fill-[#d9b45c] text-[#b98f35]" /><span className="truncate font-semibold">{row.name}</span></Link>
                  <span className="hidden sm:block" /><span className="hidden text-forest-500 sm:block">{things(row.items)}</span>
                  {menu({kind: "folder", id: row.id, name: row.name})}
                </li>
              ))}
              {data.files.map((file) => (
                <li key={file.id} {...source({kind: "file", id: file.id, name: file.fileName}, file.folderId)} className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-3 border-t border-[#e7ddc6] hover:bg-[#eee7d8] sm:grid-cols-[minmax(0,1fr)_8rem_6rem_2.75rem]">
                  {opened(file, "flex min-w-0 items-center gap-3 py-3", <><FileIcon file={file} className="h-5 w-5 shrink-0" /><span className="truncate font-medium">{file.fileName}</span></>)}
                  <span className="hidden truncate text-forest-600 sm:block">{file.place ?? day(file.createdAt)}</span>
                  <span className="hidden text-forest-600 sm:block">{size(file.sizeBytes)}</span>
                  {menu({kind: "file", id: file.id, name: file.fileName})}
                </li>
              ))}
            </ul>
          </div>
        )}
        {data.more ? <p className="text-xs text-forest-500">Only the first 500 files are shown. Search for the name to find the others.</p> : null}
      </div>
      {asking ? <Ask key={asking.do === "new" ? "new" : asking.item.id + asking.do} asking={asking} folder={folder} all={data.all} saver={saver} onClose={() => setAsking(null)} /> : null}
      {dialog}
    </section>
  );
}

// The three dots. It closes on a press anywhere else, on Escape, or once something is chosen.
function Menu({label, children}: {label: string; children: ReactNode}) {
  const [place, setPlace] = useState<{top?: number; bottom?: number; right: number} | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!place) return;
    list.current?.querySelector<HTMLElement>("a,button")?.focus({preventScroll: true});
    const outside = (event: Event) => {
      if (!list.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setPlace(null);
    };
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setPlace(null);
      button.current?.focus();
    };
    const scroll = () => setPlace(null);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", scroll);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", scroll);
    };
  }, [place]);
  function open() {
    if (place) return setPlace(null);
    const box = button.current!.getBoundingClientRect();
    const right = Math.max(8, document.documentElement.clientWidth - box.right);
    // Upwards when there is no room below.
    setPlace(box.bottom + 250 > window.innerHeight ? {bottom: window.innerHeight - box.top + 4, right} : {top: box.bottom + 4, right});
  }
  return (
    <span className="shrink-0">
      <button ref={button} type="button" aria-label={label} aria-haspopup="true" aria-expanded={Boolean(place)} onClick={open} className="grid h-11 w-11 place-items-center rounded-full text-forest-600 hover:bg-[#eee7d8]"><MoreVertical className="h-4 w-4" /></button>
      {place ? (
        <div
          ref={list}
          style={{position: "fixed", ...place}}
          onClick={() => setPlace(null)}
          className="z-50 w-48 rounded-xl border border-[#d4c5ab] bg-[#fffdf9] py-1.5 shadow-card [&>*]:flex [&>*]:w-full [&>*]:items-center [&>*]:gap-3 [&>*]:px-4 [&>*]:py-2.5 [&>*]:text-left [&>*]:text-sm [&>*]:font-medium [&>*]:text-forest-900 hover:[&>*]:bg-[#eee7d8] [&_svg]:h-4 [&_svg]:w-4"
        >
          {children}
        </div>
      ) : null}
    </span>
  );
}

// Asks for a name, or for the folder to move something to.
function Ask({asking, folder, all, saver: {save, error, setError, busy}, onClose}: {asking: Asking; folder: string | null; all: Folder[]; saver: ReturnType<typeof useSave>; onClose: () => void}) {
  const box = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(asking.do === "rename" ? asking.item.name : "");
  useEffect(() => {
    setError(null);
    box.current?.showModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await save<string | true>(() => (asking.do === "rename" ? renameItem({kind: asking.item.kind, id: asking.item.id}, name) : createFolder(name, folder)));
    if (ok) onClose();
  }
  async function move(target: string | null) {
    if (asking.do !== "move") return;
    if (await save(() => moveItem({kind: asking.item.kind, id: asking.item.id}, target))) onClose();
  }
  // Every folder under the one it is in, leaving out the folder being moved and what is inside it.
  const tree = (parent: string | null, depth: number): {id: string; name: string; depth: number}[] =>
    all.filter((row) => row.parentId === parent && !(asking.do === "move" && asking.item.id === row.id)).flatMap((row) => [{id: row.id, name: row.name, depth}, ...tree(row.id, depth + 1)]);
  return (
    <dialog ref={box} onClose={onClose} aria-label={asking.do === "new" ? "New folder" : asking.do === "rename" ? "Rename" : "Move"} className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-[#d4c5ab] bg-[#fffaf1] p-6 text-forest-900 backdrop:bg-black/40">
      <h2 className="break-words font-display text-xl">{asking.do === "new" ? "New folder" : asking.do === "rename" ? "Rename" : `Move ${asking.item.name} to`}</h2>
      {asking.do === "move" ? (
        <ul className="mt-4 max-h-72 overflow-y-auto rounded-lg border border-[#d4c5ab] bg-[#fffdf9]">
          {[{id: null as string | null, name: "Documents", depth: 0}, ...tree(null, 1)].map((row) => (
            <li key={row.id ?? "top"} className="border-t border-[#e7ddc6] first:border-t-0">
              <button type="button" disabled={busy} onClick={() => void move(row.id)} style={{paddingLeft: `${0.9 + row.depth * 1.1}rem`}} className="flex w-full items-center gap-3 py-3 pr-3 text-left text-sm font-medium hover:bg-[#eee7d8] disabled:opacity-50">
                <FolderIcon className="h-5 w-5 shrink-0 fill-[#d9b45c] text-[#b98f35]" /><span className="min-w-0 truncate">{row.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={submit} className="mt-4 space-y-4">
        {asking.do === "move" ? null : <input autoFocus aria-label="Name" value={name} maxLength={100} onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} className={fieldClass} />}
        <Problem>{error}</Problem>
        <div className="grid auto-cols-fr grid-flow-col gap-2">
          <button type="button" onClick={onClose} className={quietButton}>Cancel</button>
          {asking.do === "move" ? null : <button type="submit" disabled={busy || !name.trim()} className={mainButton}>{busy ? "Saving..." : asking.do === "new" ? "Create" : "Rename"}</button>}
        </div>
      </form>
    </dialog>
  );
}
