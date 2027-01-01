"use client";

import {useLiveTick} from "@/components/live-updates";
import {OrderTotal, useMoney} from "@/components/money";
import {Dropdown, GlassTabs} from "@/components/stockist/glass";
import {Figures, PageHead, Panel} from "@/components/stockist/ui";
import type {Amount} from "@/lib/format";
import Link from "next/link";
import type {Route} from "next";
import {createContext, useContext, useEffect, useMemo, useState} from "react";
import {ChevronRight} from "lucide-react";
import {Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {addSums, noSum, periodOptions, pointLabel, type SalesPeriod, type SalesPoint, type SalesSide, type SalesSum} from "@/lib/sales-periods";
import {orderStatusLabels} from "@/lib/order-status";
import {DeltaLine, countDelta, percentDelta} from "@/components/admin/kpi-card";

type RecentOrder = {
  id: string;
  orderRef: string;
  customerName: string | null;
  customerEmail: string | null;
  totalIdr: number;
  status: string;
  createdAt: string;
  currency?: string;
  totalUsdCents?: number | null;
  rate?: number | null;
};
type BestSellingProduct = {slug: string; name: string; unitsSold: number; revenue: Amount};

type Stats = {
  range: SalesPeriod;
  firstYear: number | null;
  totalRevenue: Amount;
  totalRevenuePrevious: Amount | null;
  totalOrders: number;
  totalOrdersPrevious: number | null;
  itemsSold: number;
  averageOrderValue: Amount;
  averageOrderValuePrevious: Amount | null;
  totalProducts: number;
  activeProducts: number;
  hiddenProducts: number;
  ordersAwaitingTransfer: number;
  customerCount: number;
  outOfStockCount: number | null;
  recentOrders: RecentOrder[];
};

// How far back the single years in every period list go. Known once the first figures are in.
const FirstYear = createContext<number | null>(null);
function PeriodChoice({label, value, onChange}: {label: string; value: SalesPeriod; onChange: (value: SalesPeriod) => void}) {
  const periods = periodOptions(useContext(FirstYear));
  return (
    <div className="w-44 max-sm:w-full">
      <Dropdown label={label} options={periods} value={value} onChange={(next) => onChange(next as SalesPeriod)} />
    </div>
  );
}

// One part of the dashboard for one period. It loads again by itself when something changes, and what is
// on screen stays there until the new figures are in.
function useFigures<T>(part: "main" | "chart" | "best", period: SalesPeriod): {data: T | null; loading: boolean; failed: boolean} {
  const tick = useLiveTick();
  const [again, setAgain] = useState(0);
  const [state, setState] = useState<{data: T | null; period: SalesPeriod | null; failed: boolean}>({data: null, period: null, failed: false});
  useEffect(() => {
    let cancelled = false;
    let retry: number | undefined;
    fetch(`/api/admin/dashboard-stats?part=${part}&range=${period}`, {cache: "no-store"})
      .then((response) => (response.ok ? (response.json() as Promise<T>) : Promise.reject(new Error())))
      .then((data) => !cancelled && setState({data, period, failed: false}))
      .catch(() => {
        if (cancelled) return;
        setState((now) => ({...now, failed: true}));
        retry = window.setTimeout(() => setAgain((count) => count + 1), 10_000);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
    };
  }, [part, period, tick, again]);
  return {data: state.data, loading: state.period !== period && !state.failed, failed: state.failed};
}
const notLoaded = "These figures could not be loaded. Trying again...";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"});
}

// Computed after mount (not during the server render) so a deployed
// server's clock/timezone can never disagree with the visitor's own and
// cause a hydration mismatch  -  starts with a neutral fallback that's
// replaced within a frame.
function useGreeting(): string {
  const [greeting, setGreeting] = useState("Hello");
  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");
  }, []);
  return greeting;
}

type Metric = keyof SalesSum;
const metrics: {value: Metric; label: string}[] = [
  {value: "revenue", label: "Revenue"},
  {value: "orders", label: "Orders"},
  {value: "itemsSold", label: "Items sold"}
];
const sources: {value: "all" | SalesSide; label: string}[] = [
  {value: "all", label: "Combined"},
  {value: "stockist", label: "Stockists"},
  {value: "retail", label: "Retail"}
];
const sides: {side: SalesSide; label: string; color: string}[] = [
  {side: "stockist", label: "Stockists", color: "var(--year-now)"},
  {side: "retail", label: "Retail, website and direct", color: "var(--year-before)"}
];

const difference = (a: SalesSum, b: SalesSum): SalesSum => ({
  revenue: {idr: a.revenue.idr - b.revenue.idr, usd: a.revenue.usd === null || b.revenue.usd === null ? null : a.revenue.usd - b.revenue.usd},
  orders: a.orders - b.orders,
  itemsSold: a.itemsSold - b.itemsSold
});

