"use client";

import {usePathname, useRouter, useSearchParams} from "next/navigation";
import {useEffect, useRef, useState} from "react";
import {ChevronLeft, ChevronRight, Search} from "lucide-react";
import {PAGE_SIZE_COOKIE, PAGE_SIZES, formatMonth} from "@/lib/stockist/shared";
import {Dropdown, GlassTabs, type Item} from "./glass";
import {to} from "./ui";
import {usePending} from "./use-pending";

export type Filter =
  | {kind: "search"; label: string}
  | {kind: "tabs"; name: string; label: string; options: {value: string; label: string}[]}
  | {kind: "select"; name: string; label: string; options: Item[]};

// The address as it will be once the change on its way arrives, so two quick changes both count.
let coming = "";

// Every filter lives in the page's address, so a filtered list can be bookmarked, shared or gone back
// to. While the new list is on its way, data-loading dims the old one (globals.css).
function useAddress() {
  const router = useRouter();
  const pathname = usePathname() ?? "/stockist";
  const now = useSearchParams().toString();
  const [pending, start] = usePending();
  useEffect(() => {
    coming = now;
  }, [now, pathname]);
  function apply(changes: Record<string, string>) {
    const query = new URLSearchParams(coming);
    for (const [name, value] of Object.entries(changes)) {
      if (value) query.set(name, value);
      else query.delete(name);
    }
    query.delete("page");
    coming = query.toString();
    start(() => router.replace(to(query.size ? `${pathname}?${query}` : pathname), {scroll: false}));
  }
  return {apply, pending};
}

// A value that follows the page, but shows a new choice before the page has caught up.
function useAhead<T>(actual: T): [T, (value: T) => void] {
  const [seen, setSeen] = useState(actual);
  const [value, setValue] = useState(actual);
  if (seen !== actual) {
    setSeen(actual);
    setValue(actual);
  }
  return [value, setValue];
}

function Choice({filter, apply}: {filter: Exclude<Filter, {kind: "search"}>; apply: (changes: Record<string, string>) => void}) {
  const [value, setValue] = useAhead(useSearchParams().get(filter.name) ?? "");
  const change = (next: string) => {
    setValue(next);
    apply({[filter.name]: next});
  };
  return filter.kind === "tabs" ? <GlassTabs label={filter.label} options={filter.options} value={value} onChange={change} /> : <Dropdown label={filter.label} options={filter.options} value={value} onChange={change} />;
}

// The bar on top of a list: its views on the left, search and further filters on the right.
export function Filters({filters}: {filters: Filter[]}) {
  const params = useSearchParams();
  const {apply, pending} = useAddress();
  const [text, setText] = useState(params.get("q") ?? "");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const search = filters.find((filter) => filter.kind === "search");
  const tabs = filters.find((filter) => filter.kind === "tabs");
  const selects = filters.filter((filter) => filter.kind === "select");
  return (
    <div data-loading={pending || undefined} aria-busy={pending} className="flex flex-col gap-3 print:hidden xl:flex-row xl:items-center xl:justify-between">
      {tabs ? <div className={tabs.options.length > 3 ? "xl:w-[34rem]" : tabs.options.length > 2 ? "xl:w-[24rem]" : "xl:w-[17rem]"}><Choice filter={tabs} apply={apply} /></div> : null}
      <div className={`grid min-w-0 flex-1 gap-3 ${search && selects.length ? "sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:max-w-[38rem]" : "xl:max-w-[24rem]"}`}>
        {search ? (
          <label className="relative block min-w-0">
            <span className="sr-only">{search.label}</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-500" />
            <input
              type="search"
              value={text}
              placeholder={search.label}
              onChange={(event) => {
                const typed = event.target.value;
                setText(typed);
                window.clearTimeout(timer.current);
                timer.current = window.setTimeout(() => apply({q: typed.trim()}), 250);
              }}
              className="glass-field h-11 w-full min-w-0 rounded-full pl-10 pr-4 text-sm font-medium text-forest-800 outline-none placeholder:font-normal placeholder:text-inherit placeholder:opacity-60"
            />
          </label>
        ) : null}
        {selects.map((filter) => <Choice key={filter.name} filter={filter} apply={apply} />)}
      </div>
    </div>
  );
}

// How many rows to show, at the foot of every list. Kept for a year in a cookie, for all lists alike.
export function PageSize({size}: {size: number}) {
  const {apply, pending} = useAddress();
  const [value, setValue] = useAhead(String(size));
  return (
    <div data-loading={pending || undefined} className="w-40">
      <Dropdown
        label="Rows per page"
        value={value}
        options={PAGE_SIZES.map((option) => ({value: String(option), label: `${option} per page`}))}
        onChange={(next) => {
          setValue(next);
          document.cookie = `${PAGE_SIZE_COOKIE}=${next}; path=/stockist; max-age=31536000; samesite=lax`;
          apply({size: next});
        }}
      />
    </div>
  );
}

