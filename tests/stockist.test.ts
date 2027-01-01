// The first tests need no database. The rest need the scratch one: npx tsx scripts/test-db.ts tests/stockist.test.ts
import assert from "node:assert/strict";
import {after, test} from "node:test";
import {jakartaDate} from "../lib/sale-shared";
import {lineAmounts, parseDay, parseRupiah, parseTable, suggestedVendorPrice, toCsv} from "../lib/stockist/shared";

const url = process.env.DB_POSTGRES_URL ?? "";
const dbName = url.split("/").pop()?.split("?")[0] ?? "";
const safe = /scratch|test/i.test(dbName) && /localhost|127\.0\.0\.1/.test(url);
const skip = safe ? false : "needs a local scratch database (DB_POSTGRES_URL)";
const admin = "admin@example.test";

const line = (priceIdr: number, sharePct: number, patch = {}) => lineAmounts({quantity: 1, priceIdr, discPct: 0, fixDiscIdr: 0, taxPct: 11, sharePct, partnerDiscPct: 0, ...patch});

test("a line comes to the same rupiah as Sarinah's own report", () => {
  assert.equal(line(2_600_000, 60).payoutIdr, 1_405_405);
  assert.equal(line(395_000, 60, {quantity: 2}).payoutIdr, 427_027);
  assert.equal(line(2_100_000, 70).payoutIdr, 1_324_324);
  assert.equal(line(325_000, 60).payoutIdr, 175_676);
  // A whole month at one branch adds up to its bill.
  assert.equal([2_350_000, 2_950_000, 325_000].reduce((sum, price) => sum + line(price, 60).payoutIdr, 0), 3_040_541);
  assert.equal(suggestedVendorPrice(2_450_000), 1_324_324);
});

test("discounts follow the report's formulas", () => {
  // A 1,000,000, B 10%, C 50,000, E 50%, F 60%: D = 850,000, G = 540,541, H = 67,568, I = 472,973.
  assert.deepEqual(line(1_000_000, 60, {discPct: 10, fixDiscIdr: 50_000, partnerDiscPct: 50}), {grossIdr: 1_000_000, discountIdr: 150_000, netIdr: 850_000, shareIdr: 540_541, partnerDiscIdr: 67_568, payoutIdr: 472_973});
});

test("prices, dates and pasted tables are read the way people write them", () => {
  for (const text of ["Rp. 2,450,000", "2.450.000", "2450000", "Rp2,450,000.00", "2450000.0"]) assert.equal(parseRupiah(text), 2_450_000, text);
  assert.equal(parseRupiah("abc"), null);
  assert.equal(parseDay("2026-01-02 12:49:31"), "2026-01-02");
  assert.equal(parseDay("31/12/2025"), "2025-12-31");
  assert.equal(parseDay("2026-02-30"), null);
  assert.deepEqual(parseTable('a,b\r\n"x, ""y""",2\n\n'), [["a", "b"], ['x, "y"', "2"]]);
  assert.deepEqual(parseTable("a\tb, c\n1\t2"), [["a", "b, c"], ["1", "2"]]);
  assert.match(toCsv([["=1+1", 5]]), /'=1\+1,5/);
});

async function setup() {
  const {addWaiting, allYears, oneYear} = await import("../lib/stockist/overview");
  const {getOverviewData} = await import("../lib/stockist/read");
  const latest = Number(jakartaDate().slice(0, 4));
  // The page works these out in the browser from one set of figures.
  const overview = {
    getOverview: async (year: string, stockistId = "") => oneYear((await getOverviewData()).rows, Number(year) || latest, latest, stockistId),
    getAllYears: async (stockistId = "") => allYears((await getOverviewData()).rows, latest, stockistId),
    getWaiting: async (stockistId = "") => { const {waiting} = await getOverviewData(); return addWaiting(stockistId ? (waiting[stockistId] ? [waiting[stockistId]] : []) : Object.values(waiting)); }
  };
  return {...overview, ...(await import("../lib/db")), ...(await import("../lib/sales")), ...(await import("../lib/stockist/write")), ...(await import("../lib/stockist/read")), ...(await import("../lib/stockist/places")), ...(await import("../lib/stockist/catalogue")), ...(await import("../lib/admin-locations")), ...(await import("../lib/locations")), ...(await import("drizzle-orm"))};
}
type T = Awaited<ReturnType<typeof setup>>;
const key = () => crypto.randomUUID();
const stockist = {name: "Thamrin", groupName: "Sarinah", dealType: "consignment", sharePct: 60, taxPct: 11};
const product = (code: string, patch = {}) => ({code, name: `Bag ${code}`, images: [], retailPriceIdr: 1_000_000, vendorPriceIdr: 540_541, status: "validated", ...patch});
let shop = "";
let bagA = "";
let bagB = "";
const send = (t: T, items: [string, number][], patch = {}) =>
  t.saveDelivery({idempotencyKey: key(), kind: "delivery", stockistId: shop, dealType: "consignment", deliveredOn: jakartaDate(), items: items.map(([productId, quantity]) => ({productId, quantity, unitPriceIdr: 500_000})), ...patch}, admin);
const receive = async (t: T, id: string, received?: number[]) =>
  t.validateDelivery(id, (await t.getDelivery(id))!.items.map((item, index) => ({itemId: item.id, received: received?.[index] ?? item.quantity})), admin);
const sell = (t: T, productId: string, quantity: number, patch = {}) =>
  t.recordConsignmentSale({idempotencyKey: key(), stockistId: shop, soldOn: jakartaDate(), taxPct: 11, sharePct: 60, items: [{productId, quantity, priceIdr: 1_000_000, discPct: 0, fixDiscIdr: 0, partnerDiscPct: 0}], ...patch}, admin);
const held = async (t: T, productId: string) => (await t.getStock(shop)).find((row) => row.productId === productId)?.onHand ?? 0;
const webStock = async (t: T) => (await t.db.select().from(t.products).where(t.eq(t.products.slug, "web-bag")))[0].stock;
const near = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 0.0001, `${a} is not ${b}`);
const month = jakartaDate().slice(0, 7);

