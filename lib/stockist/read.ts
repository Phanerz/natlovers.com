import {and, asc, count, desc, eq, gte, ilike, isNotNull, isNull, lte, or, sql, type SQL} from "drizzle-orm";
import {db, locations, products, saleItems, sales, stockistBills, stockistComments, stockistDeliveries, stockistDeliveryItems, stockistFiles, stockistFolders, stockistProducts, stockists} from "@/lib/db";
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

export const stockistOptions = () =>
  db
    .select({id: stockists.id, name: stockists.name, groupName: stockists.groupName, dealType: stockists.dealType, sharePct: stockists.sharePct, taxPct: stockists.taxPct, isActive: stockists.isActive})
    .from(stockists)
    .orderBy(asc(stockists.name));
export type StockistOption = Awaited<ReturnType<typeof stockistOptions>>[number];

export async function getStockist(id: string) {
  const [row] = await db.select({stockist: stockists, place: {isActive: locations.isActive, latitude: locations.latitude, longitude: locations.longitude}}).from(stockists).leftJoin(locations, eq(locations.id, stockists.locationId)).where(eq(stockists.id, id));
  return row ? {...row.stockist, onMap: row.place?.isActive ?? false, latitude: row.place?.latitude ?? null, longitude: row.place?.longitude ?? null} : null;
}

// In the order they were dragged into, which is also the order on the Outlets page.
export async function searchStockists(params: Params) {
  const where = and(
    eq(stockists.isActive, one(params, "state") !== "archived"),
    search(one(params, "q"), [stockists.name, stockists.address, stockists.groupName])
  );
  const [rows, stock] = await Promise.all([
    db
      .select({
        id: stockists.id, name: stockists.name, groupName: stockists.groupName, address: stockists.address, dealType: stockists.dealType, sharePct: stockists.sharePct, isActive: stockists.isActive, onMap: locations.isActive,
        lastDelivery: sql<string | null>`(select max(d.delivered_on)::text from stockist_deliveries d where d.stockist_id = ${stockists.id} and d.kind = 'delivery' and d.status = 'validated')`
      })
      .from(stockists)
      .leftJoin(locations, eq(locations.id, stockists.locationId))
      .where(where)
      .orderBy(asc(stockists.displayOrder), asc(stockists.name)),
    db.execute<{stockist_id: string; pieces: number}>(sql`select stockist_id, sum(moved)::int as pieces from ${stockMoves} moves group by stockist_id`)
  ]);
  const held = new Map([...stock].map((row) => [row.stockist_id, row.pieces]));
  return rows.map((row) => ({...row, onMap: row.onMap ?? false, pieces: held.get(row.id) ?? 0}));
}
export type StockistRow = Awaited<ReturnType<typeof searchStockists>>[number];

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

// A product without photos of its own shows the one from the website.
const photo = sql<string | null>`coalesce(${stockistProducts.images}[1], ${products.images}[1])`;

