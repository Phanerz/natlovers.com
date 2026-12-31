import {and, asc, count, desc, eq, gte, ilike, isNotNull, isNull, lte, ne, or, sql, type SQL} from "drizzle-orm";
import {db, locations, products, saleItems, sales, stockistBills, stockistComments, stockistDeliveries, stockistDeliveryItems, stockistFiles, stockistProducts, stockists} from "@/lib/db";
import {jakartaDate} from "@/lib/sale-shared";
import {PAGE_SIZE, parseDay, type DeliveryKind} from "./shared";
import {stockMoves} from "./write";

// Everything the stockist portal shows. Lists are filtered, added up and cut into pages by the
// database, so a page stays quick however many years of sales there are.

export type Params = Record<string, string | string[] | undefined>;
export const one = (params: Params, name: string): string => {
  const value = params[name];
  return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 200) ?? "";
};
const pageOf = (params: Params) => Math.min(100_000, Math.max(1, Math.floor(Number(one(params, "page"))) || 1));
// Every word typed must be found somewhere.
const search = (text: string, columns: Parameters<typeof ilike>[0][]): SQL | undefined =>
  and(...text.split(/\s+/).filter(Boolean).slice(0, 8).map((word) => or(...columns.map((column) => ilike(column, `%${word.replace(/[\\%_]/g, "\\$&")}%`)))));

export type Page<T> = {rows: T[]; total: number; page: number};

// ---- Stockists and products ----

export const listStockists = () => db.select().from(stockists).orderBy(asc(stockists.name));
export const stockistOptions = () =>
  db
    .select({id: stockists.id, name: stockists.name, groupName: stockists.groupName, dealType: stockists.dealType, sharePct: stockists.sharePct, taxPct: stockists.taxPct, isActive: stockists.isActive})
    .from(stockists)
    .orderBy(asc(stockists.name));
export type StockistOption = Awaited<ReturnType<typeof stockistOptions>>[number];

export async function getStockist(id: string) {
  const [row] = await db.select().from(stockists).where(eq(stockists.id, id));
  return row ?? null;
}

export async function searchStockists(params: Params) {
  const state = one(params, "state") || "active";
  const where = and(
    state === "all" ? undefined : eq(stockists.isActive, state !== "archived"),
    search(one(params, "q"), [stockists.name, stockists.address, stockists.groupName])
  );
  const [rows, stock] = await Promise.all([
    db.select().from(stockists).where(where).orderBy(asc(stockists.name)),
    db.execute<{stockist_id: string; pieces: number}>(sql`select stockist_id, sum(moved)::int as pieces from ${stockMoves} moves group by stockist_id`)
  ]);
  const held = new Map([...stock].map((row) => [row.stockist_id, row.pieces]));
  return rows.map((row) => ({...row, pieces: held.get(row.id) ?? 0}));
}

export type StockRow = {productId: string; code: string; name: string; onHand: number; retailPriceIdr: number};
export async function getStock(stockistId: string): Promise<StockRow[]> {
  const rows = await db.execute<{id: string; code: string; name: string; on_hand: number; retail: number}>(sql`
    select p.id, p.code, p.name, sum(moves.moved)::int as on_hand, p.retail_price_idr as retail
    from ${stockMoves} moves join stockist_products p on p.id = moves.product_id
    where moves.stockist_id = ${stockistId} group by p.id having sum(moves.moved) <> 0 order by p.name`);
  return [...rows].map((row) => ({productId: row.id, code: row.code, name: row.name, onHand: row.on_hand, retailPriceIdr: row.retail}));
}

// Every stockist's stock, for the sale and return forms.
export async function getAllStock(): Promise<Record<string, Record<string, number>>> {
  const rows = await db.execute<{stockist_id: string; product_id: string; on_hand: number}>(
    sql`select stockist_id, product_id, sum(moved)::int as on_hand from ${stockMoves} moves group by 1, 2 having sum(moved) > 0`
  );
  const result: Record<string, Record<string, number>> = {};
  for (const row of rows) (result[row.stockist_id] ??= {})[row.product_id] = row.on_hand;
  return result;
}