test("only what was received is in stock, and it leaves the website's stock", {skip}, async () => {
  const t = await setup();
  // The other test files leave sales in this throwaway database, and the totals here count every sale.
  await t.db.delete(t.sales);
  await t.db.insert(t.products).values({slug: "web-bag", name: "Web bag", priceIdr: 1, productType: "Bags", productCode: "NAT-BG-SSSS-1481-XXXX", stock: 10});
  shop = await t.saveStockist(stockist);
  bagA = await t.saveProduct(product("A", {productSlug: "web-bag"}));
  bagB = await t.saveProduct(product("B"));
  await assert.rejects(t.saveStockist(stockist), /already a stockist/);
  await assert.rejects(t.saveProduct(product("A")), /already a product/);
  const draft = await t.saveProduct(product("C", {status: "draft"}));
  await assert.rejects(send(t, [[draft, 1]]), /not ready to be sent/);
  await assert.rejects(send(t, [[bagA, 1], [bagA, 2]]), /two lines/);

  const id = await send(t, [[bagA, 5], [bagB, 3]]);
  assert.equal(await held(t, bagA), 0);
  await assert.rejects(receive(t, id, [6, 3]), /only 5 sent/);
  await Promise.all([receive(t, id, [4, 3]), receive(t, id, [4, 3])]);
  assert.equal(await held(t, bagA), 4);
  assert.equal(await held(t, bagB), 3);
  assert.equal(await webStock(t), 6);
  await assert.rejects(t.deleteDelivery(id), /already marked as received/);
  await assert.rejects(send(t, [[bagA, 1]], {id}), /already marked as received/);
});

test("a return can't bring back more than is there, and refills the website's stock", {skip}, async () => {
  const t = await setup();
  const tooMany = await send(t, [[bagA, 9]], {kind: "return"});
  await assert.rejects(receive(t, tooMany), /only 4 at Thamrin/);
  await t.deleteDelivery(tooMany);
  await receive(t, await send(t, [[bagA, 1]], {kind: "return"}));
  assert.equal(await held(t, bagA), 3);
  assert.equal(await webStock(t), 7);
});

test("a double click records one sale, and voiding it puts the piece back", {skip}, async () => {
  const t = await setup();
  await sell(t, bagA, 2);
  assert.equal(await held(t, bagA), 1);
  const idempotencyKey = key();
  const [one, two] = await Promise.all([sell(t, bagB, 1, {idempotencyKey}), sell(t, bagB, 1, {idempotencyKey})]);
  assert.equal(one, two);
  assert.equal(await held(t, bagB), 2);
  const [sale] = await t.db.select().from(t.sales).where(t.eq(t.sales.id, one));
  assert.equal(sale.totalIdr, 1_000_000);
  assert.equal(sale.payoutIdr, 540_541);
  await t.voidStockistSale(one, admin);
  assert.equal(await held(t, bagB), 3);
  // The website's stock already went down when the bag was sent, not again when it sold.
  assert.equal(await webStock(t), 7);
  await assert.rejects(sell(t, bagB, 1, {items: [{productId: bagB, quantity: 1, priceIdr: 1000, discPct: 0, fixDiscIdr: 2000, partnerDiscPct: 0}]}), /larger than the price/);
});

test("an outright purchase is a sale when it arrives, and voiding it gives the stock back", {skip}, async () => {
  const t = await setup();
  const id = await send(t, [[bagA, 2]], {dealType: "beli_putus"});
  await receive(t, id);
  const delivery = (await t.getDelivery(id))!;
  const [sale] = await t.db.select().from(t.sales).where(t.eq(t.sales.id, delivery.saleId!));
  assert.equal(sale.totalIdr, 1_000_000);
  assert.equal(sale.payoutIdr, 1_000_000);
  assert.equal(await held(t, bagA), 1);
  assert.equal(await webStock(t), 5);
  await t.voidStockistSale(sale.id, admin);
  assert.equal(await webStock(t), 7);
});

