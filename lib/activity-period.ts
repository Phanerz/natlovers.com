import {jakartaDate} from "@/lib/sale-shared";

// The periods the customer activity can be looked at in, shortest first. Days are days in Jakarta.
export const ACTIVITY_PERIODS = [
  {value: "today", label: "Today"},
  {value: "7d", label: "Past 7 days"},
  {value: "30d", label: "Past 30 days"},
  {value: "year", label: "This year"},
  {value: "last-year", label: "Last year"},
  {value: "all", label: "All time"},
  {value: "custom", label: "Choose dates"}
] as const;

export type ActivityPeriod = (typeof ACTIVITY_PERIODS)[number]["value"];

export const isActivityPeriod = (value: unknown): value is ActivityPeriod => ACTIVITY_PERIODS.some((period) => period.value === value);

const DAY = 24 * 60 * 60 * 1000;
const startOf = (day: string) => new Date(`${day}T00:00:00+07:00`);
const isDay = (day: string | null | undefined): day is string => Boolean(day && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(startOf(day).getTime()));

// From the first moment of the period up to, and not including, `until`. Null means no limit on that side.
export function activityRange(period: ActivityPeriod, from?: string | null, to?: string | null, today = jakartaDate()): {since: Date | null; until: Date | null} {
  const year = Number(today.slice(0, 4));
  if (period === "today") return {since: startOf(today), until: null};
  if (period === "7d") return {since: new Date(startOf(today).getTime() - 6 * DAY), until: null};
  if (period === "30d") return {since: new Date(startOf(today).getTime() - 29 * DAY), until: null};
  if (period === "year") return {since: startOf(`${year}-01-01`), until: null};
  if (period === "last-year") return {since: startOf(`${year - 1}-01-01`), until: startOf(`${year}-01-01`)};
  if (period === "all") return {since: null, until: null};
  const first = isDay(from) ? from : null;
  const last = isDay(to) ? to : null;
  const [a, b] = first && last && first > last ? [last, first] : [first, last];
  return {since: a ? startOf(a) : null, until: b ? new Date(startOf(b).getTime() + DAY) : null};
}
