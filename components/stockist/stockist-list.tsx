"use client";

import {useEffect, useRef, useState, type KeyboardEvent, type PointerEvent} from "react";
import {GripVertical} from "lucide-react";
import {saveOrder, setTerms, type Result} from "@/lib/stockist/actions";
import type {StockistRow} from "@/lib/stockist/read";
import {dealTypeLabels, dealTypes, formatDay, type DealType} from "@/lib/stockist/shared";
import {Pill, RowLink} from "./ui";
import {usePending} from "./use-pending";

// The list of stockists: drag a row to change the order here and on the Outlets page, and set the
// arrangement and the Natlovers share right in the row. Every change saves by itself.

type State = {kind: "idle" | "saving" | "saved"} | {kind: "error"; message: string};

// Saves the newest value, one save at a time, so a slow early save can never overwrite a later one.
function useAutoSave<T>(work: (value: T) => Promise<Result<true>>, onError?: () => void) {
  const [state, setState] = useState<State>({kind: "idle"});
  const [, start] = usePending();
  const waiting = useRef<{value: T} | null>(null);
  const running = useRef(false);
  function save(value: T) {
    waiting.current = {value};
    setState({kind: "saving"});
    if (running.current) return;
    running.current = true;
    start(async () => {
      let message: string | undefined;
      while (waiting.current) {
        const {value: next} = waiting.current;
        waiting.current = null;
        message = (await work(next).catch(() => ({error: "Not saved: could not reach the server. Please try again."}))).error;
      }
      running.current = false;
      if (message) onError?.();
      setState(message ? {kind: "error", message} : {kind: "saved"});
    });
  }
  return {state, setState, save};
}

const Saved = ({state}: {state: State}) => (
  <span role={state.kind === "error" ? "alert" : "status"} className={`block min-h-4 text-xs ${state.kind === "error" ? "font-medium text-[#a4402b]" : "text-[#3f7a4a]"}`}>
    {state.kind === "error" ? state.message : state.kind === "saving" ? "Saving..." : state.kind === "saved" ? "Saved" : ""}
  </span>
);

const control = "h-11 w-full min-w-0 rounded-lg border border-[#d4c5ab] bg-[#fffdf9] text-sm font-medium text-forest-900 outline-none focus:border-forest-400";
const small = "text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-500";

function DealSelect({row}: {row: StockistRow}) {
  const [deal, setDeal] = useState(row.dealType);
  const {state, save} = useAutoSave((dealType: string) => setTerms(row.id, {dealType}), () => setDeal(row.dealType));
  return (
    <div>
      <select
        aria-label={`Arrangement with ${row.name}`}
        value={deal}
        onChange={(event) => {
          setDeal(event.target.value);
          save(event.target.value);
        }}
        className={`${control} px-3`}
      >
        {dealTypes.map((type: DealType) => <option key={type} value={type}>{dealTypeLabels[type]}</option>)}
      </select>
      <Saved state={state} />
    </div>
  );
}

const shown = (share: number | null) => (share === null ? "" : String(share));
function ShareInput({row}: {row: StockistRow}) {
  const [text, setText] = useState(shown(row.sharePct));
  const sent = useRef(shown(row.sharePct));
  const timer = useRef<number | undefined>(undefined);
  const {state, setState, save} = useAutoSave((sharePct: number | null) => setTerms(row.id, {sharePct}), () => (sent.current = "?"));
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function commit(value: string) {
    window.clearTimeout(timer.current);
    const typed = value.replace(/\.$/, "");
    if (typed === sent.current) return;
    const share = typed === "" ? null : Number(typed);
    if (share !== null && !(share >= 0 && share <= 100)) return setState({kind: "error", message: "Not saved: use 0 to 100."});
    sent.current = typed;
    save(share);
  }
  return (
    <div>
      <span className="relative block">
        <input
          inputMode="decimal"
          aria-label={`Natlovers share at ${row.name}`}
          placeholder="Not set"
          value={text}
          onChange={(event) => {
            const typed = event.target.value.replace(",", ".").replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 6);
            setText(typed);
            window.clearTimeout(timer.current);
            // Also saves on its own when the typing stops, so nothing depends on leaving the box.
            timer.current = window.setTimeout(() => commit(typed), 900);
          }}
          onBlur={() => commit(text)}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit(text);
          }}
          className={`${control} pl-3 pr-8 tabular-nums`}
        />
        <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-forest-500">%</span>
      </span>
      <Saved state={state} />
    </div>
  );
}

const columns = "lg:grid-cols-[2.75rem_minmax(0,1fr)_11.5rem_7.5rem_9.5rem_3.5rem]";

