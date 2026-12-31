import {desc, sql, type SQL, type SQLWrapper} from "drizzle-orm";
import {db, exchangeRates} from "@/lib/db";
import {logFailure} from "@/lib/safe-log";
import {jakartaDate} from "@/lib/sale-shared";
import {withTtlCache} from "@/lib/ttl-cache";

// Rupiah and dollars, side by side. A sale is converted at the rate of the day it was made, and the
// converted sales are then added up; a price that counts now uses the latest rate. The shop's own
// prices are not touched by this: they are two fixed prices set by hand (see lib/pricing.ts).

// The rate on a day, inside a query.
export const rateOn = (day: SQLWrapper): SQL<number | null> => sql<number | null>`idr_per_usd(${day})`;
// The same for a moment. The shop's days are Jakarta's.
export const rateAt = (moment: SQLWrapper): SQL<number | null> => sql<number | null>`idr_per_usd((${moment} at time zone 'UTC' at time zone 'Asia/Jakarta')::date)`;

// One row's worth in both currencies, inside a query. A dollar order was charged in dollars, so
// its dollars are exact and its rupiah are converted; for every other row it is the other way round.
export function inBoth(row: {currency: SQLWrapper; idr: SQLWrapper; usdCents: SQLWrapper; rate: SQLWrapper}) {
  return {
    idr: sql<number>`(case when ${row.currency} = 'USD' then coalesce(round((${row.usdCents} / 100.0 * ${row.rate})::numeric), ${row.idr}) else ${row.idr} end)::float8`,
    usd: sql<number | null>`(case when ${row.currency} = 'USD' then ${row.usdCents} / 100.0 else ${row.idr} / ${row.rate} end)::float8`
  };
}

export async function currentRate(): Promise<number | null> {
  const [row] = await db.select({rate: exchangeRates.idrPerUsd}).from(exchangeRates).orderBy(desc(exchangeRates.day)).limit(1);
  return row?.rate ?? null;
}

const OLDEST = "2010-01-01";

// Adds the days that are missing, up to today. Asked for at most once an hour, and a failure changes
// nothing: the last known rate keeps counting until the next try. Only dates are sent.
export async function updateRates(): Promise<number> {
  return withTtlCache("exchange-rates", 60 * 60_000, async () => {
    try {
      const [last] = await db.select({day: exchangeRates.day}).from(exchangeRates).orderBy(desc(exchangeRates.day)).limit(1);
      const today = jakartaDate();
      if (last && last.day >= today) return 0;
      const response = await fetch(`https://api.frankfurter.dev/v1/${last?.day ?? OLDEST}..${today}?base=USD&symbols=IDR`, {cache: "no-store", signal: AbortSignal.timeout(8000)});
      if (!response.ok) throw new Error(`The rate service answered ${response.status}`);
      const body = (await response.json()) as {rates?: Record<string, {IDR?: number}>};
      const rows = Object.entries(body.rates ?? {}).flatMap(([day, {IDR: idrPerUsd}]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(day) && typeof idrPerUsd === "number" && idrPerUsd > 1000 && idrPerUsd < 1_000_000 ? [{day, idrPerUsd}] : []
      );
      if (!rows.length) return 0;
      return (await db.insert(exchangeRates).values(rows).onConflictDoNothing().returning({day: exchangeRates.day})).length;
    } catch (error) {
      logFailure("Updating the exchange rates failed", error);
      return 0;
    }
  });
}
