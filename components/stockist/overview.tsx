"use client";

import Link from "next/link";
import {useMemo, useState, type ReactNode} from "react";
import {ArrowUpRight, ChevronLeft, ChevronRight} from "lucide-react";
import {Change, Money, RateNote, useMoney} from "@/components/money";
import type {Amount} from "@/lib/format";
import {saleChannelLabels, type SaleChannel} from "@/lib/sale-shared";
import {addCells, addWaiting, allYears, noSales, oneYear, type OverviewRow, type Waiting, type YearCell} from "@/lib/stockist/overview";
import {MONTHS, formatDay} from "@/lib/stockist/shared";
import {Dropdown, GlassTabs} from "./glass";
import {DataTable, Panel, quietButton, to, type Column} from "./ui";
import {YearChart, type ChartKind} from "./year-chart";

type Pick = (cell: YearCell) => Amount;
type Year = number | "all";
type Measure = "earned" | "sales" | "pieces";
type Show = (cell: YearCell) => ReactNode;
type Ranked = {id: string; name: string; now: YearCell; before: YearCell | null};

const label = "text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-500";
const stepButton = "glass-btn-secondary inline-flex h-10 items-center gap-1 rounded-full text-sm font-semibold tabular-nums text-forest-800 disabled:pointer-events-none disabled:opacity-35";
const plural = (count: number, word: string) => `${count.toLocaleString("en-GB")} ${word}${count === 1 ? "" : "s"}`;

