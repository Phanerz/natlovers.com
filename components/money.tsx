"use client";

import {useSitePreferences} from "@/components/site-preferences-provider";
import {formatAmount, orderAmount, type Amount, type ChargedOrder} from "@/lib/format";

// Amounts that follow the IDR / USD switch at the top of the site. Give both amounts, or rupiah and
// the rate that counts for it.
export function useMoney() {
  const {currency} = useSitePreferences();
  return {
    currency,
    // The number itself, for a chart or a comparison. Without a rate it stays in rupiah.
    pick: (amount: Amount) => (currency === "USD" ? (amount.usd ?? amount.idr) : amount.idr),
    format: (amount: Amount) => formatAmount(amount, currency)
  };
}

export const withRate = (idr: number, rate: number | null | undefined): Amount => ({idr, usd: rate ? idr / rate : null});

// On paper it is always rupiah: that is what a stockist is billed in.
export function Money({idr, usd, rate}: {idr: number; usd?: number | null; rate?: number | null}) {
  const {currency} = useSitePreferences();
  const amount = usd === undefined ? withRate(idr, rate) : {idr, usd};
  if (currency !== "USD" || amount.usd === null) return <>{formatAmount(amount, "IDR")}</>;
  return (
    <>
      <span className="print:hidden">{formatAmount(amount, "USD")}</span>
      <span className="hidden print:inline">{formatAmount(amount, "IDR")}</span>
    </>
  );
}

// An order's total. When it was charged in the other currency, the exact amount charged stays beside it.
export function OrderTotal({order}: {order: ChargedOrder}) {
  const {currency, format} = useMoney();
  const charged = order.currency === "USD" ? "USD" : "IDR";
  const amount = orderAmount(order);
  if (charged === currency || amount.usd === null) return <>{formatAmount(amount, charged)}</>;
  return (
    <>
      {format(amount)}
      <span className="block text-xs font-normal text-forest-500">Charged {formatAmount(amount, charged)}</span>
    </>
  );
}

export function Change({now, before}: {now: Amount; before: Amount}) {
  const {pick} = useMoney();
  const [a, b] = [pick(now), pick(before)];
  if (!b) return <span className="text-forest-500">{a ? "New" : "–"}</span>;
  const change = ((a - b) / b) * 100;
  return <span className={`font-semibold ${change < 0 ? "text-[#a4402b]" : "text-[#3f7a4a]"}`}>{change >= 0 ? "+" : ""}{change.toFixed(1)}%</span>;
}

// Says which rate the dollars come from. Nothing to say in rupiah.
export function RateNote({rate, prices = false}: {rate: number | null; prices?: boolean}) {
  const {currency} = useSitePreferences();
  if (currency !== "USD") return null;
  return (
    <p className="text-xs text-forest-500 print:hidden">
      {rate === null ? "No exchange rate is available yet, so amounts are in rupiah." : `${prices ? "Prices use the latest rate" : "Each sale uses the exchange rate of its own day. The latest is"}${prices ? ":" : ""} US$1 = ${formatAmount({idr: rate, usd: 1}, "IDR")}.`}
    </p>
  );
}
