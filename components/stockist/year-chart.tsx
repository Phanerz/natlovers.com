"use client";

import {useEffect, useRef, useState, type ReactNode} from "react";
import {useMoney} from "@/components/money";
import {addAmounts, type Amount} from "@/lib/format";

// "now" is null for months that are still to come.
export type Bar = {label: string; now: Amount | null; before?: Amount};
export type ChartKind = "bars" | "line" | "total";

// Each month (or year) added to all before it.
function runningTotals(bars: Bar[]): Bar[] {
  let now: Amount = {idr: 0, usd: 0};
  let before: Amount = {idr: 0, usd: 0};
  return bars.map((bar, index) => {
    if (bar.now) now = addAmounts(now, bar.now);
    if (bar.before) before = addAmounts(before, bar.before);
    return {label: index ? `${bars[0].label} to ${bar.label}` : bar.label, now: bar.now && now, before: bar.before && before};
  });
}

// The points of a line on a square of 100 by 100, which the drawing is stretched over.
const path = (heights: (number | null)[]) =>
  heights.flatMap((height, index) => (height === null ? [] : [`${index ? "L" : "M"}${((index + 0.5) / heights.length) * 100} ${100 - height}`])).join(" ");

function ceiling(value: number): number {
  if (value <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  return [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].map((step) => step * unit).find((step) => step >= value)!;
}

// A finger, a mouse drag or a trackpad moved sideways goes one year on. "onStep" gets 1 for later.
function useSwipe(onStep?: (by: number) => void) {
  const box = useRef<HTMLDivElement>(null);
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  });
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    let from: {x: number; y: number} | null = null;
    let last = 0;
    let moved = 0;
    let done = false;
    const down = (event: PointerEvent) => {
      from = {x: event.clientX, y: event.clientY};
    };
    const up = (event: PointerEvent) => {
      if (!from) return;
      const [x, y] = [event.clientX - from.x, event.clientY - from.y];
      from = null;
      if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.5) step.current?.(x < 0 ? 1 : -1);
    };
    const cancel = () => {
      from = null;
    };
    const wheel = (event: WheelEvent) => {
      if (!step.current || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      // Kept from going back a page. One swipe is one year, however long the trackpad glides on.
      event.preventDefault();
      if (event.timeStamp - last > 180) {
        moved = 0;
        done = false;
      }
      last = event.timeStamp;
      moved += event.deltaX;
      if (done || Math.abs(moved) < 40) return;
      done = true;
      step.current(moved > 0 ? 1 : -1);
    };
    node.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    node.addEventListener("pointercancel", cancel);
    node.addEventListener("wheel", wheel, {passive: false});
    return () => {
      node.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      node.removeEventListener("pointercancel", cancel);
      node.removeEventListener("wheel", wheel);
    };
  }, []);
  return box;
}

const grow = "transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