type Kind = "month" | "year" | "all" | "custom";
const START = "2000-01-01";
const monthRange = (month: string) => ({from: `${month}-01`, to: `${month}-${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()}`});
const yearRange = (year: string) => ({from: `${year}-01-01`, to: `${year}-12-31`});
function kindOf({from, to: until}: {from: string; to: string}, today: string): Kind {
  const ends = (range: {from: string; to: string}) => from === range.from && (until === range.to || (until === today && today <= range.to));
  if (from === START) return "all";
  return ends(monthRange(from.slice(0, 7))) ? "month" : ends(yearRange(from.slice(0, 4))) ? "year" : "custom";
}

// First the length of the period, then which one. The arrows go one month or one year on, so a month
// is only ever followed by a month and a year by a year.
export function PeriodFilter({from, to: until, first, today}: {from: string; to: string; first: string; today: string}) {
  const {apply, pending} = useAddress();
  const [address, setAddress] = useAhead(`${from} ${until}`);
  const [custom, setCustom] = useState(false);
  const range = {from: address.slice(0, 10), to: address.slice(11)};
  const kind = custom ? "custom" : kindOf(range, today);
  const go = (next: {from: string; to: string}) => {
    setAddress(`${next.from} ${next.to}`);
    apply(next);
  };
  const oldest = first < range.from || range.from === START ? first : range.from;
  const months: string[] = [];
  for (let month = today.slice(0, 7); month >= oldest.slice(0, 7); ) {
    months.push(month);
    const [year, number] = month.split("-").map(Number);
    month = number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, "0")}`;
  }
  const years = [...new Set(months.map((month) => month.slice(0, 4)))];
  const choices = kind === "year" ? years : months;
  const chosen = range.from.slice(0, kind === "year" ? 4 : 7);
  const at = choices.indexOf(chosen);
  const pick = (value: string) => go(value.length === 4 ? yearRange(value) : monthRange(value));
  function change(next: Kind) {
    setCustom(next === "custom");
    // Stays in the year on screen where it can, and otherwise opens the current one.
    const year = kind === "all" ? today.slice(0, 4) : range.to.slice(0, 4) > today.slice(0, 4) ? today.slice(0, 4) : range.to.slice(0, 4);
    if (next === "month") pick(year === today.slice(0, 4) ? today.slice(0, 7) : `${year}-12`);
    else if (next === "year") pick(year);
    else if (next === "all") go({from: START, to: today});
    else if (range.from === START) go({from: first, to: today});
  }
  const arrow = "glass-icon-btn grid h-11 w-11 place-items-center rounded-full text-forest-700 disabled:pointer-events-none disabled:opacity-35";
  const still = "glass-field flex h-11 items-center justify-center rounded-full px-4 text-sm font-semibold text-forest-800";
  return (
    <div data-loading={pending || undefined} aria-busy={pending} className="grid gap-3 print:hidden lg:grid-cols-2 xl:grid-cols-[26rem_24rem] xl:justify-between">
      <GlassTabs<Kind> label="Period" value={kind} onChange={change} options={[{value: "month", label: "Month"}, {value: "year", label: "Year"}, {value: "all", label: "All time"}, {value: "custom", label: "Custom"}]} />
      {kind === "custom" ? (
        <div className="grid grid-cols-2 gap-3">
          {([["from", "From"], ["to", "To"]] as const).map(([name, label]) => (
            <label key={name} className="glass-field flex h-11 min-w-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium text-forest-800">
              <span className="shrink-0 text-forest-500">{label}</span>
              <input
                key={range[name]}
                type="date"
                defaultValue={range[name]}
                // Typing a year passes through years like 0002, which are not a choice yet.
                onChange={(event) => {
                  if (event.target.value > START) go({...range, [name]: event.target.value});
                }}
                className="h-full w-full min-w-0 flex-1 bg-transparent text-right text-forest-800 outline-none max-sm:[&::-webkit-calendar-picker-indicator]:hidden"
              />
            </label>
          ))}
        </div>
      ) : kind === "all" ? (
        <p className={still}>{years.length > 1 ? `${years[years.length - 1]} to ${years[0]}` : years[0]}</p>
      ) : (
        <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] gap-2">
          <button type="button" disabled={at === choices.length - 1} aria-label={`Previous ${kind}`} onClick={() => pick(choices[at + 1])} className={arrow}><ChevronLeft className="h-4 w-4" /></button>
          <Dropdown label={kind === "year" ? "Year" : "Month"} align="center" value={chosen} onChange={pick} options={choices.map((value) => ({value, label: value.length === 4 ? value : formatMonth(value)}))} />
          <button type="button" disabled={at <= 0} aria-label={`Next ${kind}`} onClick={() => pick(choices[at - 1])} className={arrow}><ChevronRight className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  );
}