// Each outlet's part of the total, largest first.
function Ranking({rows, pick, say, year, pieces}: {rows: Ranked[]; pick: Pick; say: Show; year: Year; pieces: boolean}) {
  const money = useMoney();
  const number = money.pick;
  const all = rows.reduce((sum, row) => sum + money.pick(pick(row.now)), 0);
  const most = Math.max(1, ...rows.map((row) => money.pick(pick(row.now))));
  if (!rows.length) return <p className="py-3 text-sm text-forest-600">No sales in this period.</p>;
  return (
    <ol className="divide-y divide-[#e7ddc6]">
      {rows.map((row) => {
        const value = money.pick(pick(row.now));
        return (
          <li key={row.id} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span className="min-w-0 font-semibold text-forest-900">{row.name}</span>
              <span className="shrink-0 font-semibold tabular-nums text-forest-900">{say(row.now)}</span>
            </div>
            <div aria-hidden className="h-1 overflow-hidden rounded-full bg-[#eee4cd]">
              <span className="block h-full rounded-full bg-[var(--year-now)] transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{width: `${(value / most) * 100}%`}} />
            </div>
            <div className="flex justify-between gap-4 text-xs text-forest-600">
              <span>{all ? Math.round((value / all) * 100) : 0}% of total{pieces ? "" : `, ${plural(row.now.pieces, "piece")}`}</span>
              {row.before && year !== "all" ? <span className="shrink-0"><Change now={pick(row.now)} before={pick(row.before)} />{number(pick(row.before)) ? ` vs ${year - 1}` : ""}</span> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// Every month and outlet with its definitions in the heading, for a spreadsheet or a report.
function download(rows: OverviewRow[], outlet: string) {
  const months = new Map<string, {cells: (string | number)[]; cell: YearCell}>();
  for (const row of rows) {
    const cells = [row.year, row.month, saleChannelLabels[row.channel as SaleChannel] ?? row.channel, row.place ?? ""];
    const known = months.get(cells.join("|"));
    months.set(cells.join("|"), {cells, cell: known ? addCells(known.cell, row.cell) : row.cell});
  }
  const usd = (amount: Amount) => (amount.usd === null ? "" : amount.usd.toFixed(2));
  // A name that starts like a formula would be run by Excel.
  const safe = (value: string | number) => (typeof value === "number" ? String(value) : `"${(/^[=+\-@\t]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`);
  const lines = [...months.values()]
    .sort((a, b) => Number(a.cells[0]) - Number(b.cells[0]) || Number(a.cells[1]) - Number(b.cells[1]) || String(a.cells[3]).localeCompare(String(b.cells[3])))
    .map(({cells, cell}) => [...cells.map(safe), cell.pieces, Math.round(cell.sales.idr), Math.round(cell.earned.idr), usd(cell.sales), usd(cell.earned)].join(","));
  const head = ["Year", "Month", "Type of sale", "Outlet", "Pieces sold", "Retail sales before store commission (IDR)", "Natlovers revenue after store commission (IDR)", "Retail sales (USD at the rate of the day of sale)", "Natlovers revenue (USD at the rate of the day of sale)"];
  const url = URL.createObjectURL(new Blob(["\ufeff", [head.map(safe).join(","), ...lines].join("\r\n")], {type: "text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = `natlovers-sales-by-month${outlet ? `-${outlet.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SalesOverview({rows, waiting, today, stockists, rate, start}: {rows: OverviewRow[]; waiting: Record<string, Waiting>; today: string; stockists: {id: string; name: string}[]; rate: number | null; start: {year: string; stockist: string; show: string; chart: string}}) {
  const latest = Number(today.slice(0, 4));
  // Every year from the first sale on, whichever outlet is chosen, so the choices never jump.
  const years = useMemo(() => {
    const first = Math.min(latest, ...rows.map((row) => row.year));
    return Array.from({length: latest - first + 1}, (_, index) => first + index);
  }, [rows, latest]);
  const [year, setYear] = useState<Year>(start.year === "all" ? "all" : years.includes(Number(start.year)) ? Number(start.year) : latest);
  const [stockistId, setStockist] = useState(stockists.some((row) => row.id === start.stockist) ? start.stockist : "");
  const [measure, setMeasure] = useState<Measure>(start.show === "net" ? "sales" : start.show === "pieces" ? "pieces" : "earned");
  const [chart, setChart] = useState<ChartKind>(start.chart === "line" || start.chart === "total" ? start.chart : "bars");
  const {pick: number, format} = useMoney();

  // The figures are all here, so nothing is asked of the server. The address still follows, so a view can be shared or come back to.
  function show(next: {year?: Year; stockist?: string; measure?: Measure; chart?: ChartKind}) {
    const view = {year, stockist: stockistId, measure, chart, ...next};
    setYear(view.year);
    setStockist(view.stockist);
    setMeasure(view.measure);
    setChart(view.chart);
    const query = new URLSearchParams();
    if (view.year !== latest) query.set("year", String(view.year));
    if (view.stockist) query.set("stockist", view.stockist);
    if (view.measure !== "earned") query.set("show", view.measure === "sales" ? "net" : "pieces");
    if (view.chart !== "bars") query.set("chart", view.chart);
    window.history.replaceState(null, "", query.size ? `/stockist?${query}` : "/stockist");
  }

  const pieces = measure === "pieces";
  // Pieces travel as an amount that is the same in both currencies, and are written without one.
  const pick: Pick = (cell) => (pieces ? {idr: cell.pieces, usd: cell.pieces} : cell[measure]);
  const say: Show = (cell) => (pieces ? cell.pieces.toLocaleString("en-GB") : <Money {...pick(cell)} />);
  const figure = pieces ? "Pieces sold" : measure === "sales" ? "Retail sales" : "Natlovers revenue";
  const definition = pieces ? "Pieces in confirmed sales. Cancelled sales are excluded." : measure === "sales" ? "The price paid by shoppers, before store commission." : "The amount due to Natlovers, after store commission. Costs are not deducted.";
  const outlet = stockists.find((row) => row.id === stockistId);
  const one = useMemo(() => (year === "all" ? null : oneYear(rows, year, latest, stockistId)), [rows, year, latest, stockistId]);
  const every = useMemo(() => allYears(rows, latest, stockistId), [rows, latest, stockistId]);
  const open = addWaiting(stockistId ? [waiting[stockistId]].filter(Boolean) : Object.values(waiting));
  const total = one ? one.total.now : every.total;
  const bars = one
    ? one.months.map((month, index) => ({label: MONTHS[index], now: year === latest && index >= Number(today.slice(5, 7)) ? null : pick(month.now), before: pick(month.before)}))
    : every.years.map((row) => ({label: String(row.year), now: pick(row.cell)}));
  const best = bars.reduce((top, bar) => (bar.now && number(bar.now) > number(top.now ?? {idr: 0, usd: 0}) ? bar : top), bars[0]);
  const at = year === "all" ? -1 : years.indexOf(year);
  const step = (by: number) => {
    const next = at < 0 ? undefined : years[at + by];
    if (next) show({year: next});
  };
  const only = stockistId ? `&stockist=${stockistId}` : "";

  const ranked: Ranked[] = one ? one.places.map((row) => ({...row, id: row.name})) : every.places.map((row) => ({...row, id: row.name, now: row.total, before: null}));
  const kinds: Ranked[] = (one ? one.channels.map((row) => ({...row, id: row.channel, name: ""})) : every.channels.map((row) => ({id: row.channel, name: "", now: row.total, before: null})))
    .filter((row) => row.now.pieces || row.before?.pieces)
    .map((row) => ({...row, name: saleChannelLabels[row.id as SaleChannel]}));

  const average = pieces ? total.earned : pick(total);
  const long = pieces ? 0 : format(pick(total)).length;
  const facts: [string, ReactNode][] = [
    pieces ? ["Natlovers revenue", <Money key="revenue" {...total.earned} />] : ["Pieces sold", total.pieces.toLocaleString("en-GB")],
    ["Average per piece", total.pieces ? format({idr: average.idr / total.pieces, usd: average.usd === null ? null : average.usd / total.pieces}) : "–"],
    [one ? "Highest month" : "Highest year", best.now && number(best.now) ? best.label : "–"]
  ];
  // Each year with its own total, for the outlet and figure chosen.
  const brief = (cell: YearCell) => (pieces ? plural(cell.pieces, "piece") : format(pick(cell)));
  const yearOptions = [
    {value: "all", label: "All years", note: brief(every.total)},
    ...[...years].reverse().map((value, index) => ({value: String(value), label: String(value), note: brief(every.years.find((row) => row.year === value)?.cell ?? noSales()), apart: !index}))
  ];
  const status = [
    {name: "Unpaid by stores", value: <Money {...open.unpaid.amount} />, note: open.unpaid.orders ? plural(open.unpaid.orders, "order") : "All orders paid", href: `/stockist/bills?paid=no${only}`},
    {name: "Deliveries in transit", value: open.delivery, note: "Not yet marked as received", href: `/stockist/deliveries?state=draft${only}`},
    {name: "Returns in transit", value: open.return, note: "Not yet marked as received", href: `/stockist/returns?state=draft${only}`}
  ];

  type Period = {id: string; year?: number; now: YearCell; before: YearCell};
  const periods: Period[] = one ? one.months.map((row, index) => ({...row, id: MONTHS[index]})) : [...every.years].reverse().map((row) => ({id: String(row.year), year: row.year, now: row.cell, before: row.before}));
  const columns: Column<Period>[] =
    year === "all"
      ? [
          {label: "Year", cell: (row) => <button type="button" onClick={() => show({year: row.year})} className="-my-1 py-1 font-semibold text-forest-900 underline decoration-[#d4c5ab] underline-offset-4 hover:decoration-forest-700">{row.id}</button>},
          {label: figure, right: true, cell: (row) => say(row.now)},
          {label: "Change", right: true, cell: (row) => <Change now={pick(row.now)} before={pick(row.before)} />},
          ...(pieces ? [] : [{label: "Pieces sold", right: true, wide: true, cell: (row: Period) => row.now.pieces}])
        ]
      : [
          {label: "Month", cell: (row) => row.id},
          {label: String(year), right: true, cell: (row) => say(row.now)},
          {label: String(year - 1), right: true, cell: (row) => say(row.before)},
          {label: "Change", right: true, cell: (row) => <Change now={pick(row.now)} before={pick(row.before)} />},
          ...(pieces ? [] : [{label: `Pieces ${year}`, right: true, wide: true, cell: (row: Period) => row.now.pieces}, {label: `Pieces ${year - 1}`, right: true, wide: true, cell: (row: Period) => row.before.pieces}])
        ];

  return (
    <>
      <div className="grid gap-x-4 gap-y-4 print:hidden sm:grid-cols-2 lg:grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)_minmax(0,1.5fr)] xl:grid-cols-3">
        <div className="min-w-0 space-y-1.5">
          <span className={`${label} block`}>Year</span>
          <Dropdown label="Year" value={String(year)} onChange={(value) => show({year: value === "all" ? "all" : Number(value)})} options={yearOptions} />
        </div>
        <div className="min-w-0 space-y-1.5">
          <span className={`${label} block`}>Outlet</span>
          <Dropdown label="Outlet" value={stockistId} onChange={(value) => show({stockist: value})} options={[{value: "", label: "All outlets"}, ...stockists.map((row) => ({value: row.id, label: row.name}))]} />
        </div>
        <div className="min-w-0 space-y-1.5 sm:max-lg:col-span-2">
          <span className={`${label} block`}>Figures</span>
          <Dropdown label="Figures" value={measure} onChange={(value) => show({measure: value as Measure})} options={[{value: "earned", label: "Natlovers revenue (after store commission)"}, {value: "sales", label: "Retail sales (before store commission)"}, {value: "pieces", label: "Pieces sold"}]} />
        </div>
      </div>

      <section aria-label={figure} className="card min-w-0 !p-0">
        <div className="grid lg:grid-cols-[17.5rem_minmax(0,1fr)]">
          <div className="flex flex-col gap-6 border-b border-[#e7ddc6] p-5 sm:p-7 lg:border-b-0 lg:border-r">
            <div>
              <h2 className={label}>{figure}</h2>
              <p className="mt-1 text-sm text-forest-600">{year === "all" ? `${years[0]} to ${latest}` : year}{outlet ? `, ${outlet.name}` : ""}</p>
              <p className={`mt-3 whitespace-nowrap font-display ${long > 14 ? "text-[1.85rem]" : long > 12 ? "text-[2.2rem]" : "text-[2.6rem]"} font-medium leading-none tracking-tight text-forest-900 [font-variant-numeric:lining-nums]`}>{say(total)}</p>
              {one ? (
                <p className="mt-3 text-sm leading-6 text-forest-600">
                  <Change now={pick(one.total.now)} before={pick(one.total.before)} /> compared with {one.year - 1}
                  <span className="block">{say(one.total.before)}{one.running && today.slice(5) !== "12-31" ? ` up to ${formatDay(`${one.year - 1}${today.slice(4)}`)}` : ""}</span>
                </p>
              ) : null}
            </div>
            <p className="text-xs leading-5 text-forest-500">{definition}</p>
            <dl className="mt-auto divide-y divide-[#e7ddc6] border-y border-[#e7ddc6] text-sm">
              {facts.map(([name, value]) => (
                <div key={name} className="flex items-baseline justify-between gap-3 py-2.5"><dt className="text-forest-600">{name}</dt><dd className="font-semibold tabular-nums text-forest-900">{value}</dd></div>
              ))}
            </dl>
          </div>
          <div className="min-w-0 p-5 sm:p-7">
            <YearChart
              bars={bars}
              kind={chart}
              pieces={pieces}
              now={one ? String(one.year) : figure}
              before={one ? String(one.year - 1) : undefined}
              onStep={one ? step : undefined}
              onOpen={one ? undefined : (name) => show({year: Number(name)})}
              controls={
                <>
                  <GlassTabs<ChartKind> label="Chart type" className="!h-10 w-full text-xs max-sm:order-last sm:w-72 print:hidden" value={chart} onChange={(kind) => show({chart: kind})} options={[{value: "bars", label: "Bars"}, {value: "line", label: "Line"}, {value: "total", label: "Cumulative"}]} />
                  {one ? (
                  <div className="flex gap-2 print:hidden">
                    <button type="button" disabled={at <= 0} aria-label={at > 0 ? `Show ${years[at - 1]}` : "No earlier year"} onClick={() => step(-1)} className={`${stepButton} pl-2.5 pr-4`}><ChevronLeft className="h-4 w-4" />{one.year - 1}</button>
                    <button type="button" disabled={at === years.length - 1} aria-label={at < years.length - 1 ? `Show ${years[at + 1]}` : "No later year"} onClick={() => step(1)} className={`${stepButton} pl-4 pr-2.5`}>{one.year + 1}<ChevronRight className="h-4 w-4" /></button>
                  </div>
                ) : null}
                </>
              }
            />
          </div>
        </div>
        <ul className="grid border-t border-[#e7ddc6] max-sm:divide-y sm:grid-cols-3 sm:divide-x divide-[#e7ddc6]">
          {status.map((item) => (
            <li key={item.name}>
              <Link href={to(item.href)} prefetch={false} className="group flex h-full items-start justify-between gap-3 px-5 py-4 sm:px-7 sm:py-5">
                <span className="min-w-0">
                  <span className="block text-sm text-forest-600">{item.name}</span>
                  <span className="mt-1 block text-xl font-semibold tabular-nums text-forest-900">{item.value}</span>
                  <span className="block text-xs text-forest-500">{item.note}</span>
                </span>
                <ArrowUpRight aria-hidden className="h-4 w-4 shrink-0 text-forest-400 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className={`grid items-start gap-6 ${stockistId ? "" : "xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"}`}>
        {stockistId ? null : (
          <div className="min-w-0 space-y-6">
            <Panel title="Sales by outlet"><Ranking rows={ranked} pick={pick} say={say} year={year} pieces={pieces} /></Panel>
            {kinds.length > 1 ? <Panel title="Sales by type"><Ranking rows={kinds} pick={pick} say={say} year={year} pieces={pieces} /></Panel> : null}
          </div>
        )}
        <Panel title={one ? "Sales by month" : "Sales by year"}>
          <DataTable keep rows={periods} empty="" columns={columns} />
          {one?.running && today.slice(5) !== "12-31" ? <p className="text-xs text-forest-500">Months show {one.year - 1} in full. The total compares the same dates in both years.</p> : null}
          {one ? null : <p className="text-xs text-forest-500">Change is measured against the previous year. {latest} is compared with the same dates in {latest - 1}.</p>}
        </Panel>
      </div>
      {one || stockistId ? null : (
        <Panel title="Outlet sales by year">
          <DataTable
            rows={every.places.map((row) => ({...row, id: row.name}))}
            empty="No outlet sales recorded."
            columns={[
              {label: "Outlet", cell: (row) => row.name},
              ...[...years].reverse().map((value): Column<(typeof every.places)[number] & {id: string}> => ({label: String(value), right: true, cell: (row) => (row.years[value] ? say(row.years[value]) : "–")})),
              {label: "Total", right: true, cell: (row) => <span className="font-semibold">{say(row.total)}</span>}
            ]}
          />
        </Panel>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <RateNote rate={rate} />
        <div className="ml-auto grid grid-cols-2 gap-2 max-sm:w-full print:hidden">
          <button type="button" onClick={() => download(stockistId ? rows.filter((row) => row.stockistId === stockistId) : rows, outlet?.name ?? "")} className={quietButton}>Export by month</button>
          <button type="button" onClick={() => window.print()} className={quietButton}>Print report</button>
        </div>
      </div>
    </>
  );
}