export async function searchProducts(params: Params) {
  const state = one(params, "state");
  const where = and(
    eq(stockistProducts.isActive, state !== "archived"),
    state === "website" ? isNotNull(stockistProducts.productSlug) : undefined,
    state === "stockists" ? isNull(stockistProducts.productSlug) : undefined,
    search(one(params, "q"), [stockistProducts.name, stockistProducts.code, stockistProducts.variant])
  );
  const page = pageOf(params);
  const [rows, [{value}]] = await Promise.all([
    db.select({id: stockistProducts.id, code: stockistProducts.code, name: stockistProducts.name, variant: stockistProducts.variant, productSlug: stockistProducts.productSlug, retailPriceIdr: stockistProducts.retailPriceIdr, vendorPriceIdr: stockistProducts.vendorPriceIdr, photo}).from(stockistProducts).leftJoin(products, eq(products.slug, stockistProducts.productSlug)).where(where).orderBy(asc(stockistProducts.name), asc(stockistProducts.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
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
      .orderBy(desc(stockistDeliveries.deliveredOn), desc(stockistDeliveries.reference))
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
  const paid = one(params, "paid");
  const stockistId = one(params, "stockist");
  return and(
    isNotNull(sales.stockistId),
    eq(sales.status, "confirmed"),
    gte(sales.soldOn, from),
    lte(sales.soldOn, to),
    paid === "yes" || paid === "no" ? eq(sales.paid, paid === "yes") : undefined,
    stockistId ? eq(sales.stockistId, stockistId) : undefined,
    search(one(params, "q"), [saleItems.productName, saleItems.sku, sales.referenceNumber, stockists.name])
  );
}

const lineColumns = {
  id: saleItems.id, saleId: sales.id, serial: sales.serial, soldOn: sales.soldOn, orderNumber: sales.referenceNumber, sku: saleItems.sku, productName: saleItems.productName, stockistName: stockists.name,
  channel: sales.channel, status: sales.status, paid: sales.paid, paidOn: sales.paidOn, billId: sales.billId, billNumber: stockistBills.number, quantity: saleItems.quantity, priceIdr: saleItems.priceIdr,
  taxPct: saleItems.taxPct, discPct: saleItems.discPct, fixDiscIdr: saleItems.fixDiscIdr, partnerDiscPct: saleItems.partnerDiscPct, sharePct: saleItems.sharePct,
  shareIdr: saleItems.shareIdr, partnerDiscIdr: saleItems.partnerDiscIdr, netIdr: lineNet, payoutIdr: linePayout,
  photo: sql<string | null>`coalesce(${saleItems.imageUrl}, ${stockistProducts.images}[1], ${products.images}[1])`
};
const salesLines = (where: SQL | undefined) =>
  db
    .select(lineColumns)
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .innerJoin(stockists, eq(stockists.id, sales.stockistId))
    .leftJoin(stockistBills, eq(stockistBills.id, sales.billId))
    .leftJoin(stockistProducts, eq(stockistProducts.id, saleItems.stockistProductId))
    .leftJoin(products, eq(products.slug, stockistProducts.productSlug))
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
        unpaid: sql<number>`coalesce(sum(${linePayout}) filter (where not ${sales.paid}), 0)::float8`, payout: sql<number>`coalesce(sum(${linePayout}), 0)::float8`
      })
      .from(saleItems)
      .innerJoin(sales, eq(sales.id, saleItems.saleId))
      .innerJoin(stockists, eq(stockists.id, sales.stockistId))
      .where(where)
  ]);
  return {rows, total: totals.lines, totals, page, ...salesPeriod(params)};
}

export const allSalesLines = (params: Params) => salesLines(salesWhere(params)).limit(50_000);

// ---- Payments and bills ----

export type Payment = {id: string; stockistId: string; stockistName: string; month: string; billId: string | null; billNumber: string | null; sales: number; pieces: number; amount: number; owed: number; unpaid: number; paidOn: string | null; billable: boolean};

