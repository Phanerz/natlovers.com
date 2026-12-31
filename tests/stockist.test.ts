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
  return {...(await import("../lib/db")), ...(await import("../lib/sales")), ...(await import("../lib/stockist/write")), ...(await import("../lib/stockist/read")), ...(await import("drizzle-orm"))};
}
type T = Awaited<ReturnType<typeof setup>>;
const key = () => crypto.randomUUID();
const stockist = {name: "Thamrin", groupName: "Sarinah", dealType: "consignment", sharePct: 60, taxPct: 11, deliveryDays: 2};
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
  await assert.rejects(send(t, [[draft, 1]]), /still a draft/);
  await assert.rejects(send(t, [[bagA, 1], [bagA, 2]]), /two lines/);

  const id = await send(t, [[bagA, 5], [bagB, 3]]);
  assert.equal(await held(t, bagA), 0);
  await assert.rejects(receive(t, id, [6, 3]), /only 5 sent/);
  await Promise.all([receive(t, id, [4, 3]), receive(t, id, [4, 3])]);
  assert.equal(await held(t, bagA), 4);
  assert.equal(await held(t, bagB), 3);
  assert.equal(await webStock(t), 6);
  await assert.rejects(t.deleteDelivery(id), /Only a draft/);
  await assert.rejects(send(t, [[bagA, 1]], {id}), /already validated/);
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

test("two people can't sell the same last piece, and a double click records one sale", {skip}, async () => {
  const t = await setup();
  const results = await Promise.allSettled([sell(t, bagA, 2), sell(t, bagA, 2)]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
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

test("a beli putus delivery is a sale when it arrives, and voiding it gives the stock back", {skip}, async () => {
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
  const waiting = (await t.unbilledMonths()).find((row) => row.stockistId === shop)!;
  assert.equal(waiting.sales, 2);
  assert.equal(waiting.amount, 1_081_081 + 540_541);
  const results = await Promise.allSettled([t.createBill({stockistId: shop, month}, admin), t.createBill({stockistId: shop, month}, admin)]);
  const made = results.filter((result) => result.status === "fulfilled");
  assert.equal(made.length, 1);
  const billId = (made[0] as PromiseFulfilledResult<string>).value;
  const bill = (await t.getBill(billId))!;
  assert.equal(bill.amountIdr, 1_621_622);
  assert.equal(bill.lines.reduce((sum, row) => sum + Number(row.payoutIdr), 0), bill.amountIdr);
  await assert.rejects(t.voidStockistSale(bill.lines[0].saleId, admin), /on a bill/);
  await assert.rejects(t.changeBill(billId, "pay", jakartaDate()), /Post the bill/);
  await t.changeBill(billId, "post", null);
  await t.changeBill(billId, "pay", jakartaDate());
  await assert.rejects(t.changeBill(billId, "cancel", null), /paid/);
  await t.changeBill(billId, "unpay", null);
  await t.changeBill(billId, "cancel", null);
  assert.equal((await t.unbilledMonths()).find((row) => row.stockistId === shop)!.sales, 2);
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
  assert.ok((await t.unbilledMonths()).every((row) => !row.month.startsWith(String(lastYear))));
  assert.ok((await t.getSalesPageData()).sales.every((sale) => sale.serial > 0));
  const found = await t.searchSales({from: `${lastYear}-01-01`, to: `${lastYear}-12-31`});
  assert.equal(found.totals.payout, 213_514 + 1_405_405 + 498_198);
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

test("the year on year page adds every channel and compares the same days", {skip}, async () => {
  const t = await setup();
  await t.createManualSale({idempotencyKey: key(), channel: "direct", soldOn: `${lastYear}-01-01`, buyerName: "Ibu", items: [{productSlug: "web-bag", quantity: 1, priceIdr: 100_000}]}, admin);
  const now = await t.getOverview("");
  assert.equal(now.total.now.earned, 1_621_622);
  // Everything from last year above fell in the first days of January.
  const expected = [100_000, ...(jakartaDate().slice(5) >= "01-02" ? [1_618_919] : []), ...(jakartaDate().slice(5) >= "01-03" ? [498_198] : [])].reduce((a, b) => a + b, 0);
  assert.equal(now.total.before.earned, expected);
  const before = await t.getOverview(String(lastYear));
  assert.equal(before.total.now.earned, 100_000 + 1_618_919 + 498_198);
  assert.equal(before.channels.find((row) => row.channel === "direct")!.now.earned, 100_000);
  assert.equal(before.months[0].now.earned, before.total.now.earned);
  assert.equal(before.places.reduce((sum, place) => sum + place.now.earned, 0), 1_618_919 + 498_198);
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
  assert.equal((await t.searchFiles({q: "nota"})).total, 1);
});

after(async () => {
  if (safe) await (globalThis as {__natloversPgClient?: {end: () => Promise<void>}}).__natloversPgClient?.end();
});
