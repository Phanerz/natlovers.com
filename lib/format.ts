import {CurrencyCode, currencySymbols, normalizeCurrency} from "@/lib/site";

// Formats an amount that is already in the given currency's own units (rupiah, or dollars). No
// conversion happens here: the amount is a price Natlovers set for that currency.
export function formatCurrency(amount: number, currency: CurrencyCode) {
  const code = normalizeCurrency(currency);
  const whole = code === "IDR" || Number.isInteger(amount);
  return (
    currencySymbols[code] +
    // UK English number style for both currencies: a comma between thousands, a dot for decimals.
    new Intl.NumberFormat("en-GB", {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2
    }).format(amount)
  );
}

// A guide only, for amounts that are quoted in rupiah and have no price of their own in dollars
// (a custom commission estimate). Shown with a leading "about" mark so it is never read as a fixed price.
const ESTIMATE_USD_PER_IDR = 0.000064;

export function formatEstimate(amountIdr: number, currency: CurrencyCode) {
  if (normalizeCurrency(currency) === "IDR") return formatCurrency(amountIdr, "IDR");
  const dollars = Math.max(5, Math.round((amountIdr * ESTIMATE_USD_PER_IDR) / 5) * 5);
  return "≈ " + formatCurrency(dollars, "USD");
}

// An order's own total, in the currency it was placed in.
export function formatOrderTotal(order: {currency?: string | null; totalIdr: number; totalUsdCents?: number | null}) {
  return order.currency === "USD" ? formatCurrency((order.totalUsdCents ?? 0) / 100, "USD") : formatCurrency(order.totalIdr, "IDR");
}

// The same amount in both currencies. Dollars are null while no exchange rate is known.
export type Amount = {idr: number; usd: number | null};
export const addAmounts = (a: Amount, b: Amount): Amount => ({idr: a.idr + b.idr, usd: a.usd === null || b.usd === null ? null : a.usd + b.usd});

export function formatAmount(amount: Amount, currency: CurrencyCode): string {
  const dollars = normalizeCurrency(currency) === "USD" && amount.usd !== null;
  const value = dollars ? amount.usd! : Math.round(amount.idr);
  const text = Math.abs(value).toLocaleString("en-GB", dollars ? {minimumFractionDigits: 2, maximumFractionDigits: 2} : {});
  return `${value < 0 ? "-" : ""}${currencySymbols[dollars ? "USD" : "IDR"]}${text}`;
}

// What an order came to. A dollar order's dollars are exact, and its rupiah come from the rate on its
// own day; a rupiah order is the other way round.
export type ChargedOrder = {currency?: string | null; totalIdr: number; totalUsdCents?: number | null; rate?: number | null};
export function orderAmount(order: ChargedOrder): Amount {
  if (order.currency !== "USD") return {idr: order.totalIdr, usd: order.rate ? order.totalIdr / order.rate : null};
  const usd = (order.totalUsdCents ?? 0) / 100;
  return {idr: order.rate ? Math.round(usd * order.rate) : order.totalIdr, usd};
}
