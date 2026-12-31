import {and, count, desc, eq, gte, inArray, isNotNull, lt, sql} from "drizzle-orm";
import {db, heroCards, orderItems, orders, products, users} from "@/lib/db";
import {getCustomerCount} from "@/lib/customers";
import type {Amount} from "@/lib/format";
import {inBoth, rateAt} from "@/lib/rates";
import {withTtlCache} from "@/lib/ttl-cache";

// A product only counts toward stock KPIs once it's opted into tracking
// (stock IS NOT NULL)  -  most of the catalogue hasn't yet, so these stay
// null (rendered as "Not tracked") until at least one product has a real
// count, rather than showing a hollow zero that reads as "fully stocked."
const LOW_STOCK_THRESHOLD = 5;

// What an order came to in rupiah and in dollars, at the rate of the day it was placed.
const worth = inBoth({currency: orders.currency, idr: orders.totalIdr, usdCents: orders.totalUsdCents, rate: rateAt(orders.createdAt)});
const lineWorth = inBoth({currency: orders.currency, idr: orderItems.priceIdr, usdCents: orderItems.priceUsdCents, rate: rateAt(orders.createdAt)});
const amount = (idr: number, usd: number | null): Amount => ({idr, usd: usd ?? (idr ? null : 0)});

export type DateRangeKey = "today" | "7d" | "month" | "year" | "all";

// The sidebar's nav badge used to be read off a full getDashboardStats("all")
// call  -  that endpoint alone fans out ~7 queries, and the sidebar's concurrent
// invocation stacked on top of dashboard-home's own call to the same heavy
// endpoint on every /mimin dashboard load (two overlapping callers of the same
// expensive pipeline is exactly the pool-starvation scenario this file has
// fought before). The sidebar only needs this one indexed count, so it gets its
// own single-query path.
export async function getSidebarBadgeCounts(): Promise<{ordersAwaitingTransfer: number}> {
  // Cached briefly: every admin page nav re-mounts the sidebar, which
  // re-fires this fetch  -  without a cache, clicking between admin pages
  // re-runs the count on every single click for no reason.
  return withTtlCache("sidebar-badges", 10_000, async () => {
    const [awaitingRow] = await db.select({value: count()}).from(orders).where(eq(orders.status, "pending_transfer"));
    return {ordersAwaitingTransfer: awaitingRow.value};
  });
}

// Orders in either of these statuses represent money actually received  - 
// "paid" covers a confirmed transfer, "fulfilled" is the same order after
// it's also shipped, still just as paid. Revenue/AOV/items-sold all count
// against this set; a pending_transfer order contributes to order *volume*
// but not to revenue, since nothing's been paid yet.
const PAID_STATUSES = ["paid", "fulfilled"] as const;

export type ResolvedRange = {
  start: Date | null;
  end: Date;
  previousStart: Date | null;
  previousEnd: Date | null;
};

// "all" has no previous period to compare against  -  there's no meaningful
// "vs previous all-time," so comparisons are simply not offered for it.
export function resolveDateRange(range: DateRangeKey, now: Date = new Date()): ResolvedRange {
  const end = now;

  if (range === "all") {
    return {start: null, end, previousStart: null, previousEnd: null};
  }

  let start: Date;
  if (range === "today") {
    start = new Date(now);
    start.setHours(0, 0, 0, 0);
  } else if (range === "7d") {
    start = new Date(now);
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
  } else if (range === "month") {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
  } else {
    start = new Date(now.getFullYear(), 0, 1);
  }

  const durationMs = end.getTime() - start.getTime();
  const previousEnd = new Date(start.getTime());
  const previousStart = new Date(start.getTime() - durationMs);

  return {start, end, previousStart, previousEnd};
}

type PeriodMetrics = {
  totalOrders: number;
  paidOrdersCount: number;
  totalRevenue: Amount;
  itemsSold: number;
  averageOrderValue: Amount;
};