// What each stockist sold in each month, and whether the money for it has arrived. Past sales count
// too. Sales added after a month's bill was made are a line of their own.
export async function searchPayments(params: Params): Promise<Page<Payment> & {owed: number}> {
  const stockistId = one(params, "stockist");
  const paid = one(params, "paid");
  const page = pageOf(params);
  const rows = await db.execute<{stockist_id: string; name: string; month: string; bill_id: string | null; number: string | null; sales: number; pieces: number; amount: number; owed: number; unpaid: number; paid_on: string | null; billable: boolean; found: number; owed_in_all: number}>(sql`
    with months as (
      select s.stockist_id, st.name, to_char(s.sold_on, 'YYYY-MM') as month, s.bill_id, b.number, count(*)::int as sales,
        coalesce(sum((select sum(i.quantity) from sale_items i where i.sale_id = s.id)), 0)::int as pieces,
        sum(coalesce(s.payout_idr, s.total_idr))::float8 as amount, coalesce(sum(coalesce(s.payout_idr, s.total_idr)) filter (where not s.paid), 0)::float8 as owed,
        (count(*) filter (where not s.paid))::int as unpaid, max(s.paid_on)::text as paid_on, bool_or(s.source <> 'import') as billable
      from sales s join stockists st on st.id = s.stockist_id left join stockist_bills b on b.id = s.bill_id
      where s.status = 'confirmed' ${stockistId ? sql`and s.stockist_id = ${stockistId}` : sql``}
      group by 1, 2, 3, 4, 5
    )
    select *, count(*) over ()::int as found, sum(owed) over ()::float8 as owed_in_all from months
    ${paid === "yes" ? sql`where unpaid = 0` : paid === "no" ? sql`where unpaid > 0` : sql``}
    order by month desc, name, number limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`);
  return {
    rows: [...rows].map((row) => ({
      id: [row.stockist_id, row.month, row.bill_id].join("|"), stockistId: row.stockist_id, stockistName: row.name, month: row.month, billId: row.bill_id, billNumber: row.number,
      sales: row.sales, pieces: row.pieces, amount: row.amount, owed: row.owed, unpaid: row.unpaid, paidOn: row.paid_on, billable: row.billable && !row.bill_id
    })),
    total: rows[0]?.found ?? 0, page, owed: rows[0]?.owed_in_all ?? 0
  };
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

const fileColumns = {id: stockistFiles.id, fileName: stockistFiles.fileName, contentType: stockistFiles.contentType, sizeBytes: stockistFiles.sizeBytes, createdAt: stockistFiles.createdAt, folderId: stockistFiles.folderId};
const files = (where: SQL | undefined) => db.select(fileColumns).from(stockistFiles).where(where).orderBy(asc(sql`lower(${stockistFiles.fileName})`), asc(stockistFiles.id));
export type FileRow = Awaited<ReturnType<typeof files>>[number];
export const getFilesFor = (kind: "delivery" | "bill", id: string) => files(eq(kind === "bill" ? stockistFiles.billId : stockistFiles.deliveryId, id));

export type Folder = {id: string; name: string; parentId: string | null; items: number};
export type Drive = {path: Folder[]; folders: Folder[]; files: (FileRow & {place: string | null})[]; all: Folder[]; more: boolean};
const MOST_FILES = 500;

// What is in one folder, or everything whose name matches a search.
export async function getDrive(folderId: string, search_: string): Promise<Drive | null> {
  const inside = await db
    .select({
      id: stockistFolders.id, name: stockistFolders.name, parentId: stockistFolders.parentId,
      // Written out, because drizzle leaves the table name off here and "id" would mean the inner table's.
      items: sql<number>`((select count(*) from stockist_files f where f.folder_id = stockist_folders.id) + (select count(*) from stockist_folders c where c.parent_id = stockist_folders.id))::int`
    })
    .from(stockistFolders)
    .orderBy(asc(sql`lower(${stockistFolders.name})`));
  const byId = new Map(inside.map((folder) => [folder.id, folder]));
  if (folderId && !byId.has(folderId)) return null;
  const path: Folder[] = [];
  for (let at = byId.get(folderId); at; at = at.parentId ? byId.get(at.parentId) : undefined) path.unshift(at);
  const words = search_.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = await files(words.length ? search(search_, [stockistFiles.fileName]) : folderId ? eq(stockistFiles.folderId, folderId) : isNull(stockistFiles.folderId)).limit(MOST_FILES + 1);
  return {
    path,
    folders: inside.filter((folder) => (words.length ? words.every((word) => folder.name.toLowerCase().includes(word)) : folder.parentId === (folderId || null))),
    // A search looks everywhere, so each result says where it is.
    files: rows.slice(0, MOST_FILES).map((file) => ({...file, place: words.length ? (file.folderId ? (byId.get(file.folderId)?.name ?? null) : "Documents") : null})),
    all: inside,
    more: rows.length > MOST_FILES
  };
}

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
  const [rows, years, drafts, [unpaid]] = await Promise.all([
    db.execute<{y: number; m: number; channel: string; stockist: string | null; grp: string | null; counted: boolean; total: number; earned: number; pieces: number}>(sql`
      select extract(year from s.sold_on)::int as y, extract(month from s.sold_on)::int as m, s.channel, coalesce(st.name, s.location_name) as stockist, st.group_name as grp,
        ${running ? sql`to_char(s.sold_on, 'MM-DD') <= ${cutoff}` : sql`true`} as counted,
        sum(s.total_idr)::float8 as total, sum(coalesce(s.payout_idr, s.total_idr))::float8 as earned, coalesce(sum((select sum(i.quantity) from sale_items i where i.sale_id = s.id)), 0)::int as pieces
      from sales s left join stockists st on st.id = s.stockist_id
      where s.status = 'confirmed' and s.sold_on >= ${`${year - 1}-01-01`} and s.sold_on < ${`${year + 1}-01-01`}
      group by 1, 2, 3, 4, 5, 6`),
    db.execute<{y: number}>(sql`select distinct extract(year from sold_on)::int as y from sales where status = 'confirmed' order by 1 desc`),
    db.select({kind: stockistDeliveries.kind, value: count()}).from(stockistDeliveries).where(eq(stockistDeliveries.status, "draft")).groupBy(stockistDeliveries.kind),
    db.select({amount: sql<number>`coalesce(sum(coalesce(${sales.payoutIdr}, ${sales.totalIdr})), 0)::float8`, orders: count()}).from(sales).where(and(eq(sales.status, "confirmed"), isNotNull(sales.stockistId), eq(sales.paid, false)))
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
    unpaid,
    drafts: {delivery: drafts.find((row) => row.kind === "delivery")?.value ?? 0, return: drafts.find((row) => row.kind === "return")?.value ?? 0}
  };
}
export type Overview = Awaited<ReturnType<typeof getOverview>>;
