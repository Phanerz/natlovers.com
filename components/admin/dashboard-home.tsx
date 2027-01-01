"use client";

import {OrderTotal, useMoney} from "@/components/money";
import {Dropdown, GlassTabs} from "@/components/stockist/glass";
import {Figures, PageHead, Panel} from "@/components/stockist/ui";
import type {Amount} from "@/lib/format";
import Link from "next/link";
import type {Route} from "next";
import {useEffect, useMemo, useState} from "react";
import {ChevronRight} from "lucide-react";
import {Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {DateRangeKey} from "@/lib/dashboard-stats";
import {orderStatusLabels} from "@/lib/order-status";
import {DeltaLine, countDelta, percentDelta} from "@/components/admin/kpi-card";

type SalesSeriesPoint = {date: string; revenue: Amount; orders: number; itemsSold: number};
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
  range: DateRangeKey;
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
  salesSeries: SalesSeriesPoint[];
  recentOrders: RecentOrder[];
  bestSellingProducts: BestSellingProduct[] | null;
};

const rangeLabels: Record<DateRangeKey, string> = {
  today: "Today",
  "7d": "Last 7 days",
  month: "This month",
  year: "This year",
  all: "All time"
};
const rangeOrder: DateRangeKey[] = ["today", "7d", "month", "year", "all"];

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

const metricLabels: Record<"revenue" | "orders" | "itemsSold", string> = {
  revenue: "Revenue",
  orders: "Orders",
  itemsSold: "Items sold"
};

function SalesOverviewChart({series}: {series: SalesSeriesPoint[]}) {
  const [metric, setMetric] = useState<"revenue" | "orders" | "itemsSold">("revenue");
  const {currency, pick, format} = useMoney();
  // Kept between renders, so the chart only redraws when its figures or the currency change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const points = useMemo(() => series.map((point) => ({...point, revenue: pick(point.revenue), said: format(point.revenue)})), [series, currency]);
  const hasData = series.some((point) => point.revenue.idr > 0 || point.orders > 0 || point.itemsSold > 0);

  return (
    <Panel
      title="Sales over time"
      action={<GlassTabs label="Figure" className="w-full text-xs sm:w-80" value={metric} onChange={setMetric} options={(Object.keys(metricLabels) as Array<"revenue" | "orders" | "itemsSold">).map((key) => ({value: key, label: metricLabels[key]}))} />}
    >

      {!hasData ? (
        <div className="flex h-64 flex-col items-center justify-center gap-2 text-center">
          <p className="text-sm text-forest-500">No sales recorded in this period yet.</p>
        </div>
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{top: 8, right: 8, left: 0, bottom: 0}}>
              <defs>
                <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--ad-chart)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--ad-chart)" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--ad-line)" vertical={false} />
              <XAxis dataKey="date" tick={{fontSize: 12, fill: "var(--ad-chart-text)"}} tickLine={false} axisLine={{stroke: "var(--ad-line-strong)"}} />
              <YAxis
                tick={{fontSize: 12, fill: "var(--ad-chart-text)"}}
                tickLine={false}
                axisLine={false}
                width={metric === "revenue" ? 64 : 36}
                tickFormatter={(value: number) => (metric === "revenue" ? currency === "USD" ? `$${value.toLocaleString("en-GB")}` : `${Math.round(value / 1000).toLocaleString("en-GB")}k` : String(value))}
              />
              <Tooltip
                formatter={(value, _name, item) => (metric === "revenue" ? (item.payload as {said: string}).said : Number(value))}
                contentStyle={{
                  borderRadius: 12,
                  border: "1px solid var(--ad-line-strong)",
                  backgroundColor: "var(--ad-surface)",
                  color: "var(--ad-ink)",
                  fontSize: 13
                }}
              />
              <Area type="monotone" dataKey={metric} stroke="var(--ad-chart)" strokeWidth={2} isAnimationActive={false} fill="url(#salesFill)" />
            </AreaChart>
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
        <Link href="/mimin/orders" className="text-sm font-medium text-forest-700 hover:text-forest-900">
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

function BestSellingProductsCard({products}: {products: BestSellingProduct[] | null}) {
  const {format} = useMoney();
  return (
    <Panel title="Best-selling products">
      {products === null ? (
        <p className="py-6 text-sm text-forest-500">There are not enough orders yet to rank products.</p>
      ) : (
        <div className="admin-rows">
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

export function DashboardHome({userName}: {userName?: string | null}) {
  const [range, setRange] = useState<DateRangeKey>("all");
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const greeting = useGreeting();
  const {pick, format} = useMoney();
  const nothing: Amount = {idr: 0, usd: 0};
  const amountDelta = (now: Amount, before: Amount | null) => percentDelta(pick(now), before && pick(before));

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/admin/dashboard-stats?range=${range}`, {cache: "no-store"})
      .then((response) => (response.ok ? response.json() : null))
      .then((data: Stats | null) => {
        if (!cancelled && data) {
          setStats(data);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [range]);

  const wait = (value: string) => (loading && !stats ? "..." : value);
  return (
    <div className="space-y-6">
      <PageHead title="Dashboard" intro={`${greeting}, ${userName?.split(" ")[0] ?? "Admin"}.`}>
        <div className="w-44 max-sm:w-full">
          <Dropdown label="Period" options={rangeOrder.map((value) => ({value, label: rangeLabels[value]}))} value={range} onChange={(value) => setRange(value as DateRangeKey)} />
        </div>
      </PageHead>

      <Figures
        items={[
          {label: "Revenue", value: wait(format(stats?.totalRevenue ?? nothing)), note: <DeltaLine delta={stats ? amountDelta(stats.totalRevenue, stats.totalRevenuePrevious) : null} loading={loading} />},
          {label: "Orders", value: wait(String(stats?.totalOrders ?? 0)), note: <DeltaLine delta={stats ? countDelta(stats.totalOrders, stats.totalOrdersPrevious) : null} loading={loading} />},
          {label: "Items sold", value: wait(String(stats?.itemsSold ?? 0))},
          {label: "Average order", value: wait(format(stats?.averageOrderValue ?? nothing)), note: <DeltaLine delta={stats ? amountDelta(stats.averageOrderValue, stats.averageOrderValuePrevious) : null} loading={loading} />}
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <SalesOverviewChart series={stats?.salesSeries ?? []} />
        <NeedsAttentionCard stats={stats} loading={loading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <RecentOrdersCard orders={stats?.recentOrders ?? []} />
        <BestSellingProductsCard products={stats?.bestSellingProducts ?? null} />
      </div>

      <Figures
        items={[
          {label: "Products in the shop", value: wait(String(stats?.activeProducts ?? 0))},
          {label: "Products hidden", value: wait(String(stats?.hiddenProducts ?? 0))},
          {label: "Customers", value: wait(String(stats?.customerCount ?? 0))}
        ]}
      />
    </div>
  );
}