async function getPeriodMetrics(start: Date | null, end: Date): Promise<PeriodMetrics> {
  const dateFilter = start ? gte(orders.createdAt, start) : undefined;
  const endFilter = lt(orders.createdAt, end);
  const rangeFilter = dateFilter ? and(dateFilter, endFilter) : endFilter;

  // totalOrders and paid-order count/revenue used to be two separate
  // queries against the same orders/rangeFilter  -  collapsed into one via
  // conditional aggregation (same "count(*) filter (where ...)" pattern as
  // the stock query below) since they're both scans of the same row set,
  // just narrowed by a status check. See lib/db/index.ts's max:10 pool
  // comment: every query removed from this fan-out is one less connection
  // this endpoint competes for against the rest of the site's traffic.
  const [[orderRow], [itemsRow]] = await Promise.all([
    db
      .select({
        value: count(),
        paid: sql<number>`count(*) filter (where ${inArray(orders.status, PAID_STATUSES)})::int`,
        // Rupiah and dollar orders together, each converted at its own day's rate.
        revenue: sql<number>`coalesce(sum(${worth.idr}) filter (where ${inArray(orders.status, PAID_STATUSES)}), 0)::float8`,
        revenueUsd: sql<number | null>`(sum(${worth.usd}) filter (where ${inArray(orders.status, PAID_STATUSES)}))::float8`
      })
      .from(orders)
      .where(rangeFilter),
    db
      .select({value: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`})
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(and(rangeFilter, inArray(orders.status, PAID_STATUSES)))
  ]);

  const paidOrdersCount = orderRow.paid;
  const totalRevenue = amount(orderRow.revenue, orderRow.revenueUsd);

  return {
    totalOrders: orderRow.value,
    paidOrdersCount,
    totalRevenue,
    itemsSold: itemsRow.value,
    averageOrderValue: paidOrdersCount > 0 ? {idr: Math.round(totalRevenue.idr / paidOrdersCount), usd: totalRevenue.usd === null ? null : totalRevenue.usd / paidOrdersCount} : {idr: 0, usd: 0}
  };
}

export type DashboardStats = {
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
  heroCardCount: number;
  ordersAwaitingTransfer: number;
  customerCount: number;
  lowStockCount: number | null;
  outOfStockCount: number | null;
};

export async function getDashboardStats(range: DateRangeKey): Promise<DashboardStats> {
  // Cached briefly per range: this fans out ~9 queries across several
  // helper functions (see the pool-ceiling comment below), so repeat loads
  // of the same range within the window  -  switching admin tabs and coming
  // back, a second admin device, a page refresh  -  return instantly instead
  // of re-running the whole pipeline and re-competing for the same
  // connection pool every single time.
  return withTtlCache(`dashboard-stats:${range}`, 15_000, () => computeDashboardStats(range));
}

async function computeDashboardStats(range: DateRangeKey): Promise<DashboardStats> {
  const resolved = resolveDateRange(range);

  const [current, previous, [productsRow], [heroRow], [awaitingRow], customerCount, [stockRow]] = await Promise.all([
    getPeriodMetrics(resolved.start, resolved.end),
    resolved.previousStart
      ? getPeriodMetrics(resolved.previousStart, resolved.previousEnd!)
      : Promise.resolve(null),
    // total + active used to be two separate full-table counts on the same
    // products table  -  same collapsing rationale as getPeriodMetrics above.
    db
      .select({
        total: count(),
        active: sql<number>`count(*) filter (where ${products.isActive} = true)::int`
      })
      .from(products),
    db.select({value: count()}).from(heroCards),
    db.select({value: count()}).from(orders).where(eq(orders.status, "pending_transfer")),
    getCustomerCount(),
    db
      .select({
        tracked: count(),
        outOfStock: sql<number>`count(*) filter (where ${products.stock} = 0)::int`,
        lowStock: sql<number>`count(*) filter (where ${products.stock} > 0 and ${products.stock} <= ${LOW_STOCK_THRESHOLD})::int`
      })
      .from(products)
      .where(isNotNull(products.stock))
  ]);

  const totalProducts = productsRow.total;
  const activeProducts = productsRow.active;

  return {
    range,
    totalRevenue: current.totalRevenue,
    totalRevenuePrevious: previous ? previous.totalRevenue : null,
    totalOrders: current.totalOrders,
    totalOrdersPrevious: previous ? previous.totalOrders : null,
    itemsSold: current.itemsSold,
    averageOrderValue: current.averageOrderValue,
    averageOrderValuePrevious: previous ? previous.averageOrderValue : null,
    totalProducts,
    activeProducts,
    hiddenProducts: totalProducts - activeProducts,
    heroCardCount: heroRow.value,
    ordersAwaitingTransfer: awaitingRow.value,
    customerCount,
    lowStockCount: stockRow.tracked > 0 ? stockRow.lowStock : null,
    outOfStockCount: stockRow.tracked > 0 ? stockRow.outOfStock : null
  };
}

export type SalesSeriesPoint = {date: string; revenue: Amount; orders: number; itemsSold: number};

// Granularity follows the range: short windows (today/7d/month) are grouped
// by day, longer ones (year/all) by month  -  a year of daily points would be
// an unreadable comb of bars, and a week of monthly points would be a
// single dot.
function granularityFor(range: DateRangeKey): "day" | "month" {
  return range === "year" || range === "all" ? "month" : "day";
}

export async function getSalesSeries(range: DateRangeKey): Promise<SalesSeriesPoint[]> {
  const resolved = resolveDateRange(range);
  const granularity = granularityFor(range);
  const bucket = granularity === "day" ? sql`to_char(${orders.createdAt}, 'YYYY-MM-DD')` : sql`to_char(${orders.createdAt}, 'YYYY-MM')`;

  const dateFilter = resolved.start ? gte(orders.createdAt, resolved.start) : undefined;
  const endFilter = lt(orders.createdAt, resolved.end);
  const rangeFilter = dateFilter ? and(dateFilter, endFilter) : endFilter;

  const rows = await db
    .select({
      date: sql<string>`${bucket}`,
      revenue: sql<number>`coalesce(sum(${worth.idr}), 0)::float8`,
      revenueUsd: sql<number | null>`sum(${worth.usd})::float8`,
      orders: count(),
      // Counted in a query of its own: joining the lines would add an order's total once per line.
      itemsSold: sql<number>`coalesce(sum((select sum(i.quantity) from order_items i where i.order_id = orders.id)), 0)::int`
    })
    .from(orders)
    .where(and(rangeFilter, inArray(orders.status, PAID_STATUSES)))
    .groupBy(sql`${bucket}`)
    .orderBy(sql`${bucket}`);

  return rows.map(({revenue, revenueUsd, ...row}) => ({...row, revenue: amount(revenue, revenueUsd)}));
}

export type RecentOrder = {
  id: string;
  orderRef: string;
  customerName: string | null;
  customerEmail: string | null;
  totalIdr: number;
  currency: string;
  totalUsdCents: number | null;
  // Rupiah for one dollar on the day it was placed.
  rate: number | null;
  status: string;
  createdAt: string;
};

export async function getRecentOrders(limit = 5): Promise<RecentOrder[]> {
  const rows = await db
    .select({
      id: orders.id,
      orderRef: orders.orderRef,
      customerName: users.name,
      customerEmail: users.email,
      totalIdr: orders.totalIdr,
      currency: orders.currency,
      totalUsdCents: orders.totalUsdCents,
      rate: rateAt(orders.createdAt),
      status: orders.status,
      createdAt: orders.createdAt
    })
    .from(orders)
    .leftJoin(users, eq(orders.userId, users.id))
    .orderBy(desc(orders.createdAt))
    .limit(limit);

  return rows.map((row) => ({...row, createdAt: row.createdAt.toISOString()}));
}

export type BestSellingProduct = {slug: string; name: string; unitsSold: number; revenue: Amount};

// Deliberately all-time (not scoped to the dashboard's selected date range)
// and gated behind a minimum sample size  -  "best selling" out of 1-2 real
// orders isn't a ranking, it's noise dressed up as signal. Returns null
// below that floor so the UI shows an honest "not enough data" state
// instead of a fake leaderboard.
const MIN_PAID_ORDERS_FOR_BEST_SELLERS = 3;

export async function getBestSellingProducts(limit = 5): Promise<BestSellingProduct[] | null> {
  const [[paidOrderCountRow]] = await Promise.all([
    db.select({value: count()}).from(orders).where(inArray(orders.status, PAID_STATUSES))
  ]);

  if (paidOrderCountRow.value < MIN_PAID_ORDERS_FOR_BEST_SELLERS) {
    return null;
  }

  const rows = await db
    .select({
      slug: orderItems.productSlug,
      name: orderItems.productName,
      unitsSold: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`,
      revenue: sql<number>`coalesce(sum(${orderItems.quantity} * ${lineWorth.idr}), 0)::float8`,
      revenueUsd: sql<number | null>`sum(${orderItems.quantity} * ${lineWorth.usd})::float8`
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(inArray(orders.status, PAID_STATUSES))
    .groupBy(orderItems.productSlug, orderItems.productName)
    .orderBy(desc(sql`sum(${orderItems.quantity})`))
    .limit(limit);

  return rows.map(({revenue, revenueUsd, ...row}) => ({...row, revenue: amount(revenue, revenueUsd)}));
}