// Every sale of the period: both sides stacked, or one of them. The figures above the chart say what
// each side came to, how much of the whole that is, and how far apart they are.
function SalesOverviewChart({period, onPeriod}: {period: SalesPeriod; onPeriod: (period: SalesPeriod) => void}) {
  const {data, loading, failed} = useFigures<{series: SalesPoint[]}>("chart", period);
  const series = data?.series ?? noPoints;
  const [metric, setMetric] = useState<Metric>("revenue");
  const [source, setSource] = useState<"all" | SalesSide>("all");
  const {currency, pick, format} = useMoney();
  const worth = (sum: SalesSum) => (metric === "revenue" ? pick(sum.revenue) : sum[metric]);
  const say = (sum: SalesSum) => (metric === "revenue" ? format(sum.revenue) : sum[metric].toLocaleString("en-GB"));
  // Kept between renders, so the chart only redraws when its figures or the currency change.
  const points = useMemo(
    () => series.map((point) => ({label: pointLabel(point.date), stockist: worth(point.stockist), retail: worth(point.retail), point})),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [series, currency, metric]
  );
  const shown = sides.filter((entry) => source === "all" || source === entry.side);
  const totals = {stockist: noSum(), retail: noSum()};
  for (const point of series) for (const {side} of sides) totals[side] = addSums(totals[side], point[side]);
  const whole = worth(totals.stockist) + worth(totals.retail);
  const share = (side: SalesSide) => `${((worth(totals[side]) / whole) * 100).toLocaleString("en-GB", {maximumFractionDigits: 1})}%`;
  const ahead: SalesSide = worth(totals.stockist) >= worth(totals.retail) ? "stockist" : "retail";
  const gap = difference(totals[ahead], totals[ahead === "stockist" ? "retail" : "stockist"]);
  const waiting = loading && !series.length;
  const hasData = shown.some(({side}) => worth(totals[side]) > 0);
  const axis = (value: number) => {
    const sign = metric === "revenue" && currency === "USD" ? "$" : "";
    return sign + (value >= 1e9 ? `${value / 1e9}B` : value >= 1e6 ? `${value / 1e6}M` : value >= 1e4 ? `${value / 1e3}k` : value.toLocaleString("en-GB"));
  };

  return (
    <Panel title="Sales over time" action={<PeriodChoice label="Period of the chart" value={period} onChange={onPeriod} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <GlassTabs label="Sales through" className="w-full text-xs" value={source} onChange={setSource} options={sources} />
        <GlassTabs label="Figure" className="w-full text-xs" value={metric} onChange={setMetric} options={metrics} />
      </div>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
        {shown.map(({side, label, color}) => (
          <div key={side} className="max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-4">
            <dt className="flex items-center gap-2 text-xs text-forest-600"><span aria-hidden className="h-2.5 w-2.5 flex-none rounded-[2px]" style={{background: color}} /> {label}</dt>
            <dd className="text-base font-semibold tabular-nums text-forest-900 max-sm:text-right sm:mt-1">
              {waiting ? "..." : say(totals[side])}
              {whole > 0 ? <span className="block text-xs font-normal text-forest-600">{share(side)} of all sales</span> : null}
            </dd>
          </div>
        ))}
        {source === "all" ? (
          <div className="max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-4">
            <dt className="text-xs text-forest-600">Difference</dt>
            <dd className="text-base font-semibold tabular-nums text-forest-900 max-sm:text-right sm:mt-1">
              {waiting ? "..." : say(gap)}
              {worth(gap) > 0 ? <span className="block text-xs font-normal text-forest-600">more through {ahead === "stockist" ? "stockists" : "retail"}</span> : null}
            </dd>
          </div>
        ) : null}
      </dl>
      {!hasData ? (
        <div className="flex h-64 items-center justify-center text-center">
          <p className="text-sm text-forest-600">{failed ? notLoaded : loading ? "Loading..." : "No sales recorded in this period."}</p>
        </div>
      ) : (
        <div className={`h-64 w-full transition-opacity duration-200 ${loading ? "opacity-50" : ""}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={points} margin={{top: 8, right: 8, left: 0, bottom: 0}} barCategoryGap="28%" maxBarSize={44}>
              <CartesianGrid stroke="var(--ad-line)" vertical={false} />
              <XAxis dataKey="label" minTickGap={14} tick={{fontSize: 12, fill: "var(--ad-chart-text)"}} tickLine={false} axisLine={{stroke: "var(--ad-line-strong)"}} />
              <YAxis allowDecimals={metric === "revenue"} tick={{fontSize: 12, fill: "var(--ad-chart-text)"}} tickLine={false} axisLine={false} width={metric === "revenue" ? 56 : 40} tickFormatter={axis} />
              <Tooltip
                cursor={{fill: "var(--ad-line)", opacity: 0.45}}
                isAnimationActive={false}
                content={({active, payload}) => {
                  const point = active ? (payload?.[0]?.payload as (typeof points)[number] | undefined) : undefined;
                  if (!point) return null;
                  return (
                    <div className="rounded-lg border border-[#d4c5ab] bg-[#fffdf9] px-3.5 py-3 text-xs text-forest-700 shadow-[0_12px_28px_-12px_rgba(20,28,16,0.45)]">
                      <p className="mb-1.5 font-semibold text-forest-900">{point.label}</p>
                      {shown.map(({side, label, color}) => (
                        <p key={side} className="mt-0.5 flex items-center justify-between gap-5">
                          <span className="flex items-center gap-2"><span aria-hidden className="h-2 w-2 rounded-[2px]" style={{background: color}} /> {side === "retail" ? "Retail" : label}</span>
                          <span className="font-semibold tabular-nums text-forest-900">{say(point.point[side])}</span>
                        </p>
                      ))}
                      {shown.length > 1 ? (
                        <p className="mt-1.5 flex justify-between gap-5 border-t border-[#e7ddc6] pt-1.5">
                          <span>Combined</span>
                          <span className="font-semibold tabular-nums text-forest-900">{say(addSums(point.point.stockist, point.point.retail))}</span>
                        </p>
                      ) : null}
                    </div>
                  );
                }}
              />
              {shown.map(({side, color}) => (
                <Bar key={side} dataKey={side} stackId="sales" fill={color} stroke="var(--ad-surface)" strokeWidth={1} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

// What is waiting for someone to do something. Until it is known, the card says so rather than jumping in later.
function NeedsAttentionCard({stats, loading}: {stats: Stats | null; loading: boolean}) {
  if (loading || !stats) {
    return (
      <Panel title="Needs attention">
        <p className="text-sm text-forest-500">Loading...</p>
      </Panel>
    );
  }

  const items: {key: string; label: string; count: number; href: Route}[] = [];

  if (stats.ordersAwaitingTransfer) {
    items.push({key: "pending", label: "Orders awaiting payment", count: stats.ordersAwaitingTransfer, href: "/mimin/orders"});
  }
  if (stats.outOfStockCount) {
    items.push({key: "sold-out", label: "Ready Stock pieces sold out", count: stats.outOfStockCount, href: "/mimin?tab=manage" as Route});
  }
  if (stats.hiddenProducts) {
    items.push({key: "hidden", label: "Products hidden from the shop", count: stats.hiddenProducts, href: "/mimin?tab=manage" as Route});
  }

  return (
    <Panel title="Needs attention">
      {items.length ? (
        <div className="admin-rows">
          {items.map((item) => (
            <Link key={item.key} href={item.href} className="flex items-center gap-3 py-3.5 text-sm text-forest-700 hover:text-forest-900">
              <span className="min-w-0 flex-1">{item.label}</span>
              <span className="font-semibold text-forest-900">{item.count}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-forest-400" aria-hidden />
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-sm text-forest-500">Nothing needs attention right now.</p>
      )}
    </Panel>
  );
}

const statusBadgeStyles: Record<string, string> = {
  pending_transfer: "bg-[#f6ddc9] text-[#8a4a1f]",
  paid: "bg-[#dcead0] text-[#2f5b2b]",
  fulfilled: "bg-[#dbe6f2] text-[#2a4a70]"
};

function RecentOrdersCard({orders}: {orders: RecentOrder[]}) {
  return (
    <Panel
      title="Recent orders"
      action={
        <Link href="/mimin/orders" className="text-sm font-medium text-forest-700 hover:text-forest-900 max-lg:-my-3 max-lg:py-3">
          View all
        </Link>
      }
    >
      {orders.length ? (
        <div className="overflow-x-auto">
          <table className="stack-table w-full min-w-[520px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-forest-500">
                <th className="pb-3 pr-3">Order</th>
                <th className="pb-3 pr-3">Customer</th>
                <th className="pb-3 pr-3">Total</th>
                <th className="pb-3 pr-3">Status</th>
                <th className="pb-3">Date</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} className="border-t border-[#e7ddc6]">
                  <td data-stack="lead" className="py-3 pr-3">
                    <Link href="/mimin/orders" className="font-semibold text-forest-900 hover:underline">
                      {order.orderRef}
                    </Link>
                  </td>
                  <td data-label="Customer" className="py-3 pr-3 text-forest-700">{order.customerName ?? order.customerEmail ?? "-"}</td>
                  <td data-label="Total" className="py-3 pr-3 whitespace-nowrap text-forest-700"><OrderTotal order={order} /></td>
                  <td data-label="Status" className="py-3 pr-3">
                    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${statusBadgeStyles[order.status] ?? "bg-[#eee4cd] text-forest-700"}`}>
                      {orderStatusLabels[order.status] ?? order.status}
                    </span>
                  </td>
                  <td data-label="Date" className="py-3 whitespace-nowrap text-forest-600">{formatDate(order.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-forest-500">No orders yet.</p>
      )}
    </Panel>
  );
}

function BestSellingProductsCard({period, onPeriod}: {period: SalesPeriod; onPeriod: (period: SalesPeriod) => void}) {
  const {format} = useMoney();
  const {data, loading, failed} = useFigures<{products: BestSellingProduct[]}>("best", period);
  const products = data?.products ?? [];
  return (
    <Panel title="Best-selling products" action={<PeriodChoice label="Period of the best-selling products" value={period} onChange={onPeriod} />}>
      {!products.length ? (
        <p className="py-6 text-sm text-forest-600">{failed ? notLoaded : loading ? "Loading..." : "No sales recorded in this period."}</p>
      ) : (
        <div className={`admin-rows transition-opacity duration-200 ${loading ? "opacity-50" : ""}`}>
          {products.map((product, index) => (
            <div key={product.slug} className="flex items-center justify-between gap-3 py-3.5">
              <span className="flex items-center gap-3 text-sm text-forest-800">
                <span className="w-4 shrink-0 tabular-nums text-forest-500">{index + 1}</span>
                {product.name}
              </span>
              <span className="shrink-0 text-right text-xs text-forest-600">
                <span className="font-semibold text-forest-900">{product.unitsSold}</span> sold · {format(product.revenue)}
              </span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

const noPoints: SalesPoint[] = [];

export function DashboardHome({userName}: {userName?: string | null}) {
  const [range, setRange] = useState<SalesPeriod>("all");
  // The chart and the best sellers follow the period at the top until they are given one of their own.
  const [chartPeriod, setChartPeriod] = useState<SalesPeriod>("all");
  const [bestPeriod, setBestPeriod] = useState<SalesPeriod>("all");
  const {data: stats, loading} = useFigures<Stats>("main", range);
  const greeting = useGreeting();
  const {pick, format} = useMoney();
  const nothing: Amount = {idr: 0, usd: 0};
  const amountDelta = (now: Amount, before: Amount | null) => percentDelta(pick(now), before && pick(before));

  const wait = (value: string) => (stats ? value : "...");
  return (
    <FirstYear.Provider value={stats?.firstYear ?? null}>
    <div className="space-y-6">
      <PageHead title="Dashboard" intro={`${greeting}, ${userName?.split(" ")[0] ?? "Admin"}.`}>
        <PeriodChoice
          label="Period of the whole page"
          value={range}
          onChange={(value) => {
            setRange(value);
            setChartPeriod(value);
            setBestPeriod(value);
          }}
        />
      </PageHead>

      <Figures
        items={[
          {label: "Natlovers revenue", value: wait(format(stats?.totalRevenue ?? nothing)), note: <DeltaLine delta={stats ? amountDelta(stats.totalRevenue, stats.totalRevenuePrevious) : null} loading={loading} />},
          {label: "Orders", value: wait((stats?.totalOrders ?? 0).toLocaleString("en-GB")), note: <DeltaLine delta={stats ? countDelta(stats.totalOrders, stats.totalOrdersPrevious) : null} loading={loading} />},
          {label: "Items sold", value: wait((stats?.itemsSold ?? 0).toLocaleString("en-GB"))},
          {label: "Average order", value: wait(format(stats?.averageOrderValue ?? nothing)), note: <DeltaLine delta={stats ? amountDelta(stats.averageOrderValue, stats.averageOrderValuePrevious) : null} loading={loading} />}
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <SalesOverviewChart period={chartPeriod} onPeriod={setChartPeriod} />
        <NeedsAttentionCard stats={stats} loading={loading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <RecentOrdersCard orders={stats?.recentOrders ?? []} />
        <BestSellingProductsCard period={bestPeriod} onPeriod={setBestPeriod} />
      </div>

      <Figures
        items={[
          {label: "Products in the shop", value: wait(String(stats?.activeProducts ?? 0))},
          {label: "Products hidden", value: wait(String(stats?.hiddenProducts ?? 0))},
          {label: "Customers", value: wait((stats?.customerCount ?? 0).toLocaleString("en-GB"))}
        ]}
      />
    </div>
    </FirstYear.Provider>
  );
}