test("a sale is billed once, and a billed sale can't be voided", {skip}, async () => {
  const t = await setup();
  await sell(t, bagB, 1);
  const owed = async () => (await t.searchPayments({stockist: shop})).rows.find((row) => row.month === month)!;
  const waiting = await owed();
  assert.equal(waiting.sales, 2);
  assert.equal(waiting.amount.idr, 1_081_081 + 540_541);
  assert.equal(waiting.billable, true);
  const results = await Promise.allSettled([t.createBill({stockistId: shop, month}, admin), t.createBill({stockistId: shop, month}, admin)]);
  const made = results.filter((result) => result.status === "fulfilled");
  assert.equal(made.length, 1);
  const billId = (made[0] as PromiseFulfilledResult<string>).value;
  const bill = (await t.getBill(billId))!;
  assert.equal(bill.amountIdr, 1_621_622);
  assert.equal(bill.lines.reduce((sum, row) => sum + Number(row.payoutIdr), 0), bill.amountIdr);
  await assert.rejects(t.voidStockistSale(bill.lines[0].saleId, admin), /on a bill/);
  await t.setPaid({paid: true, of: {billId}});
  assert.equal((await owed()).unpaid, 0);
  await assert.rejects(t.cancelBill(billId), /marked as paid/);
  await t.setPaid({paid: false, of: {billId}});
  await t.cancelBill(billId);
  assert.equal((await owed()).billable, true);

  // One order, then the whole month; both read back from the database.
  await t.setPaid({paid: true, of: {saleId: bill.lines[0].saleId}});
  assert.equal((await owed()).unpaid, 1);
  await assert.rejects(t.voidStockistSale(bill.lines[0].saleId, admin), /marked as paid/);
  assert.equal((await t.searchSales({stockist: shop, paid: "no"})).totals.payout.idr, (await t.searchPayments({stockist: shop})).owed.idr);
  await t.setPaid({paid: true, of: {stockistId: shop, month}});
  assert.equal((await owed()).unpaid, 0);
  assert.equal((await owed()).paidOn, jakartaDate());
  assert.equal((await t.searchPayments({paid: "no"})).total, 0);
  await t.setPaid({paid: false, of: {stockistId: shop, month}});
  assert.equal((await owed()).unpaid, 2);
  assert.equal((await owed()).paidOn, null);
});

test("a count sets the stock to what is really there", {skip}, async () => {
  const t = await setup();
  await t.countStock({stockistId: shop, productId: bagA, counted: 7}, admin);
  assert.equal(await held(t, bagA), 7);
  await t.countStock({stockistId: shop, productId: bagA, counted: 0}, admin);
  assert.equal(await held(t, bagA), 0);
  await assert.rejects(t.countStock({stockistId: shop, productId: bagA, counted: 0}, admin), /already say 0/);
});

const lastYear = Number(month.slice(0, 4)) - 1;
const report = [
  "Date\tNo. SO\tSKU\tProduct\tLocation\tBrand\tQty\tTax (%)\tHarga Jual\tGross Sales(A)\tDisc (%)(B)\tFix Disc(C)\tNet Sales(D)\tDisc Mitra (%)(E)\tHak Mitra (%)(F)\tHak Mitra(G)\tDisc Mitra(H)\tSetelah Disc(I)\tPOS ID",
  `${lastYear}-01-02 12:49:31\tOrder 1\tANK1\tCharm\tBandara Soetta T3\tX\t1\t11\tRp. 395,000\tRp. 395,000\t0\tRp. 0\tRp. 395,000\t0\t60\tRp. 213,514\tRp. 0\tRp. 213,514\tP`,
  `${lastYear}-01-02 12:49:31\tOrder 1\tWNT1\tBag\tBandara SoettaT3\tX\t1\t11\tRp. 2,600,000\tRp. 2,600,000\t0\tRp. 0\tRp. 2,600,000\t0\t60\tRp. 1,405,405\tRp. 0\tRp. 1,405,405\tP`,
  `${lastYear}-01-03 10:00:00\tOrder 2\tA\tBag A\tThamrin\tX\t2\t11\tRp. 395,000\tRp. 790,000\t0\tRp. 0\tRp. 790,000\t0\t70\tRp. 498,198\tRp. 0\tRp. 498,198\tP`
].join("\n");