// Each month in front of the same month a year before, or one bar for each year. The table under it
// holds the exact figures.
export function YearChart({bars: given, kind, pieces, now, before, controls, onStep, onOpen}: {bars: Bar[]; kind: ChartKind; pieces: boolean; now: string; before?: string; controls?: ReactNode; onStep?: (by: number) => void; onOpen?: (label: string) => void}) {
  const [at, setAt] = useState<number | null>(null);
  const money = useMoney();
  const pick = (amount: Amount | null) => (amount ? money.pick(amount) : 0);
  const format = (amount: Amount | null) => (amount ? (pieces ? amount.idr.toLocaleString("en-GB") : money.format(amount)) : "–");
  const bars = kind === "total" ? runningTotals(given) : given;
  const box = useSwipe(onStep);
  const top = ceiling(Math.max(...bars.flatMap((bar) => [pick(bar.now), bar.before ? pick(bar.before) : 0])));
  const [unit, unitName] = pieces ? [1, "Pieces"] : money.currency === "USD" ? [1, "US dollars"] : top >= 1e9 ? [1e9, "Billion rupiah"] : top >= 1e6 ? [1e6, "Million rupiah"] : top >= 1e3 ? [1e3, "Thousand rupiah"] : [1, "Rupiah"];
  const share = (value: number) => (Math.max(0, value) / top) * 100;
  const height = (value: number) => `${share(value)}%`;
  const lines = kind === "bars" ? [] : [
    ...(before ? [{name: "before", color: "var(--year-before-line)", heights: bars.map((bar) => share(pick(bar.before ?? null)))}] : []),
    {name: "now", color: "var(--year-now)", heights: bars.map((bar) => (bar.now ? share(pick(bar.now)) : null))}
  ];
  const swatch = kind === "bars" ? "h-2.5 w-2.5 rounded-[2px]" : "h-0.5 w-4 rounded-full";
  const say = (bar: Bar) => (bar.before ? `${bar.label}: ${format(bar.now)} in ${now}, ${format(bar.before)} in ${before}` : `${bar.label}: ${format(bar.now)}`);
  const shown = at === null ? undefined : bars[at];
  const change = shown?.now && shown.before && pick(shown.before) ? ((pick(shown.now) - pick(shown.before)) / pick(shown.before)) * 100 : null;
  return (
    <figure className="flex h-full flex-col gap-5">
      <figcaption className="flex min-h-10 flex-wrap items-center justify-between gap-x-5 gap-y-3 text-sm text-forest-700">
        <span className="flex items-center gap-5">
          <span className="flex items-center gap-2"><span className={`${swatch} bg-[var(--year-now)]`} /> {now}</span>
          {before ? <span className="flex items-center gap-2"><span className={`${swatch} ${kind === "bars" ? "bg-[var(--year-before)]" : "bg-[var(--year-before-line)]"}`} /> {before}</span> : null}
        </span>
        {controls}
      </figcaption>
      <div>
        <p className="mb-3 text-[11px] text-forest-500">{unitName}</p>
        <div className="flex gap-3">
          <div aria-hidden className="relative h-60 w-9 shrink-0 text-right text-[11px] tabular-nums leading-none text-forest-500">
            {[4, 3, 2, 1, 0].map((line) => <span key={line} className="absolute right-0 translate-y-1/2" style={{bottom: `${line * 25}%`}}>{((top / unit) * (line / 4)).toLocaleString("en-GB", {maximumFractionDigits: 2})}</span>)}
          </div>
          <div ref={box} className={`relative min-w-0 flex-1 select-none ${onStep ? "touch-pan-y cursor-grab active:cursor-grabbing" : ""}`} onMouseLeave={() => setAt(null)}>
            <div aria-hidden className="absolute inset-x-0 top-0 h-60">
              {[4, 3, 2, 1, 0].map((line) => <span key={line} className={`absolute inset-x-0 border-t ${line ? "border-[#e7ddc6] opacity-70" : "border-[#d4c5ab]"}`} style={{bottom: `${line * 25}%`}} />)}
            </div>
            {lines.length ? (
              <div aria-hidden className="absolute inset-x-0 top-0 h-60">
                {at === null ? null : <span className="absolute inset-y-0 border-l border-[#d4c5ab]" style={{left: `${((at + 0.5) / bars.length) * 100}%`}} />}
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
                  {lines.map((line) => <path key={line.name} d={path(line.heights)} fill="none" stroke={line.color} strokeWidth={line.name === "now" ? 2.25 : 1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="transition-[d] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none" />)}
                </svg>
                {lines.flatMap((line) => line.heights.map((point, index) => (point === null || (line.name === "before" && at !== index) ? null : <span key={`${line.name}${index}`} className={`absolute -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-[var(--chart-surface)] transition-[bottom] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${at === index ? "h-2.5 w-2.5" : "h-1.5 w-1.5"}`} style={{left: `${((index + 0.5) / bars.length) * 100}%`, bottom: `${point}%`, background: line.color}} />)))}
              </div>
            ) : null}
            <div className="relative grid" style={{gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`}}>
              {bars.map((bar, index) => (
                <button
                  key={given[index].label}
                  type="button"
                  aria-label={say(bar)}
                  onMouseEnter={() => setAt(index)}
                  onFocus={() => setAt(index)}
                  onClick={() => (onOpen ? onOpen(given[index].label) : setAt(index))}
                  onBlur={() => setAt(null)}
                  className={`min-w-0 transition-opacity duration-200 ${onOpen ? "cursor-pointer" : "cursor-[inherit]"} ${kind === "bars" && at !== null && at !== index ? "opacity-45" : ""}`}
                >
                  <span className="relative block h-60">
                    {kind === "bars" && bar.before ? <span className={`absolute bottom-0 left-1/2 w-[68%] max-w-9 -translate-x-1/2 rounded-t-[3px] bg-[var(--year-before)] ${grow}`} style={{height: height(pick(bar.before))}} /> : null}
                    {kind === "bars" ? <span className={`absolute bottom-0 left-1/2 -translate-x-1/2 rounded-t-[2px] bg-[var(--year-now)] ${bar.before ? "w-[32%] max-w-4" : "w-[45%] max-w-12"} ${grow}`} style={{height: height(pick(bar.now))}} /> : null}
                  </span>
                  <span className={`block pt-2.5 text-[11px] ${at === index ? "font-semibold text-forest-900" : "text-forest-600"}`}>{bars.length > 8 ? <><span className="sm:hidden">{given[index].label[0]}</span><span className="hidden sm:inline">{given[index].label}</span></> : given[index].label}</span>
                </button>
              ))}
            </div>
            {shown && at !== null ? (
              <div
                aria-hidden
                className="pointer-events-none absolute z-10 w-48 -translate-x-1/2 rounded-lg border border-[#d4c5ab] bg-[#fffdf9] px-3.5 py-3 text-xs text-forest-700 shadow-[0_12px_28px_-12px_rgba(20,28,16,0.45)]"
                style={{left: `clamp(5rem, ${((at + 0.5) / bars.length) * 100}%, calc(100% - 6rem))`, bottom: `calc(${(Math.max(pick(shown.now), shown.before ? pick(shown.before) : 0) / top) * 15}rem + 2.6rem)`}}
              >
                <p className="mb-1.5 font-semibold text-forest-900">{shown.label}</p>
                <p className="flex justify-between gap-3"><span>{shown.before ? now : "Total"}</span><span className="font-semibold tabular-nums text-forest-900">{format(shown.now)}</span></p>
                {shown.before ? <p className="mt-0.5 flex justify-between gap-3"><span>{before}</span><span className="tabular-nums">{format(shown.before)}</span></p> : null}
                {change === null ? null : <p className="mt-1.5 flex justify-between gap-3 border-t border-[#e7ddc6] pt-1.5"><span>Change</span><span className="font-semibold tabular-nums text-forest-900">{change >= 0 ? "+" : ""}{change.toFixed(1)}%</span></p>}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </figure>
  );
}
