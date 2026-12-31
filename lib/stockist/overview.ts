import {addAmounts, type Amount} from "@/lib/format";

// The sums behind the sales overview. They run in the browser, on figures already added up by month
// and outlet (getOverviewData in read.ts), so another year or outlet is on the screen at once.

// What shoppers paid, what Natlovers earns from it, and how many pieces.
export type YearCell = {sales: Amount; earned: Amount; pieces: number};
// "counted" is whether the sales fall on or before today's date in their own year.
export type OverviewRow = {year: number; month: number; channel: string; stockistId: string | null; place: string | null; group: string | null; counted: boolean; cell: YearCell};
export type Waiting = {unpaid: {amount: Amount; orders: number}; delivery: number; return: number};
export type Pair = {now: YearCell; before: YearCell};
export type Named<T> = T & {name: string; group: string | null};
export type Years = {total: YearCell; years: Record<number, YearCell>};

const CHANNELS = ["consignment", "beli_putus", "direct", "website"];
export const noSales = (): YearCell => ({sales: {idr: 0, usd: 0}, earned: {idr: 0, usd: 0}, pieces: 0});
export const addCells = (a: YearCell, b: YearCell): YearCell => ({sales: addAmounts(a.sales, b.sales), earned: addAmounts(a.earned, b.earned), pieces: a.pieces + b.pieces});
const ofOutlet = (rows: OverviewRow[], stockistId: string) => (stockistId ? rows.filter((row) => row.stockistId === stockistId) : rows);

export const addWaiting = (list: Waiting[]): Waiting =>
  list.reduce<Waiting>(
    (sum, row) => ({unpaid: {amount: addAmounts(sum.unpaid.amount, row.unpaid.amount), orders: sum.unpaid.orders + row.unpaid.orders}, delivery: sum.delivery + row.delivery, return: sum.return + row.return}),
    {unpaid: {amount: {idr: 0, usd: 0}, orders: 0}, delivery: 0, return: 0}
  );

// The chosen year beside the one before it. While a year is still running, "before" stops at the
// same day last year, so half a year is never measured against a full one.
export function oneYear(all: OverviewRow[], year: number, latest: number, stockistId = "") {
  const running = year === latest;
  const pair = (): Pair => ({now: noSales(), before: noSales()});
  const months = Array.from({length: 12}, pair);
  const total = pair();
  const channels = new Map(CHANNELS.map((channel) => [channel, pair()]));
  const places = new Map<string, Named<Pair>>();
  for (const row of ofOutlet(all, stockistId)) {
    if (row.year !== year && row.year !== year - 1) continue;
    const side = row.year === year ? "now" : "before";
    const into = (cells: Pair) => {
      cells[side] = addCells(cells[side], row.cell);
    };
    // The chart shows last year's whole months; the comparisons only what falls before today's date.
    into(months[row.month - 1]);
    if (running && side === "before" && !row.counted) continue;
    into(total);
    if (channels.has(row.channel)) into(channels.get(row.channel)!);
    if (row.place) {
      if (!places.has(row.place)) places.set(row.place, {name: row.place, group: row.group, ...pair()});
      into(places.get(row.place)!);
    }
  }
  return {
    year, running, months, total,
    channels: [...channels].map(([channel, cells]) => ({channel, ...cells})),
    places: [...places.values()].sort((a, b) => b.now.earned.idr - a.now.earned.idr || b.before.earned.idr - a.before.earned.idr)
  };
}

// Every year side by side. Each is compared with the whole year before it, except the running one,
// which is compared with the same days of last year.
export function allYears(all: OverviewRow[], latest: number, stockistId = "") {
  const rows = ofOutlet(all, stockistId);
  const none = (): Years => ({total: noSales(), years: {}});
  const into = (cells: Years, row: OverviewRow) => {
    cells.total = addCells(cells.total, row.cell);
    cells.years[row.year] = addCells(cells.years[row.year] ?? noSales(), row.cell);
  };
  const sum = none();
  let sameDays = noSales();
  const channels = new Map(CHANNELS.map((channel) => [channel, none()]));
  const places = new Map<string, Named<Years>>();
  for (const row of rows) {
    into(sum, row);
    if (row.year === latest - 1 && row.counted) sameDays = addCells(sameDays, row.cell);
    if (channels.has(row.channel)) into(channels.get(row.channel)!, row);
    if (row.place) {
      if (!places.has(row.place)) places.set(row.place, {name: row.place, group: row.group, ...none()});
      into(places.get(row.place)!, row);
    }
  }
  // From the first year with a sale to this one, without gaps.
  const first = Math.min(latest, ...rows.map((row) => row.year));
  const years = Array.from({length: latest - first + 1}, (_, index) => {
    const year = first + index;
    return {year, cell: sum.years[year] ?? noSales(), before: year === latest ? sameDays : (sum.years[year - 1] ?? noSales())};
  });
  return {
    years, total: sum.total,
    channels: [...channels].map(([channel, cells]) => ({channel, ...cells})),
    places: [...places.values()].sort((a, b) => b.total.earned.idr - a.total.earned.idr)
  };
}