test("a past report comes in once, takes no number, moves no stock and is not offered for billing", {skip}, async () => {
  const t = await setup();
  const options = {createStockists: false, groupName: "Sarinah"};
  const refused = await t.importSales(report, options, admin);
  assert.match(refused.errors[0], /Bandara Soetta/);
  assert.equal(refused.added, 0);
  const [before] = await t.db.select().from(t.saleCounter);
  const stock = await held(t, bagB);
  assert.deepEqual(await t.importSales(report, {...options, createStockists: true}, admin), {added: 2, updated: 0, skipped: 0, errors: []});
  assert.deepEqual(await t.importSales(report, options, admin), {added: 0, updated: 0, skipped: 2, errors: []});
  assert.equal((await t.db.select().from(t.saleCounter))[0].lastSerial, before.lastSerial);
  assert.equal(await held(t, bagB), stock);
  const past = (await t.searchPayments({})).rows.filter((row) => row.month.startsWith(String(lastYear)));
  assert.equal(past.length, 2);
  assert.ok(past.every((row) => !row.billable && row.unpaid === row.sales));
  // A past month can be marked as paid too.
  const unmarked = await t.paymentTotals(past[0].stockistId);
  await t.setPaid({paid: true, of: {stockistId: past[0].stockistId, month: past[0].month}});
  const marked = await t.paymentTotals(past[0].stockistId);
  assert.deepEqual([marked.all.idr, marked.orders], [unmarked.all.idr, unmarked.orders]);
  assert.equal(marked.unpaid.idr, unmarked.unpaid.idr - past[0].amount.idr);
  assert.equal(marked.paid.idr + marked.unpaid.idr, marked.all.idr);
  assert.ok((await t.firstSaleDay()) <= `${past[0].month}-31`);
  assert.equal((await t.searchPayments({paid: "yes"})).rows[0].id, past[0].id);
  await t.setPaid({paid: false, of: {stockistId: past[0].stockistId, month: past[0].month}});
  // A past sale keeps its own order number and gets none of ours.
  assert.ok((await t.listSales({side: "stockist", size: 100})).sales.every((sale) => (sale.serial === null) === (sale.number === null)));
  const found = await t.searchSales({from: `${lastYear}-01-01`, to: `${lastYear}-12-31`});
  assert.equal(found.totals.payout.idr, 213_514 + 1_405_405 + 498_198);
  assert.equal(found.totals.orders, 2);
  assert.equal(found.totals.gross, 3_785_000);
  // Without a name row, Sarinah's own column order is understood.
  assert.equal((await t.importSales(report.split("\n").slice(1).join("\n"), options, admin)).skipped, 2);
  const [wrong] = await t.db.select().from(t.sales).where(t.eq(t.sales.referenceNumber, "Order 2"));
  await t.voidStockistSale(wrong.id, admin);
  assert.deepEqual(await t.importSales(report, options, admin), {added: 1, updated: 0, skipped: 1, errors: []});
  const bad = await t.importSales(report.replace("Rp. 2,600,000", "?"), options, admin);
  assert.equal(bad.errors.length, 1);
});

test("a report's sales lower the store's stock from its first delivery on, but not twice after a count", {skip}, async () => {
  const t = await setup();
  const options = {createStockists: false, groupName: null};
  const name = "Report Store";
  const store = await t.saveStockist({...stockist, name, displayOrder: undefined});
  const item = await t.saveProduct(product("RS1"));
  const line = (day: string, order: string, quantity: number) => `${lastYear}-${day}\t${order}\tRS1\tBag\t${name}\tX\t${quantity}\t11\tRp. 100,000\tRp. 100,000\t0\tRp. 0\tRp. 100,000\t0\t60\tRp. 54,054\tRp. 0\tRp. 54,054\tP`;
  const bring = (...lines: string[]) => t.importSales([report.split("\n")[0], ...lines].join("\n"), options, admin);
  const left = async () => (await t.getStock(store)).find((row) => row.productId === item)?.onHand ?? 0;
  assert.deepEqual((await bring(line("01-05", "early", 4))).errors, []);
  assert.equal(await left(), 0);
  await receive(t, await send(t, [[item, 10]], {stockistId: store, deliveredOn: `${lastYear}-02-01`}));
  assert.equal(await left(), 10);
  await bring(line("02-01", "same day", 1), line("03-01", "later", 2));
  assert.equal(await left(), 7);
  await t.countStock({stockistId: store, productId: item, counted: 5, note: null}, admin);
  assert.equal(await left(), 5);
  await bring(line("04-01", "seen by the count", 2));
  assert.equal(await left(), 5);
  // The totals in the tests below count every sale.
  await t.db.delete(t.sales).where(t.eq(t.sales.stockistId, store));
});

test("the year on year page adds every channel and compares the same days", {skip}, async () => {
  const t = await setup();
  await t.createManualSale({idempotencyKey: key(), channel: "direct", soldOn: `${lastYear}-01-01`, buyerName: "Ibu", items: [{productSlug: "web-bag", quantity: 1, priceIdr: 100_000}]}, admin);
  const now = await t.getOverview("");
  assert.equal(now.total.now.earned.idr, 1_621_622);
  // Everything from last year above fell in the first days of January.
  const expected = [100_000, ...(jakartaDate().slice(5) >= "01-02" ? [1_618_919] : []), ...(jakartaDate().slice(5) >= "01-03" ? [498_198] : [])].reduce((a, b) => a + b, 0);
  assert.equal(now.total.before.earned.idr, expected);
  const before = await t.getOverview(String(lastYear));
  assert.equal(before.total.now.earned.idr, 100_000 + 1_618_919 + 498_198);
  assert.equal(before.channels.find((row) => row.channel === "direct")!.now.earned.idr, 100_000);
  assert.deepEqual(before.months[0].now.earned, before.total.now.earned);
  assert.equal(before.places.reduce((sum, place) => sum + place.now.earned.idr, 0), 1_618_919 + 498_198);
});

