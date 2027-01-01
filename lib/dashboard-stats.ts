import {count, desc, eq, isNotNull, sql} from "drizzle-orm";
import {db, heroCards, orders, products, users} from "@/lib/db";
import {getCustomerCount} from "@/lib/customers";
import type {Amount} from "@/lib/format";
import {inBoth, rateAt} from "@/lib/rates";
import {jakartaDate} from "@/lib/sale-shared";
import {addSums, noSum, salesPoints, salesSpan, type SalesPeriod, type SalesPoint, type SalesSide, type SalesSum, type Span} from "@/lib/sales-periods";
import {withTtlCache} from "@/lib/ttl-cache";

// A product only counts toward stock KPIs once it's opted into tracking
// (stock IS NOT NULL)  -  most of the catalogue hasn't yet, so these stay
// null (rendered as "Not tracked") until at least one product has a real
// count, rather than showing a hollow zero that reads as "fully stocked."
const LOW_STOCK_THRESHOLD = 5;

// Every sale is in one table, whatever it was sold through: the website, directly, or a stockist
// (lib/sales.ts). Revenue is what Natlovers earns: the full total, or for a consignment sale the
// Natlovers share. Each sale is converted at the rate of its own day. Voided sales never count.
const rate = {currency: sql`s.currency`, rate: sql`idr_per_usd(s.sold_on)`};
const earned = inBoth({...rate, idr: sql`coalesce(s.payout_idr, s.total_idr)`, usdCents: sql`s.total_usd_cents`});
const lineEarned = inBoth({...rate, idr: sql`coalesce(i.payout_idr, i.price_idr * i.quantity)`, usdCents: sql`(i.price_usd_cents * i.quantity)`});
const amount = (idr: number, usd: number | null): Amount => ({idr, usd: usd ?? (idr ? null : 0)});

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

type DayRow = {day: string; side: SalesSide; sum: SalesSum};

async function salesByDay(span: Span | null): Promise<DayRow[]> {
  const rows = await db.execute<{day: string; side: SalesSide; idr: number; usd: number | null; orders: number; items: number}>(sql`
    select to_char(s.sold_on, 'YYYY-MM-DD') as day, case when s.channel in ('consignment', 'beli_putus') then 'stockist' else 'retail' end as side,
      sum(${earned.idr})::float8 as idr, case when count(*) = count(${earned.usd}) then sum(${earned.usd})::float8 end as usd, count(*)::int as orders,
      coalesce(sum((select sum(i.quantity) from sale_items i where i.sale_id = s.id)), 0)::int as items
    from sales s
    where s.status = 'confirmed' ${span ? sql`and s.sold_on between ${span.from} and ${span.to}` : sql``}
    group by 1, 2`);
  return [...rows].map((row) => ({day: row.day, side: row.side, sum: {revenue: amount(row.idr, row.usd), orders: row.orders, itemsSold: row.items}}));
}

const totalOf = (rows: DayRow[]) => rows.reduce((sum, row) => addSums(sum, row.sum), noSum());
const average = ({revenue, orders: number}: SalesSum): Amount =>
  number > 0 ? {idr: Math.round(revenue.idr / number), usd: revenue.usd === null ? null : revenue.usd / number} : {idr: 0, usd: 0};

export type DashboardStats = {
  range: SalesPeriod;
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
  salesSeries: SalesPoint[];
};

export async function getDashboardStats(range: SalesPeriod): Promise<DashboardStats> {
  // Cached briefly per range: this fans out ~9 queries across several
  // helper functions (see the pool-ceiling comment below), so repeat loads
  // of the same range within the window  -  switching admin tabs and coming
  // back, a second admin device, a page refresh  -  return instantly instead
  // of re-running the whole pipeline and re-competing for the same
  // connection pool every single time.
  return withTtlCache(`dashboard-stats:${range}`, 5_000, () => computeDashboardStats(range));
}

async function computeDashboardStats(range: SalesPeriod): Promise<DashboardStats> {
  const today = jakartaDate();
  const span = salesSpan(range, today);

  const [rows, previousRows, [productsRow], [heroRow], [awaitingRow], customerCount, [stockRow]] = await Promise.all([
    salesByDay(span.now),
    span.before ? salesByDay(span.before) : null,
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

  const current = totalOf(rows);
  const previous = previousRows && totalOf(previousRows);
  const totalProducts = productsRow.total;
  const activeProducts = productsRow.active;

  return {
    range,
    totalRevenue: current.revenue,
    totalRevenuePrevious: previous ? previous.revenue : null,
    totalOrders: current.orders,
    totalOrdersPrevious: previous ? previous.orders : null,
    itemsSold: current.itemsSold,
    averageOrderValue: average(current),
    averageOrderValuePrevious: previous ? average(previous) : null,
    totalProducts,
    activeProducts,
    hiddenProducts: totalProducts - activeProducts,
    heroCardCount: heroRow.value,
    ordersAwaitingTransfer: awaitingRow.value,
    customerCount,
    lowStockCount: stockRow.tracked > 0 ? stockRow.lowStock : null,
    outOfStockCount: stockRow.tracked > 0 ? stockRow.outOfStock : null,
    salesSeries: salesPoints(rows, span.now, today)
  };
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

// All-time, through every channel, and only once there are enough sales for a ranking to mean something.
const MIN_SALES_FOR_BEST_SELLERS = 3;

export async function getBestSellingProducts(limit = 5): Promise<BestSellingProduct[] | null> {
  const rows = await db.execute<{key: string; name: string; units: number; idr: number; usd: number | null; total: number}>(sql`
    select coalesce(sp.product_slug, i.product_slug, i.stockist_product_id, i.product_name) as key, max(coalesce(p.name, sp.name, i.product_name)) as name, sum(i.quantity)::int as units,
      sum(${lineEarned.idr})::float8 as idr, sum(${lineEarned.usd})::float8 as usd, (select count(*)::int from sales where status = 'confirmed') as total
    from sale_items i join sales s on s.id = i.sale_id
      left join stockist_products sp on sp.id = i.stockist_product_id
      left join products p on p.slug = coalesce(sp.product_slug, i.product_slug)
    where s.status = 'confirmed'
    group by 1 order by units desc, idr desc, name limit ${limit}`);
  const list = [...rows];
  if ((list[0]?.total ?? 0) < MIN_SALES_FOR_BEST_SELLERS) return null;
  return list.map((row) => ({slug: row.key, name: row.name, unitsSold: row.units, revenue: amount(row.idr, row.usd)}));
}
