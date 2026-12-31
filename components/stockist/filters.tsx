"use client";

import {usePathname, useRouter, useSearchParams} from "next/navigation";
import {useEffect, useRef, useState, type CSSProperties} from "react";
import {Search} from "lucide-react";
import {to} from "./ui";
import {usePending} from "./use-pending";

export type Filter =
  | {kind: "search"; label: string}
  | {kind: "select"; name: string; label: string; options: {value: string; label: string}[]; value?: string}
  | {kind: "date"; name: string; label: string; value?: string};

const box = "h-11 w-full min-w-0 rounded-full border border-[#d4c5ab] bg-[#fffdf9] text-sm font-medium text-forest-800 outline-none focus:border-forest-400";

// Every filter lives in the page's address, so a filtered list can be bookmarked, shared or gone back to.
// They sit in one block of equal columns: every row runs from edge to edge, on any screen.
export function Filters({filters, periods}: {filters: Filter[]; periods?: {label: string; from: string; to: string}[]}) {
  const router = useRouter();
  const pathname = usePathname() ?? "/stockist";
  const params = useSearchParams();
  const [pending, start] = usePending();
  const [text, setText] = useState(params.get("q") ?? "");
  const timer = useRef<number | undefined>(undefined);
  // The address as it will be once the change on its way arrives, so two quick changes both count.
  const next = useRef(params.toString());
  useEffect(() => {
    next.current = params.toString();
  }, [params]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function apply(changes: Record<string, string>) {
    const query = new URLSearchParams(next.current);
    for (const [name, value] of Object.entries(changes)) {
      if (value) query.set(name, value);
      else query.delete(name);
    }
    query.delete("page");
    next.current = query.toString();
    start(() => router.replace(to(query.size ? `${pathname}?${query}` : pathname), {scroll: false}));
  }

  const value = (filter: {name: string; value?: string}) => params.get(filter.name) ?? filter.value ?? "";
  const selects = filters.filter((filter) => filter.kind === "select");
  const dates = filters.filter((filter) => filter.kind === "date");
  const hasSearch = filters.some((filter) => filter.kind === "search");
  // With quick periods, the dates sit beside them. Otherwise they join the first row.
  const inFirstRow = selects.length + (periods ? 0 : dates.length);
  const columns = {"--columns": `${hasSearch ? "minmax(0,1.6fr) " : ""}${inFirstRow ? `repeat(${inFirstRow}, minmax(0,1fr))` : ""}`} as CSSProperties;
  const dateFields = dates.map((filter) => (
    <label key={filter.name} className={`${box} flex items-center gap-1.5 px-3.5 focus-within:border-forest-400`}>
      <span className="shrink-0 text-forest-500">{filter.label}</span>
      <input
        key={value(filter)}
        type="date"
        defaultValue={value(filter)}
        // Typing a year passes through years like 0002, which are not a choice yet.
        onChange={(event) => {
          if (!event.target.value || event.target.value >= "2000") apply({[filter.name]: event.target.value});
        }}
        className="h-full w-full min-w-0 flex-1 bg-transparent text-right text-forest-800 outline-none max-sm:[&::-webkit-calendar-picker-indicator]:hidden"
      />
    </label>
  ));

  return (
    <div className={`space-y-2.5 rounded-xl border border-[#d4c5ab] bg-[#fffaf1] p-3 transition-opacity print:hidden ${pending ? "opacity-60" : ""}`} aria-busy={pending}>
      <div style={columns} className="grid grid-cols-2 gap-2.5 xl:[grid-template-columns:var(--columns)]">
        {filters.map((filter) =>
          filter.kind === "search" ? (
            <label key="q" className="relative col-span-2 min-w-0 xl:col-span-1">
              <span className="sr-only">{filter.label}</span>
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-500" />
              <input
                type="search"
                value={text}
                placeholder={filter.label}
                onChange={(event) => {
                  const typed = event.target.value;
                  setText(typed);
                  window.clearTimeout(timer.current);
                  timer.current = window.setTimeout(() => apply({q: typed.trim()}), 300);
                }}
                className={`${box} pl-10 pr-4 placeholder:font-normal placeholder:text-inherit placeholder:opacity-60`}
              />
            </label>
          ) : null
        )}
        {selects.map((filter, index) => (
          <select
            key={filter.name}
            aria-label={filter.label}
            value={value(filter)}
            onChange={(event) => apply({[filter.name]: event.target.value})}
            className={`${box} truncate px-3.5 ${index === 0 && selects.length % 2 ? "col-span-2 xl:col-span-1" : ""}`}
          >
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ))}
        {periods ? null : dateFields}
      </div>
      {periods ? (
        <div className="grid gap-2.5 xl:grid-cols-2">
          <div role="group" aria-label="Period" className="grid h-11 auto-cols-fr grid-flow-col gap-0.5 rounded-full border border-[#d4c5ab] bg-[#fffdf9] p-1">
            {periods.map((period) => {
              const on = dates.length === 2 && value(dates[0]) === period.from && value(dates[1]) === period.to;
              return (
                <button
                  key={period.label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => apply({from: period.from, to: period.to})}
                  className={`min-w-0 whitespace-nowrap rounded-full text-[11px] font-semibold sm:text-xs ${on ? "flat-nav-active text-sand-50" : "text-forest-700 hover:bg-[#eee7d8]"}`}
                >
                  {period.label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2.5">{dateFields}</div>
        </div>
      ) : null}
    </div>
  );
}