test("all years add up, and one outlet shows only its own sales", {skip}, async () => {
  const t = await setup();
  const all = await t.getAllYears();
  assert.deepEqual(all.years.map((row) => row.year), [lastYear, lastYear + 1]);
  for (const row of all.years) assert.deepEqual(row.cell, (await t.getOverview(String(row.year))).total.now);
  assert.deepEqual(all.years.at(-1)!.before, (await t.getOverview("")).total.before);
  assert.equal(all.total.earned.idr, all.years.reduce((sum, row) => sum + row.cell.earned.idr, 0));
  assert.equal(all.channels.reduce((sum, row) => sum + row.total.earned.idr, 0), all.total.earned.idr);
  const places = await t.stockistOptions();
  let sum = 0;
  for (const place of places) {
    const one = await t.getAllYears(place.id);
    assert.equal(one.total.earned.idr, all.places.find((row) => row.name === place.name)?.total.earned.idr ?? 0);
    assert.equal((await t.getOverview(String(lastYear), place.id)).total.now.earned.idr, one.years.find((row) => row.year === lastYear)?.cell.earned.idr ?? 0);
    sum += one.total.earned.idr;
  }
  // The direct sale belongs to no outlet.
  assert.equal(sum, all.total.earned.idr - 100_000);
  assert.equal((await t.getWaiting(shop)).unpaid.amount.idr, (await t.searchPayments({stockist: shop})).owed.idr);
});

test("each sale turns into dollars at its own day's rate, and prices at the latest", {skip}, async () => {
  const t = await setup();
  const {currentRate, rateOn} = await import("../lib/rates");
  assert.equal(await currentRate(), null);
  assert.equal((await t.getAllYears()).total.earned.usd, null);
  // 1 January has no rate of its own: it takes the one before. 3 January takes the one on the 2nd.
  await t.db.insert(t.exchangeRates).values([{day: `${lastYear - 1}-12-30`, idrPerUsd: 10_000}, {day: `${lastYear}-01-02`, idrPerUsd: 20_000}, {day: `${lastYear}-06-01`, idrPerUsd: 16_000}]);
  assert.equal(await currentRate(), 16_000);
  const [{old}] = await t.db.select({old: rateOn(t.sql`date '1999-01-01'`)}).from(t.saleCounter);
  assert.equal(old, 10_000);
  const past = (await t.getOverview(String(lastYear))).total.now.earned;
  near(past.usd, 100_000 / 10_000 + (1_618_919 + 498_198) / 20_000);
  assert.equal(past.idr, 100_000 + 1_618_919 + 498_198);
  const now = (await t.getOverview("")).total.now.earned;
  near(now.usd, now.idr / 16_000);
  const found = await t.searchSales({from: `${lastYear}-01-01`, to: `${lastYear}-12-31`});
  near(found.totals.payout.usd, (1_618_919 + 498_198) / 20_000);
  assert.ok(found.rows.every((row) => row.rate === 20_000));
  near((await t.searchPayments({})).owed.usd, (await t.getWaiting()).unpaid.amount.usd!);
});

