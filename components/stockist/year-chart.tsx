"use client";

import {useState} from "react";
import {MONTHS, rupiah} from "@/lib/stockist/shared";

// Millions of rupiah, short enough for an axis.
const short = (value: number) => (value >= 1e9 ? `${+(value / 1e9).toFixed(1)} bn` : value >= 1e6 ? `${+(value / 1e6).toFixed(1)} m` : value >= 1e3 ? `${Math.round(value / 1e3)} k` : String(value));
function ceiling(value: number): number {
  if (!value) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((step) => step * unit).find((step) => step >= value)!;
}

// Each month beside the same month a year before. The table under it holds the exact figures.
export function YearChart({year, months}: {year: number; months: {now: number; before: number}[]}) {
  const [at, setAt] = useState<number | null>(null);
  const top = ceiling(Math.max(...months.flatMap((month) => [month.now, month.before])));
  const shown = at === null ? null : months[at];
  return (
    <figure className="space-y-3">
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-forest-700">
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-[3px] bg-[var(--year-now)]" /> {year}</span>
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-[3px] bg-[var(--year-before)]" /> {year - 1}</span>
        <span aria-live="polite" className="min-h-5 basis-full text-forest-900 sm:ml-auto sm:basis-auto">
          {shown && at !== null ? `${MONTHS[at]}: ${rupiah(shown.now)} in ${year}, ${rupiah(shown.before)} in ${year - 1}` : ""}
        </span>
      </figcaption>
      <div className="flex gap-2">
        <div aria-hidden className="flex h-52 w-12 shrink-0 flex-col justify-between text-right text-[11px] leading-none text-forest-500">
          <span>{short(top)}</span><span>{short(top / 2)}</span><span>0</span>
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden className="absolute inset-x-0 top-0 flex h-52 flex-col justify-between">
            {[0, 1, 2].map((line) => <span key={line} className="block border-t border-[#e7ddc6]" />)}
          </div>
          <div className="relative grid grid-cols-12" onMouseLeave={() => setAt(null)}>
            {months.map((month, index) => (
              <button
                key={MONTHS[index]}
                type="button"
                aria-label={`${MONTHS[index]}: ${rupiah(month.now)} in ${year}, ${rupiah(month.before)} in ${year - 1}`}
                onMouseEnter={() => setAt(index)}
                onFocus={() => setAt(index)}
                onClick={() => setAt(index)}
                onBlur={() => setAt(null)}
                className={`flex flex-col items-center rounded-md ${at === index ? "bg-[#eee7d8]" : ""}`}
              >
                <span className="flex h-52 w-full items-end justify-center gap-[2px] px-[2px]">
                  {([["before", month.before], ["now", month.now]] as const).map(([side, value]) => (
                    <span key={side} className="w-full max-w-4 rounded-t-[4px]" style={{height: `${(value / top) * 100}%`, minHeight: value ? 2 : 0, background: `var(--year-${side})`}} />
                  ))}
                </span>
                <span className="py-1.5 text-[11px] text-forest-600"><span className="sm:hidden">{MONTHS[index][0]}</span><span className="hidden sm:inline">{MONTHS[index]}</span></span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