export const productOptions = () =>
  db
    .select({id: stockistProducts.id, code: stockistProducts.code, name: stockistProducts.name, retailPriceIdr: stockistProducts.retailPriceIdr, vendorPriceIdr: stockistProducts.vendorPriceIdr, isActive: stockistProducts.isActive})
    .from(stockistProducts)
    .where(eq(stockistProducts.status, "validated"))
    .orderBy(asc(stockistProducts.name));
export type ProductOption = Awaited<ReturnType<typeof productOptions>>[number];

export async function searchProducts(params: Params): Promise<Page<typeof stockistProducts.$inferSelect>> {
  const state = one(params, "state") || "active";
  const where = and(
    state === "archived" ? eq(stockistProducts.isActive, false) : eq(stockistProducts.isActive, true),
    state === "draft" || state === "validated" ? eq(stockistProducts.status, state) : undefined,
    search(one(params, "q"), [stockistProducts.name, stockistProducts.code, stockistProducts.variant])
  );
  const sort = {code: asc(stockistProducts.code), price: desc(stockistProducts.retailPriceIdr), newest: desc(stockistProducts.createdAt)}[one(params, "sort")] ?? asc(stockistProducts.name);
  const page = pageOf(params);
  const [rows, [{value}]] = await Promise.all([
    db.select().from(stockistProducts).where(where).orderBy(sort, asc(stockistProducts.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({value: count()}).from(stockistProducts).where(where)
  ]);
  return {rows, total: value, page};
}

export async function getProduct(id: string) {
  const [[row], stock] = await Promise.all([
    db.select().from(stockistProducts).where(eq(stockistProducts.id, id)),
    db.execute<{id: string; name: string; on_hand: number}>(sql`
      select s.id, s.name, sum(moves.moved)::int as on_hand from ${stockMoves} moves join stockists s on s.id = moves.stockist_id
      where moves.product_id = ${id} group by s.id having sum(moves.moved) <> 0 order by s.name`)
  ]);
  return row ? {...row, stock: [...stock].map((item) => ({stockistId: item.id, stockistName: item.name, onHand: item.on_hand}))} : null;
}

export const catalogueOptions = () => db.select({slug: products.slug, name: products.name}).from(products).orderBy(asc(products.name));

// ---- Deliveries and returns ----

export async function searchDeliveries(kind: DeliveryKind, params: Params) {
  const state = one(params, "state");
  const stockistId = one(params, "stockist");
  const where = and(
    eq(stockistDeliveries.kind, kind),
    state === "draft" || state === "validated" ? eq(stockistDeliveries.status, state) : undefined,
    stockistId ? eq(stockistDeliveries.stockistId, stockistId) : undefined,
    search(one(params, "q"), [stockistDeliveries.reference, stockistDeliveries.internalReference, stockists.name])
  );
  const sort = {location: asc(stockists.name), internal: asc(stockistDeliveries.internalReference), reference: asc(stockistDeliveries.reference)}[one(params, "sort")] ?? desc(stockistDeliveries.deliveredOn);
  const page = pageOf(params);
  const [rows, [{value}]] = await Promise.all([
    db
      .select({
        id: stockistDeliveries.id, reference: stockistDeliveries.reference, internalReference: stockistDeliveries.internalReference, deliveredOn: stockistDeliveries.deliveredOn,
        dealType: stockistDeliveries.dealType, status: stockistDeliveries.status, stockistName: stockists.name,
        pieces: sql<number>`(select coalesce(sum(coalesce(i.received, i.quantity)), 0)::int from stockist_delivery_items i where i.delivery_id = ${stockistDeliveries.id})`
      })
      .from(stockistDeliveries)
      .innerJoin(stockists, eq(stockists.id, stockistDeliveries.stockistId))
      .where(where)
      .orderBy(sort, desc(stockistDeliveries.reference))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({value: count()}).from(stockistDeliveries).innerJoin(stockists, eq(stockists.id, stockistDeliveries.stockistId)).where(where)
  ]);
  return {rows, total: value, page};
}

export async function getDelivery(id: string) {
  const [row] = await db
    .select({delivery: stockistDeliveries, stockist: stockists, saleSerial: sales.serial, saleStatus: sales.status})
    .from(stockistDeliveries)
    .innerJoin(stockists, eq(stockists.id, stockistDeliveries.stockistId))
    .leftJoin(sales, eq(sales.id, stockistDeliveries.saleId))
    .where(eq(stockistDeliveries.id, id));
  if (!row) return null;
  const [items, stock] = await Promise.all([
    db
      .select({
        id: stockistDeliveryItems.id, productId: stockistDeliveryItems.productId, quantity: stockistDeliveryItems.quantity, received: stockistDeliveryItems.received,
        unitPriceIdr: stockistDeliveryItems.unitPriceIdr, code: stockistProducts.code, name: stockistProducts.name, variant: stockistProducts.variant
      })
      .from(stockistDeliveryItems)
      .innerJoin(stockistProducts, eq(stockistProducts.id, stockistDeliveryItems.productId))
      .where(eq(stockistDeliveryItems.deliveryId, id))
      .orderBy(asc(stockistDeliveryItems.position)),
    getStock(row.stockist.id)
  ]);
  const onHand = new Map(stock.map((item) => [item.productId, item.onHand]));
  return {...row.delivery, stockist: row.stockist, saleSerial: row.saleSerial, saleStatus: row.saleStatus, items: items.map((item) => ({...item, onHand: onHand.get(item.productId) ?? 0}))};
}

// ---- Sales report ----

export function salesPeriod(params: Params): {from: string; to: string} {
  const today = jakartaDate();
  const from = parseDay(one(params, "from")) ?? `${today.slice(0, 7)}-01`;
  const to = parseDay(one(params, "to")) ?? today;
  return from <= to ? {from, to} : {from: to, to: from};
}

const lineNet = sql<number>`coalesce(${saleItems.netIdr}, ${saleItems.priceIdr} * ${saleItems.quantity})`;
const linePayout = sql<number>`coalesce(${saleItems.payoutIdr}, ${saleItems.priceIdr} * ${saleItems.quantity})`;

function salesWhere(params: Params) {
  const {from, to} = salesPeriod(params);
  const channel = one(params, "channel");
  const group = one(params, "group");
  const stockistId = one(params, "stockist");
  return and(
    isNotNull(sales.stockistId),
    eq(sales.status, one(params, "state") === "void" ? "void" : "confirmed"),
    gte(sales.soldOn, from),
    lte(sales.soldOn, to),
    channel === "consignment" || channel === "beli_putus" ? eq(sales.channel, channel) : undefined,
    group ? eq(stockists.groupName, group) : undefined,
    stockistId ? eq(sales.stockistId, stockistId) : undefined,
    search(one(params, "q"), [saleItems.productName, saleItems.sku, sales.referenceNumber, stockists.name])
  );
}

const lineColumns = {
  id: saleItems.id, saleId: sales.id, serial: sales.serial, soldOn: sales.soldOn, orderNumber: sales.referenceNumber, sku: saleItems.sku, productName: saleItems.productName, stockistName: stockists.name,
  channel: sales.channel, status: sales.status, source: sales.source, billId: sales.billId, billNumber: stockistBills.number, quantity: saleItems.quantity, priceIdr: saleItems.priceIdr,
  taxPct: saleItems.taxPct, discPct: saleItems.discPct, fixDiscIdr: saleItems.fixDiscIdr, partnerDiscPct: saleItems.partnerDiscPct, sharePct: saleItems.sharePct,
  shareIdr: saleItems.shareIdr, partnerDiscIdr: saleItems.partnerDiscIdr, netIdr: lineNet, payoutIdr: linePayout
};
const salesLines = (where: SQL | undefined) =>
  db
    .select(lineColumns)
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .innerJoin(stockists, eq(stockists.id, sales.stockistId))
    .leftJoin(stockistBills, eq(stockistBills.id, sales.billId))
    .where(where)
    .orderBy(desc(sales.soldOn), desc(sales.createdAt), asc(sales.id), asc(saleItems.position));
export type SalesLine = Awaited<ReturnType<typeof salesLines>>[number];

export async function searchSales(params: Params) {
  const where = salesWhere(params);
  const page = pageOf(params);
  const [rows, [totals]] = await Promise.all([
    salesLines(where).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db
      .select({
        lines: count(), orders: sql<number>`count(distinct ${sales.id})::int`, pieces: sql<number>`coalesce(sum(${saleItems.quantity}), 0)::int`,
        gross: sql<number>`coalesce(sum(${saleItems.priceIdr}::bigint * ${saleItems.quantity}), 0)::float8`, net: sql<number>`coalesce(sum(${lineNet}), 0)::float8`,
        share: sql<number>`coalesce(sum(coalesce(${saleItems.shareIdr}, ${saleItems.priceIdr} * ${saleItems.quantity})), 0)::float8`,
        partnerDisc: sql<number>`coalesce(sum(${saleItems.partnerDiscIdr}), 0)::float8`, payout: sql<number>`coalesce(sum(${linePayout}), 0)::float8`
      })
      .from(saleItems)
      .innerJoin(sales, eq(sales.id, saleItems.saleId))
      .innerJoin(stockists, eq(stockists.id, sales.stockistId))
      .where(where)
  ]);
  return {rows, total: totals.lines, totals, page, ...salesPeriod(params)};
}

export const allSalesLines = (params: Params) => salesLines(salesWhere(params)).limit(50_000);

// ---- Bills ----

export async function searchBills(params: Params) {
  const state = one(params, "state");
  const from = parseDay(one(params, "from"));
  const to = parseDay(one(params, "to"));
  const stockistId = one(params, "stockist");
  const where = and(
    state === "draft" || state === "posted" || state === "cancelled" ? eq(stockistBills.status, state) : undefined,
    state === "open" ? and(ne(stockistBills.status, "cancelled"), isNull(stockistBills.paidOn)) : undefined,
    state === "paid" ? isNotNull(stockistBills.paidOn) : undefined,
    from ? gte(stockistBills.billDate, from) : undefined,
    to ? lte(stockistBills.billDate, to) : undefined,
    stockistId ? eq(stockistBills.stockistId, stockistId) : undefined,
    search(one(params, "q"), [stockistBills.number, stockistBills.reference])
  );
  const page = pageOf(params);
  const [rows, [totals]] = await Promise.all([
    db.select().from(stockistBills).where(where).orderBy(desc(stockistBills.billDate), desc(stockistBills.number)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({value: count(), amount: sql<number>`coalesce(sum(${stockistBills.amountIdr}) filter (where ${stockistBills.status} <> 'cancelled'), 0)::float8`}).from(stockistBills).where(where)
  ]);
  return {rows, total: totals.value, amount: totals.amount, page};
}

// Months with sales that are not on a bill yet.
export async function unbilledMonths() {
  const month = sql<string>`to_char(${sales.soldOn}, 'YYYY-MM')`;
  return db
    .select({stockistId: stockists.id, stockistName: stockists.name, month, sales: count(), amount: sql<number>`sum(coalesce(${sales.payoutIdr}, ${sales.totalIdr}))::float8`})
    .from(sales)
    .innerJoin(stockists, eq(stockists.id, sales.stockistId))
    .where(and(eq(sales.status, "confirmed"), ne(sales.source, "import"), isNull(sales.billId)))
    .groupBy(stockists.id, stockists.name, month)
    .orderBy(asc(month), asc(stockists.name));
}

export async function getBill(id: string) {
  const [row] = await db.select({bill: stockistBills, stockist: stockists}).from(stockistBills).innerJoin(stockists, eq(stockists.id, stockistBills.stockistId)).where(eq(stockistBills.id, id));
  if (!row) return null;
  const [lines, [studio]] = await Promise.all([
    salesLines(eq(sales.billId, id)),
    db.select().from(locations).where(eq(locations.type, "main_studio")).limit(1)
  ]);
  return {...row.bill, stockist: row.stockist, lines: lines.reverse(), studioAddress: studio ? [studio.addressLine1, studio.addressLine2].filter(Boolean).join(", ") : null};
}

// ---- Notes and files ----

export const getComments = (subject: string, subjectId: string) =>
  db.select().from(stockistComments).where(and(eq(stockistComments.subject, subject), eq(stockistComments.subjectId, subjectId))).orderBy(asc(stockistComments.createdAt));

const fileColumns = {
  id: stockistFiles.id, fileName: stockistFiles.fileName, contentType: stockistFiles.contentType, sizeBytes: stockistFiles.sizeBytes, uploadedByEmail: stockistFiles.uploadedByEmail,
  createdAt: stockistFiles.createdAt, stockistName: stockists.name, deliveryId: stockistFiles.deliveryId, billId: stockistFiles.billId
};
const files = (where: SQL | undefined) => db.select(fileColumns).from(stockistFiles).leftJoin(stockists, eq(stockists.id, stockistFiles.stockistId)).where(where).orderBy(desc(stockistFiles.createdAt));
export type FileRow = Awaited<ReturnType<typeof files>>[number];
export const getFilesFor = (kind: "delivery" | "bill", id: string) => files(eq(kind === "bill" ? stockistFiles.billId : stockistFiles.deliveryId, id));

function filesWhere(params: Params) {
  const from = parseDay(one(params, "from"));
  const to = parseDay(one(params, "to"));
  // Dates are days in Jakarta; the times are kept in UTC.
  const day = sql`(${stockistFiles.createdAt} + interval '7 hours')::date`;
  return and(from ? sql`${day} >= ${from}` : undefined, to ? sql`${day} <= ${to}` : undefined, search(one(params, "q"), [stockistFiles.fileName, stockists.name]));
}
export async function searchFiles(params: Params): Promise<Page<FileRow>> {
  const page = pageOf(params);
  const [rows, [{value}]] = await Promise.all([
    files(filesWhere(params)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({value: count()}).from(stockistFiles).leftJoin(stockists, eq(stockists.id, stockistFiles.stockistId)).where(filesWhere(params))
  ]);
  return {rows, total: value, page};
}
export const allFiles = (params: Params) => files(filesWhere(params)).limit(50_000);

export async function getFile(id: string) {
  const [row] = await db.select().from(stockistFiles).where(eq(stockistFiles.id, id));
  return row ?? null;
}

// ---- Year on year, every channel ----

export type YearCell = {sales: number; earned: number; pieces: number};
const empty = (): YearCell => ({sales: 0, earned: 0, pieces: 0});
const add = (a: YearCell, b: YearCell): YearCell => ({sales: a.sales + b.sales, earned: a.earned + b.earned, pieces: a.pieces + b.pieces});

// The chosen year beside the one before it. While a year is still running, "before" stops at the
// same day last year, so half a year is never measured against a full one.
export async function getOverview(yearParam: string) {
  const today = jakartaDate();
  const thisYear = Number(today.slice(0, 4));
  const year = /^\d{4}$/.test(yearParam) && Number(yearParam) >= 2000 && Number(yearParam) <= thisYear ? Number(yearParam) : thisYear;
  const running = year === thisYear;
  const cutoff = today.slice(5);
  const [rows, years, waiting, drafts, [bills]] = await Promise.all([
    db.execute<{y: number; m: number; channel: string; stockist: string | null; grp: string | null; counted: boolean; total: number; earned: number; pieces: number}>(sql`
      select extract(year from s.sold_on)::int as y, extract(month from s.sold_on)::int as m, s.channel, coalesce(st.name, s.location_name) as stockist, st.group_name as grp,
        ${running ? sql`to_char(s.sold_on, 'MM-DD') <= ${cutoff}` : sql`true`} as counted,
        sum(s.total_idr)::float8 as total, sum(coalesce(s.payout_idr, s.total_idr))::float8 as earned, coalesce(sum(i.pieces), 0)::int as pieces
      from sales s left join stockists st on st.id = s.stockist_id
        left join (select sale_id, sum(quantity) as pieces from sale_items group by sale_id) i on i.sale_id = s.id
      where s.status = 'confirmed' and s.sold_on >= ${`${year - 1}-01-01`} and s.sold_on < ${`${year + 1}-01-01`}
      group by 1, 2, 3, 4, 5, 6`),
    db.execute<{y: number}>(sql`select distinct extract(year from sold_on)::int as y from sales where status = 'confirmed' order by 1 desc`),
    unbilledMonths(),
    db.select({kind: stockistDeliveries.kind, value: count()}).from(stockistDeliveries).where(eq(stockistDeliveries.status, "draft")).groupBy(stockistDeliveries.kind),
    db.select({value: count(), amount: sql<number>`coalesce(sum(${stockistBills.amountIdr}), 0)::float8`}).from(stockistBills).where(and(eq(stockistBills.status, "posted"), isNull(stockistBills.paidOn)))
  ]);

  const months = Array.from({length: 12}, () => ({now: empty(), before: empty()}));
  const total = {now: empty(), before: empty()};
  const channels = new Map<string, {now: YearCell; before: YearCell}>();
  const places = new Map<string, {name: string; group: string | null; now: YearCell; before: YearCell}>();
  for (const row of rows) {
    const cell = {sales: row.total, earned: row.earned, pieces: row.pieces};
    const side = row.y === year ? "now" : "before";
    // The chart shows last year's whole months; the comparisons only what falls before today's date.
    months[row.m - 1][side] = add(months[row.m - 1][side], cell);
    if (side === "before" && !row.counted) continue;
    total[side] = add(total[side], cell);
    const channel = channels.get(row.channel) ?? {now: empty(), before: empty()};
    channel[side] = add(channel[side], cell);
    channels.set(row.channel, channel);
    if (row.stockist && (row.channel === "consignment" || row.channel === "beli_putus")) {
      const place = places.get(row.stockist) ?? {name: row.stockist, group: row.grp, now: empty(), before: empty()};
      place[side] = add(place[side], cell);
      places.set(row.stockist, place);
    }
  }
  return {
    year, running, cutoff: today, months, total,
    channels: ["consignment", "beli_putus", "direct", "website"].map((channel) => ({channel, ...(channels.get(channel) ?? {now: empty(), before: empty()})})),
    places: [...places.values()].sort((a, b) => b.now.earned - a.now.earned || b.before.earned - a.before.earned),
    years: [...new Set([thisYear, year, ...[...years].map((row) => row.y)])].sort((a, b) => b - a),
    unbilled: {months: waiting.length, amount: waiting.reduce((sum, row) => sum + row.amount, 0)},
    unpaid: {bills: bills.value, amount: bills.amount},
    drafts: {delivery: drafts.find((row) => row.kind === "delivery")?.value ?? 0, return: drafts.find((row) => row.kind === "return")?.value ?? 0}
  };
}
export type Overview = Awaited<ReturnType<typeof getOverview>>;