test("a dollar order keeps its exact dollars, and counts in the rupiah totals at its day's rate", {skip}, async () => {
  const t = await setup();
  const {getDashboardStats, getBestSellingProducts, getRecentOrders} = await import("../lib/dashboard-stats");
  const {getCustomerDetail} = await import("../lib/customers");
  // Other test files leave paid orders behind, and best sellers count all of them.
  await t.db.delete(t.orders);
  const was = await getDashboardStats("all");
  const [user] = await t.db.insert(t.users).values({name: "Test", email: "buyer@example.test"}).returning();
  const base = {userId: user.id, status: "paid", bankName: "-", accountName: "-", accountNumber: "-", shippingRecipientName: "x", shippingPhone: "1", shippingStreet: "x", shippingCity: "x", shippingProvince: "x", shippingPostalCode: "1", shippingCountry: "x"};
  // 20:00 UTC on 1 January is already the 2nd in Jakarta, when a dollar was 20,000.
  const [dollar, rupiah, third] = await t.db.insert(t.orders).values([
    {...base, orderRef: "NAT-1", currency: "USD", totalIdr: 2_000_000, totalUsdCents: 14_500, createdAt: new Date(`${lastYear}-01-01T20:00:00Z`)},
    {...base, orderRef: "NAT-2", currency: "IDR", totalIdr: 1_600_000, createdAt: new Date(`${lastYear}-07-01T05:00:00Z`)},
    {...base, orderRef: "NAT-3", currency: "IDR", totalIdr: 800_000, createdAt: new Date(`${lastYear}-07-02T05:00:00Z`)}
  ]).returning();
  await t.db.insert(t.orderItems).values([
    {orderId: dollar.id, productSlug: "web-bag", productName: "Web", priceIdr: 1_000_000, priceUsdCents: 7_250, quantity: 1},
    {orderId: dollar.id, productSlug: "web-bag", productName: "Web", priceIdr: 1_000_000, priceUsdCents: 7_250, quantity: 1},
    {orderId: rupiah.id, productSlug: "web-bag", productName: "Web", priceIdr: 1_600_000, quantity: 1},
    {orderId: third.id, productSlug: "web-bag", productName: "Web", priceIdr: 800_000, quantity: 1}
  ]);
  const want = {idr: 145 * 20_000 + 2_400_000, usd: 145 + 150};
  // The dashboard reads the sales records, which a paid order is written into.
  for (const [order, soldOn] of [[dollar, `${lastYear}-01-02`], [rupiah, `${lastYear}-07-01`], [third, `${lastYear}-07-02`]] as const) {
    const [sale] = await t.db.insert(t.sales).values({channel: "website", orderId: order.id, soldOn, currency: order.currency, totalIdr: order.totalIdr, totalUsdCents: order.totalUsdCents, recordedByEmail: admin}).returning();
    const lines = await t.db.select().from(t.orderItems).where(t.eq(t.orderItems.orderId, order.id));
    await t.db.insert(t.saleItems).values(lines.map((line) => ({saleId: sale.id, productSlug: "only-on-web", productName: line.productName, quantity: 50, priceIdr: line.priceIdr / 50, priceUsdCents: line.priceUsdCents && line.priceUsdCents / 50})));
  }
  const {invalidateTtlCache} = await import("../lib/ttl-cache");
  invalidateTtlCache("dashboard-stats");
  const stats = await getDashboardStats("all");
  near(stats.totalRevenue.idr - was.totalRevenue.idr, want.idr);
  near(stats.totalRevenue.usd! - was.totalRevenue.usd!, want.usd);
  assert.equal(stats.totalOrders - was.totalOrders, 3);
  const sum = (points: typeof stats.salesSeries, side: "stockist" | "retail") => points.reduce((total, point) => total + point[side].revenue.idr, 0);
  near(sum(stats.salesSeries, "retail") - sum(was.salesSeries, "retail"), want.idr);
  assert.equal(sum(stats.salesSeries, "stockist"), sum(was.salesSeries, "stockist"));
  near(sum(stats.salesSeries, "retail") + sum(stats.salesSeries, "stockist"), stats.totalRevenue.idr);
  const best = (await getBestSellingProducts(5)).find((entry) => entry.slug === "only-on-web")!;
  assert.deepEqual([best.unitsSold, best.revenue], [200, want]);
  assert.deepEqual((await getRecentOrders(5)).map((order) => order.rate), [16_000, 16_000, 20_000]);
  assert.deepEqual((await getCustomerDetail(user.id))!.totalSpent, want);
});

test("products come in from a table, files are checked by what they really are", {skip}, async () => {
  const t = await setup();
  assert.deepEqual(await t.importProducts("Kode;Nama Produk;Harga Jual\nA;Bag A new;1.200.000\nZ1;New bag;Rp. 2.450.000"), {added: 1, updated: 1, skipped: 0, errors: []});
  assert.equal((await t.searchProducts({q: "z1"})).rows[0].vendorPriceIdr, 1_324_324);
  assert.equal((await t.importProducts("Code,Name,Retail price\nQ,,5")).errors.length, 1);
  await assert.rejects(t.importProducts("nothing here"), /column names/);
  const id = await t.addFile({name: "nota.pdf", bytes: Buffer.from("%PDF-1.7 x")}, {stockistId: shop}, admin);
  assert.equal((await t.getFile(id))!.data.toString(), "%PDF-1.7 x");
  await assert.rejects(t.addFile({name: "a.xlsx", bytes: Buffer.from("<script>")}, {}, admin), /Upload a PDF/);
  assert.equal((await t.getDrive("", "nota"))!.files.length, 1);
});

test("the arrangement and the share set in the list are saved, each on its own", {skip}, async () => {
  const t = await setup();
  await t.setTerms(shop, {dealType: "beli_putus"});
  await t.setTerms(shop, {sharePct: 62.5});
  let row = (await t.getStockist(shop))!;
  assert.deepEqual([row.dealType, row.sharePct], ["beli_putus", 62.5]);
  await t.setTerms(shop, {sharePct: null});
  row = (await t.getStockist(shop))!;
  assert.deepEqual([row.dealType, row.sharePct, row.taxPct], ["beli_putus", null, 11]);
  await assert.rejects(t.setTerms(shop, {sharePct: 101}));
  await assert.rejects(t.setTerms(shop, {dealType: "gift"}));
  await assert.rejects(t.setTerms("nobody", {sharePct: 5}), /no longer exists/);
  await t.setTerms(shop, {dealType: "consignment", sharePct: 60});
  assert.equal((await t.searchStockists({q: "thamrin"}))[0].lastDelivery, jakartaDate());
});