export function StockistList({rows, sortable}: {rows: StockistRow[]; sortable: boolean}) {
  const [order, setOrder] = useState(() => rows.map((row) => row.id));
  const [held, setHeld] = useState<string | null>(null);
  const latest = useRef(order);
  const list = useRef<HTMLUListElement>(null);
  const pointer = useRef(0);
  const frame = useRef(0);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const {state, save} = useAutoSave(saveOrder, () => arrange(rows.map((row) => row.id)));

  function arrange(ids: string[]) {
    latest.current = ids;
    setOrder(ids);
  }
  // A list that came back from the server with other rows, or in another order, replaces this one.
  const fromServer = rows.map((row) => row.id).join();
  useEffect(() => {
    if (!frame.current) arrange(fromServer ? fromServer.split(",") : []);
  }, [fromServer]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function move(id: string, by: 1 | -1) {
    const ids = [...latest.current];
    const at = ids.indexOf(id);
    if (at + by < 0 || at + by >= ids.length) return false;
    [ids[at], ids[at + by]] = [ids[at + by], ids[at]];
    arrange(ids);
    return true;
  }

  // While a row is held: it changes places with a neighbour once the finger is past the neighbour's middle,
  // and the page scrolls when the finger is near its top or bottom.
  function follow(id: string) {
    const rowOf = (other: string | undefined) => (other ? list.current?.querySelector(`[data-row="${CSS.escape(other)}"]`)?.getBoundingClientRect() : undefined);
    const y = pointer.current;
    const at = latest.current.indexOf(id);
    const above = rowOf(latest.current[at - 1]);
    const below = rowOf(latest.current[at + 1]);
    if (above && y < above.top + above.height / 2) move(id, -1);
    else if (below && y > below.top + below.height / 2) move(id, 1);
    if (y < 90) window.scrollBy(0, -9);
    else if (y > window.innerHeight - 90) window.scrollBy(0, 9);
    frame.current = requestAnimationFrame(() => follow(id));
  }
  function grab(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0 || frame.current) return;
    const before = latest.current.join();
    // On the window, because the row and its handle move about in the page while they are held.
    const track = (moved: globalThis.PointerEvent) => {
      if (moved.pointerId === event.pointerId) pointer.current = moved.clientY;
    };
    const drop = (ended: globalThis.PointerEvent) => {
      if (ended.pointerId !== event.pointerId) return;
      window.removeEventListener("pointermove", track);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      setHeld(null);
      if (ended.type === "pointercancel") arrange(before.split(","));
      else if (latest.current.join() !== before) save(latest.current);
    };
    pointer.current = event.clientY;
    window.addEventListener("pointermove", track);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
    setHeld(id);
    frame.current = requestAnimationFrame(() => follow(id));
  }
  function step(event: KeyboardEvent, id: string) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    if (move(id, event.key === "ArrowUp" ? -1 : 1)) save(latest.current);
  }

  if (!rows.length) return <p className="py-3 text-sm text-forest-600">No stockists match.</p>;
  return (
    <div>
      {sortable ? (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 pb-3">
          <p className="text-sm text-forest-600">Hold the dots and drag to change the order. The Outlets page follows the same order.</p>
          <Saved state={state} />
        </div>
      ) : null}
      <div aria-hidden className={`hidden gap-4 pb-2 lg:grid ${columns} ${small}`}>
        <span /><span>Stockist</span><span>Arrangement</span><span>Natlovers share</span><span>Last delivery date</span><span className="text-right">Pieces</span>
      </div>
      <ul ref={list} className={held ? "select-none" : ""}>
        {order.map((id) => {
          const row = byId.get(id);
          if (!row) return null;
          return (
            <li key={id} data-row={id} className={`grid grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-3 gap-y-3 border-t border-[#e7ddc6] py-3.5 text-sm text-forest-900 lg:gap-x-4 ${columns} ${held === id ? "rounded-lg bg-[#eee7d8]" : ""}`}>
              {sortable ? (
                <button
                  type="button"
                  aria-label={`Move ${row.name}. Drag it, or press the up and down arrow keys.`}
                  onPointerDown={(event) => grab(event, id)}
                  onKeyDown={(event) => step(event, id)}
                  onContextMenu={(event) => event.preventDefault()}
                  className={`grid h-11 w-11 touch-none place-items-center rounded-lg text-forest-500 hover:bg-[#eee7d8] ${held === id ? "cursor-grabbing" : "cursor-grab"}`}
                >
                  <GripVertical className="h-5 w-5" />
                </button>
              ) : <span />}
              <div className="col-span-2 min-w-0 lg:col-span-1">
                <span className="flex flex-wrap items-center gap-x-2">
                  <RowLink href={`/stockist/locations/${id}`}>{row.name}</RowLink>
                  {row.isActive ? (row.onMap ? null : <Pill tone="grey">Not on the map</Pill>) : <Pill tone="grey">Archived</Pill>}
                </span>
                {row.address ? <span className="block text-xs text-forest-500">{row.address}</span> : null}
              </div>
              <div className="col-span-3 grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-x-3 lg:contents">
                <div className="min-w-0"><span className={`${small} mb-1 block lg:hidden`}>Arrangement</span><DealSelect row={row} /></div>
                <div className="min-w-0"><span className={`${small} mb-1 block lg:hidden`}>Natlovers share</span><ShareInput row={row} /></div>
                <div className="lg:pt-3"><span className="text-forest-500 lg:hidden">Last delivery date </span>{row.lastDelivery ? formatDay(row.lastDelivery) : <span className="text-forest-500">None yet</span>}</div>
                <div className="text-right lg:pt-3"><span className="text-forest-500 lg:hidden">Pieces there </span>{row.pieces}</div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
