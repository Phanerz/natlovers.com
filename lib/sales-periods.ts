import {addAmounts, type Amount} from "@/lib/format";

// The periods the dashboard can show, shortest first, and the sums behind its chart. Days are written
// as 2027-01-31 and are days in Jakarta, the same as in the sales records.
export const SALES_PERIODS = [
  {value: "today", label: "Today"},
  {value: "7d", label: "Past 7 days"},
  {value: "30d", label: "Past 30 days"},
  {value: "month", label: "This month"},
  {value: "last-month", label: "Last month"},
  {value: "year", label: "This year"},
  {value: "last-year", label: "Last year"},
  {value: "all", label: "All time"}
] as const;
// Or one calendar year, written as "2024".
export type SalesPeriod = (typeof SALES_PERIODS)[number]["value"] | `20${number}`;
const isYear = (value: unknown): value is `20${number}` => typeof value === "string" && /^20\d\d$/.test(value);
export const isSalesPeriod = (value: unknown): value is SalesPeriod => isYear(value) || SALES_PERIODS.some((period) => period.value === value);

// Every choice: the periods above, and before "All time" each older year back to the first with a sale.
export function periodOptions(firstYear: number | null, thisYear = new Date().getFullYear()): {value: SalesPeriod; label: string}[] {
  const older = Array.from({length: Math.max(0, thisYear - 1 - (firstYear ?? thisYear))}, (_, index) => String(thisYear - 2 - index) as SalesPeriod);
  return [...SALES_PERIODS.slice(0, -1).map(({value, label}) => ({value, label})), ...older.map((value) => ({value, label: value})), {value: "all", label: "All time"}];
}

const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
// The same date one month or one year earlier; the 31st becomes the last day of a shorter month.
function earlier(day: string, months: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 - months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${first.toISOString().slice(0, 8)}${String(Math.min(date, last)).padStart(2, "0")}`;
}

export type Span = {from: string; to: string};
// The period and the one it is compared with, both including their last day. A running month or year is
// compared with the same days of the one before, never with a full one.
export function salesSpan(period: SalesPeriod, today: string): {now: Span | null; before: Span | null} {
  const days = (count: number) => ({now: {from: addDays(today, 1 - count), to: today}, before: {from: addDays(today, 1 - 2 * count), to: addDays(today, -count)}});
  const year = Number(today.slice(0, 4));
  const whole = (one: number): Span => ({from: `${one}-01-01`, to: `${one}-12-31`});
  if (isYear(period) && Number(period) !== year) return {now: whole(Number(period)), before: whole(Number(period) - 1)};
  if (period === "today") return days(1);
  if (period === "7d") return days(7);
  if (period === "30d") return days(30);
  if (period === "month") return {now: {from: `${today.slice(0, 7)}-01`, to: today}, before: {from: `${earlier(today, 1).slice(0, 7)}-01`, to: earlier(today, 1)}};
  if (period === "last-month") {
    const before = (months: number) => {
      const first = `${earlier(`${today.slice(0, 7)}-01`, months).slice(0, 7)}-01`;
      return {from: first, to: addDays(`${earlier(first, -1).slice(0, 7)}-01`, -1)};
    };
    return {now: before(1), before: before(2)};
  }
  if (period === "year" || isYear(period)) return {now: {from: `${year}-01-01`, to: today}, before: {from: `${year - 1}-01-01`, to: earlier(today, 12)}};
  if (period === "last-year") return {now: whole(year - 1), before: whole(year - 2)};
  return {now: null, before: null};
}

// Sales through stockists (consignment and outright purchase), or retail (the website and direct).
export type SalesSide = "stockist" | "retail";
export type SalesSum = {revenue: Amount; orders: number; itemsSold: number};
export type SalesPoint = {date: string} & Record<SalesSide, SalesSum>;
export const noSum = (): SalesSum => ({revenue: {idr: 0, usd: 0}, orders: 0, itemsSold: 0});
export const addSums = (a: SalesSum, b: SalesSum): SalesSum => ({revenue: addAmounts(a.revenue, b.revenue), orders: a.orders + b.orders, itemsSold: a.itemsSold + b.itemsSold});

// One point for every day, month or year of the period, also those without a sale. Short periods go by
// day, a year by month, and everything by year once there is more than two years of it.
export function salesPoints(rows: {day: string; side: SalesSide; sum: SalesSum}[], span: Span | null, today: string): SalesPoint[] {
  const from = span?.from ?? rows.reduce((first, row) => (row.day < first ? row.day : first), today);
  const to = span?.to ?? today;
  const length = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  const cut = length <= 31 ? 10 : length <= 731 ? 7 : 4;
  const points = new Map<string, SalesPoint>();
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const date = day.slice(0, cut);
    if (!points.has(date)) points.set(date, {date, stockist: noSum(), retail: noSum()});
  }
  for (const row of rows) {
    const point = points.get(row.day.slice(0, cut));
    if (point) point[row.side] = addSums(point[row.side], row.sum);
  }
  return [...points.values()];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "2 Jan", "Jan 2027" or "2027".
export function pointLabel(date: string): string {
  const [year, month, day] = date.split("-");
  if (!month) return year;
  return day ? `${Number(day)} ${MONTHS[Number(month) - 1]}` : `${MONTHS[Number(month) - 1]} ${year}`;
}