test("the list of stockists and the Outlets page stay in the same order, whichever side changes", {skip}, async () => {
  const t = await setup();
  await t.db.delete(t.locations);
  await t.db.insert(t.locations).values({name: "Studio", type: "main_studio", addressLine1: "Home", latitude: 0, longitude: 0, displayOrder: 0});
  const names = async () => (await t.getActiveLocations()).map((row) => row.name);
  const listNames = async () => (await t.searchStockists({})).map((row) => row.name).filter((name) => name.startsWith("Shop"));
  const add = (name: string, longitude: number, patch = {}) => t.saveStockist({...stockist, name, groupName: null, address: `${name} street`, onMap: true, latitude: 0, longitude, ...patch});
  await assert.rejects(add("Shop X", 1, {address: null}), /Add the address/);
  await assert.rejects(add("Shop X", 1, {latitude: null}), /place on the map/);
  const far = await add("Shop far", 3);
  const near = await add("Shop near", 1);
  const middle = await add("Shop middle", 2);
  assert.deepEqual(await names(), ["Studio", "Shop near", "Shop middle", "Shop far"]);
  assert.deepEqual(await listNames(), ["Shop near", "Shop middle", "Shop far"]);

  // Dragged: both follow, also when only some of the rows were on screen.
  const all = (await t.searchStockists({})).map((row) => row.id);
  await t.orderStockists([far, near, middle, ...all.filter((id) => ![far, near, middle].includes(id))]);
  assert.deepEqual(await names(), ["Studio", "Shop far", "Shop near", "Shop middle"]);
  await t.orderStockists([middle, far]);
  assert.deepEqual(await names(), ["Studio", "Shop middle", "Shop near", "Shop far"]);
  assert.deepEqual(await listNames(), ["Shop middle", "Shop near", "Shop far"]);
  await assert.rejects(t.orderStockists([far, far]), /Refresh/);
  await assert.rejects(t.orderStockists([far, "gone"]), /Refresh/);
  await Promise.all([t.orderStockists([far, near, middle]), t.orderStockists([near, middle, far]), t.orderStockists([middle, far, near])]);
  assert.deepEqual((await names()).slice(1), await listNames());

  // From the admin's Outlets page: moving, adding, renaming.
  await t.orderStockists([near, middle, far]);
  const place = async (name: string) => (await t.getAllLocationsForAdmin()).find((row) => row.name === name)!;
  await t.moveLocation((await place("Shop far")).id, "up");
  assert.deepEqual(await listNames(), ["Shop near", "Shop far", "Shop middle"]);
  const form = (values: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(values)) data.set(name, value);
    return data;
  };
  await t.createLocation(form({name: "Shop admin", type: "stockist", addressLine1: "Road 1", latitude: "0", longitude: "1.5", isActive: "true"}));
  // It goes in by distance; the order that was dragged stays as it was.
  assert.deepEqual(await names(), ["Studio", "Shop near", "Shop admin", "Shop far", "Shop middle"]);
  assert.deepEqual(await listNames(), ["Shop near", "Shop admin", "Shop far", "Shop middle"]);
  await t.updateLocation((await place("Shop admin")).id, form({name: "Shop renamed", addressLine1: "Road 2", isActive: "false"}));
  assert.equal((await t.searchStockists({q: "renamed"}))[0].address, "Road 2");
  assert.ok(!(await names()).includes("Shop renamed"));
  await t.sortLocationsByDistance();
  assert.deepEqual(await listNames(), ["Shop near", "Shop renamed", "Shop middle", "Shop far"]);

  // A change to the stockist shows on the map; unticked or archived takes it off, and back.
  await add("Shop nearest", 1, {id: near, address: "New street"});
  const [shown] = (await t.getActiveLocations()).filter((row) => row.name === "Shop nearest");
  assert.equal(shown.addressLine1, "New street");
  await add("Shop nearest", 1, {id: near, address: "New street", onMap: false});
  assert.deepEqual(await names(), ["Studio", "Shop middle", "Shop far"]);
  await add("Shop nearest", 1, {id: near, address: "New street"});
  await t.setArchived("stockist", middle, true);
  assert.deepEqual(await names(), ["Studio", "Shop nearest", "Shop far"]);
  assert.equal((await place("Shop middle")).archived, true);
  await t.setArchived("stockist", middle, false);
  assert.deepEqual(await names(), ["Studio", "Shop nearest", "Shop middle", "Shop far"]);
});

test("documents can be put in folders, and nothing gets lost", {skip}, async () => {
  const t = await setup();
  const top = (await t.getDrive("", ""))!;
  // The paper added to a stockist earlier is in a folder with its name.
  const shopFolder = top.folders.find((folder) => folder.name === "Thamrin")!;
  assert.equal(shopFolder.items, 1);
  const taxes = await t.createFolder({name: "Taxes", parentId: null});
  await assert.rejects(t.createFolder({name: "taxes", parentId: null}), /already a folder/);
  const inner = await t.createFolder({name: "2026", parentId: taxes});
  const file = await t.addFile({name: "slip.pdf", bytes: Buffer.from("%PDF-1.7 y")}, {folderId: inner}, admin);
  assert.deepEqual((await t.getDrive(inner, ""))!.path.map((folder) => folder.name), ["Taxes", "2026"]);
  await assert.rejects(t.moveItem({kind: "folder", id: taxes}, inner), /into itself/);
  await assert.rejects(t.moveItem({kind: "folder", id: taxes}, taxes), /into itself/);
  await assert.rejects(t.deleteFolder(inner), /not empty/);
  await t.renameItem({kind: "file", id: file}, "Paid slip");
  await t.moveItem({kind: "file", id: file}, null);
  assert.deepEqual((await t.getDrive("", ""))!.files.map((row) => row.fileName), ["Paid slip.pdf"]);
  await t.renameItem({kind: "folder", id: inner}, "2027");
  await t.moveItem({kind: "folder", id: inner}, shopFolder.id);
  await t.deleteFolder(taxes);
  assert.deepEqual((await t.getDrive(shopFolder.id, ""))!.folders.map((folder) => folder.name), ["2027"]);
  assert.equal((await t.getDrive("", "slip"))!.files[0].place, "Documents");
  assert.equal(await t.getDrive("gone", ""), null);
  await assert.rejects(t.addFile({name: "x.pdf", bytes: Buffer.from("%PDF-1.7 z")}, {folderId: "gone"}, admin), /no longer exists/);
});

test("catalogue products appear here, but products added here never reach the catalogue", {skip}, async () => {
  const t = await setup();
  await t.db.insert(t.products).values({slug: "new-web-bag", name: "New web bag", priceIdr: 2_450_000, productType: "Bags", productCode: "NAT-BG-NEWB-1481-XXXX", stock: 1});
  assert.equal(await t.addCatalogueProducts(["new-web-bag"]), 1);
  assert.equal(await t.addCatalogueProducts(["new-web-bag"]), 0);
  const [linked] = (await t.searchProducts({q: "NAT-BG-NEWB-1481", state: "website"})).rows;
  assert.deepEqual([linked.code, linked.productSlug, linked.vendorPriceIdr], ["NAT-BG-NEWB-1481", "new-web-bag", 1_324_324]);
  const before = (await t.db.select().from(t.products)).length;
  await t.saveProduct(product("ONLY-HERE"));
  assert.equal((await t.db.select().from(t.products)).length, before);
  assert.equal((await t.searchProducts({q: "ONLY-HERE", state: "stockists"})).total, 1);
});

test("the Sarinah database is sold at Sarinah only, and a past sale takes proof and corrections", {skip}, async () => {
  const t = await setup();
  const hotel = await t.saveStockist({...stockist, name: "Hotel Only Catalogue", groupName: null});
  const store = await t.saveStockist({...stockist, name: "Sarinah Only Test"});
  await t.db.insert(t.products).values({slug: "hotel-bag", name: "Hotel bag", priceIdr: 1_000_000, productType: "Bags"});
  const own = await t.saveProduct(product("WNT-1"));
  const web = await t.saveProduct(product("WEB-1", {productSlug: "hotel-bag"}));
  await assert.rejects(sell(t, own, 1, {stockistId: hotel}), /Sarinah outlets only/);
  await assert.rejects(send(t, [[own, 1]], {stockistId: hotel}), /Sarinah outlets only/);
  assert.ok(await sell(t, web, 1, {stockistId: hotel}));
  assert.ok(await send(t, [[web, 1]], {stockistId: hotel}));
  const id = await sell(t, own, 1, {stockistId: store, referenceNumber: "S1"});
  await t.updateStockistSale(id, {referenceNumber: "S2", note: ""}, admin);
  await t.addSaleDocument(id, {name: "resi.pdf", bytes: Buffer.from("%PDF-1.7")}, "resi", admin);
  const sale = (await t.getStockistSale(id))!;
  assert.deepEqual([sale.referenceNumber, sale.documents.length, sale.lines.length, sale.changes[0].text, sale.changes[0].by], ["S2", 1, 1, 'Nota or receipt number changed from "S1" to "S2"', admin]);
  assert.match(sale.number!, /^20\d\d-\d{4,}$/);
  assert.equal(await t.getStockistSale("nope"), null);
});

after(async () => {
  if (safe) await (globalThis as {__natloversPgClient?: {end: () => Promise<void>}}).__natloversPgClient?.end();
});

test("any product can be sold anywhere, taxed at the stockist's own rate, and a late delivery evens the stock", {skip}, async () => {
  const t = await setup();
  const place = await t.saveStockist({...stockist, name: `Anywhere ${key()}`, taxPct: 11, displayOrder: undefined});
  const item = await t.saveProduct(product(`ANY-${key().slice(0, 8)}`));
  const sale = await t.recordConsignmentSale({idempotencyKey: key(), stockistId: place, soldOn: jakartaDate(), sharePct: 60, items: [{productId: item, quantity: 2, priceIdr: 1_000_000, discPct: 0, fixDiscIdr: 0, partnerDiscPct: 0}]}, admin);
  const [row] = await t.db.select().from(t.sales).where(t.eq(t.sales.id, sale));
  assert.deepEqual([row.totalIdr, row.payoutIdr], [2_000_000, 1_081_081]);
  const at = async () => (await t.getStock(place)).find((entry) => entry.productId === item)?.onHand ?? 0;
  const listed = async () => (await t.searchStockists({})).find((entry) => entry.id === place)?.pieces;
  assert.deepEqual([await at(), await listed()], [-2, 0]);
  await receive(t, await send(t, [[item, 5]], {stockistId: place}));
  assert.deepEqual([await at(), await listed()], [3, 3]);
  await t.voidStockistSale(sale, admin);
  assert.equal(await at(), 5);
});
