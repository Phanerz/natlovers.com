// The first test needs no database. The rest need the scratch one: npx tsx scripts/test-db.ts tests/sales.test.ts
import assert from "node:assert/strict";
import {after, test} from "node:test";
import {documentType, formatSerial, jakartaDate, saleSku} from "../lib/sale-shared";

const url = process.env.DB_POSTGRES_URL ?? "";
const dbName = url.split("/").pop()?.split("?")[0] ?? "";
const safe = /scratch|test/i.test(dbName) && /localhost|127\.0\.0\.1/.test(url);
const skip = safe ? false : "needs a local scratch database (DB_POSTGRES_URL)";
const admin = "admin@example.test";
const tag = `sl-${Date.now()}`;

test("the serial number replaces the last section of the SKU", () => {
  assert.equal(saleSku("NAT-BG-NDKB-1481-XXXX", 1), "NAT-BG-NDKB-1481-0001");
  assert.equal(saleSku("NAT-DL-BEAR-1002-A12X", 27), "NAT-DL-BEAR-1002-0027");
  assert.equal(saleSku("OLD-CODE", 3), "OLD-CODE-0003");
  assert.equal(saleSku(null, 3), null);
  assert.equal(formatSerial(9999), "9999");
  assert.equal(formatSerial(10000), "10000");
  assert.equal(jakartaDate(new Date("2026-12-26T18:00:00Z")), "2026-12-27");
  assert.equal(documentType(Buffer.from("%PDF-1.7")), "application/pdf");
  assert.equal(documentType(Buffer.from("<html><script>")), null);
});

async function setup() {
  const lib = await import("../lib/db");
  const salesLib = await import("../lib/sales");
  const ordersLib = await import("../lib/orders");
  const {eq} = await import("drizzle-orm");
  return {...lib, ...salesLib, ...ordersLib, eq};
}

let made = 0;
async function makeOrder(t: Awaited<ReturnType<typeof setup>>, slugs: string[], quantity = 1) {
  made += 1;
  const [user] = await t.db.insert(t.users).values({email: `${tag}-${made}@example.test`, name: "Buyer"}).returning();
  const [order] = await t.db
    .insert(t.orders)
    .values({
      userId: user.id, orderRef: `${tag}-${made}`, totalIdr: 100000, bankName: "B", accountName: "A", accountNumber: "1",
      shippingRecipientName: "Ibu Sari", shippingPhone: "+62811", shippingStreet: "Jl. Mawar 1", shippingCity: "Ubud", shippingPostalCode: "80571", shippingCountry: "Indonesia"
    })
    .returning();
  await t.db.insert(t.orderItems).values(slugs.map((slug) => ({orderId: order.id, productSlug: slug, productName: slug, priceIdr: 100000, quantity})));
  return order.id;
}
const serialOf = async (t: Awaited<ReturnType<typeof setup>>, orderId: string) =>
  (await t.db.select().from(t.sales).where(t.eq(t.sales.orderId, orderId))).map((row) => row.serial);
const lastSerial = async (t: Awaited<ReturnType<typeof setup>>) => (await t.db.select().from(t.saleCounter))[0]?.lastSerial ?? 0;
const stockOf = async (t: Awaited<ReturnType<typeof setup>>, slug: string) => (await t.db.select().from(t.products).where(t.eq(t.products.slug, slug)))[0].stock;
const manual = (patch: Record<string, unknown> = {}) => ({
  idempotencyKey: `${tag}-${Math.random()}`, channel: "direct", soldOn: jakartaDate(), buyerName: "Pak Budi",
  items: [{productSlug: `${tag}-a`, quantity: 1, priceIdr: 500000}], ...patch
});

test("numbers start at 0001 and only confirmed orders take one", {skip}, async () => {
  const t = await setup();
  await t.db.insert(t.products).values([
    {slug: `${tag}-a`, name: "Bag A", priceIdr: 100000, productType: "Bags", productCode: "NAT-BG-AAAA-1481-XXXX", stock: 50},
    {slug: `${tag}-b`, name: "Bag B", priceIdr: 100000, productType: "Bags", productCode: "NAT-BG-BBBB-1281-XXXX"}
  ]);
  assert.equal(await lastSerial(t), 0);
  const unpaid = await makeOrder(t, [`${tag}-a`]);
  const cancelled = await makeOrder(t, [`${tag}-a`]);
  await t.cancelOrder(cancelled, admin);
  assert.equal((await t.markOrderPaid(cancelled, admin)).ok, false);
  const first = await makeOrder(t, [`${tag}-a`, `${tag}-b`], 2);
  const result = await t.markOrderPaid(first, admin);
  assert.ok(result.ok);
  assert.equal(result.order.serial, 1);
  assert.deepEqual(Object.values(result.order.skus).sort(), ["NAT-BG-AAAA-1481-0001", "NAT-BG-BBBB-1281-0001"]);
  assert.deepEqual(await serialOf(t, unpaid), []);
  assert.deepEqual(await serialOf(t, cancelled), []);
  assert.equal(await stockOf(t, `${tag}-a`), 48);
  assert.equal(await stockOf(t, `${tag}-b`), null);
  const [sale] = (await t.getSalesPageData()).sales;
  assert.equal(sale.buyerName, "Ibu Sari");
  assert.match(sale.address ?? "", /Jl\. Mawar 1, Ubud/);
  // The catalogue code itself keeps its XXXX.
  assert.equal((await t.db.select().from(t.products).where(t.eq(t.products.slug, `${tag}-a`)))[0].productCode, "NAT-BG-AAAA-1481-XXXX");
});

test("confirmations and logged sales at the same moment get different numbers with no gaps", {skip}, async () => {
  const t = await setup();
  const before = await lastSerial(t);
  const ids: string[] = [];
  for (let i = 0; i < 8; i++) ids.push(await makeOrder(t, i % 2 ? [`${tag}-a`, `${tag}-b`] : [`${tag}-b`, `${tag}-a`]));
  await Promise.all([
    ...ids.map((id) => t.markOrderPaid(id, admin)),
    // Each of these is a second click on the same button.
    ...ids.map((id) => t.markOrderPaid(id, admin)),
    ...Array.from({length: 6}, () => t.createManualSale(manual(), admin))
  ]);
  for (const id of ids) assert.equal((await serialOf(t, id)).length, 1);
  const serials = (await t.db.select().from(t.sales)).map((row) => row.serial).sort((a, b) => a! - b!);
  assert.equal(await lastSerial(t), before + 14);
  assert.deepEqual(serials, Array.from({length: before + 14}, (_, i) => i + 1));
  assert.equal(await stockOf(t, `${tag}-a`), 48 - 8 - 6);
});

test("saving the same form twice records one sale, and a refused sale uses no number", {skip}, async () => {
  const t = await setup();
  const before = await lastSerial(t);
  const form = manual();
  const both = await Promise.all([t.createManualSale(form, admin), t.createManualSale(form, admin), t.createManualSale(form, admin)]);
  assert.equal(new Set(both.map((sale) => sale.id)).size, 1);
  assert.equal(await lastSerial(t), before + 1);
  const bad: [Record<string, unknown>, RegExp][] = [
    [{buyerName: ""}, /who it was sold to/],
    [{channel: "consignment"}, /Choose the hotel/],
    [{channel: "consignment", locationId: "nope"}, /no longer on the map/],
    [{channel: "website"}, /kind of sale/],
    [{soldOn: "2999-01-01"}, /future/],
    [{soldOn: "2026-02-30"}, /real date/],
    [{items: []}, /at least one product/],
    [{items: [{productSlug: `${tag}-a`, quantity: 0, priceIdr: 1}]}, /at least 1/],
    [{items: [{productSlug: `${tag}-a`, quantity: 1, priceIdr: -5}]}, /below zero/],
    [{items: [{productSlug: `${tag}-a`, quantity: 1, priceIdr: 1}, {productSlug: "gone", quantity: 1, priceIdr: 1}]}, /no longer in the catalogue/],
    [{items: [{quantity: 1, priceIdr: 1, custom: {productType: "Bags", name: "Short", design: "NEW", variant: "1", material: "Agel", shape: "Round", size: "Small"}}]}, /exactly 4 letters/],
    [{items: [{quantity: 1, priceIdr: 1, custom: {productType: "Bags", name: "New", design: "NEWB", variant: "1", material: null, shape: "Round", size: "Small"}}]}, /Pick a material/]
  ];
  const stock = await stockOf(t, `${tag}-a`);
  for (const [patch, message] of bad) await assert.rejects(t.createManualSale(manual(patch), admin), message);
  assert.equal(await lastSerial(t), before + 1);
  assert.equal(await stockOf(t, `${tag}-a`), stock);
});

test("a hotel sale keeps the hotel, takes a piece outside the catalogue, and can be corrected and voided", {skip}, async () => {
  const t = await setup();
  const [hotel, studio] = await t.db
    .insert(t.locations)
    .values([
      {name: "Hotel Melati", type: "stockist", addressLine1: "Jl. Pantai 5", addressLine2: "Sanur", latitude: -8.6, longitude: 115.2},
      {name: "Studio", type: "main_studio", addressLine1: "x", latitude: -8.6, longitude: 115.2}
    ])
    .returning();
  await assert.rejects(t.createManualSale(manual({channel: "beli_putus", locationId: studio.id}), admin), /no longer on the map/);
  const stock = (await stockOf(t, `${tag}-a`))!;
  const sale = await t.createManualSale(
    manual({
      channel: "consignment", locationId: hotel.id, buyerName: null, referenceNumber: "N-12",
      items: [
        {productSlug: `${tag}-a`, quantity: 3, priceIdr: 400000},
        {quantity: 2, priceIdr: 250000, custom: {productType: "Dolls", name: "Bear doll", design: "bear", variant: "1", material: null, shape: null, size: "Medium"}}
      ]
    }),
    admin
  );
  const end = formatSerial(sale.serial);
  assert.deepEqual(sale.items.map((item) => item.sku), [`NAT-BG-AAAA-1481-${end}`, `NAT-DL-BEAR-1002-${end}`]);
  assert.equal(sale.totalIdr, 1700000);
  assert.equal(sale.address, "Jl. Pantai 5, Sanur");
  assert.equal(await stockOf(t, `${tag}-a`), stock - 3);

  // The record outlives the hotel on the map, and can still be corrected afterwards.
  await t.db.delete(t.locations).where(t.eq(t.locations.id, hotel.id));
  const edited = await t.updateManualSale(sale.id, {channel: "beli_putus", soldOn: "2026-12-01", locationId: null, note: "Paid in full"});
  assert.deepEqual([edited.channel, edited.locationName, edited.soldOn, edited.note, edited.serial], ["beli_putus", "Hotel Melati", "2026-12-01", "Paid in full", sale.serial]);

  await Promise.all([t.voidManualSale(sale.id, admin), t.voidManualSale(sale.id, admin)]);
  assert.equal(await stockOf(t, `${tag}-a`), stock);
  assert.equal((await t.getSale(sale.id))!.status, "void");
  await assert.rejects(t.updateManualSale(sale.id, {channel: "direct", soldOn: "2026-12-01", buyerName: "X"}), /voided/);
  assert.equal((await t.createManualSale(manual(), admin)).serial, sale.serial + 1);
});

test("a website sale can't be changed by hand and survives its order being removed", {skip}, async () => {
  const t = await setup();
  const orderId = await makeOrder(t, [`${tag}-a`]);
  await t.markOrderPaid(orderId, admin);
  const [row] = await t.db.select().from(t.sales).where(t.eq(t.sales.orderId, orderId));
  await assert.rejects(t.voidManualSale(row.id, admin), /follows its order/);
  await assert.rejects(t.updateManualSale(row.id, {channel: "direct", soldOn: "2026-12-01", buyerName: "X"}), /follows its order/);
  await t.db.delete(t.orders).where(t.eq(t.orders.id, orderId));
  const kept = await t.getSale(row.id);
  assert.equal(kept?.items.length, 1);
  assert.equal(kept?.orderRef, row.orderRef);
});

test("proof files come back byte for byte, and only real PDFs and pictures are taken", {skip}, async () => {
  const t = await setup();
  const sale = await t.createManualSale(manual(), admin);
  const bytes = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.from(Array.from({length: 300000}, (_, i) => (i * 7) % 256))]);
  const saved = await t.addSaleDocument(sale.id, {name: "../nota 12.pdf", bytes}, "nota", admin);
  assert.equal(saved.fileName, "..nota 12.pdf");
  const back = await t.getSaleDocument(sale.id, saved.id);
  assert.ok(back && Buffer.compare(back.data, bytes) === 0);
  assert.equal(await t.getSaleDocument("another-sale", saved.id), null);
  await assert.rejects(t.addSaleDocument(sale.id, {name: "x.pdf", bytes: Buffer.from("<script>")}, "nota", admin), /PDF or a JPG/);
  await assert.rejects(t.addSaleDocument(sale.id, {name: "x.pdf", bytes: Buffer.alloc(4 * 1024 * 1024 + 1)}, "nota", admin), /over 4 MB/);
  await assert.rejects(t.addSaleDocument("nope", {name: "x.pdf", bytes}, "nota", admin), /not found/i);
  const more = await Promise.allSettled(Array.from({length: 12}, () => t.addSaleDocument(sale.id, {name: "k.pdf", bytes: Buffer.from("%PDF-1")}, "kwitansi", admin)));
  assert.equal(more.filter((result) => result.status === "fulfilled").length, 9);
  assert.equal(await t.deleteSaleDocument("another-sale", saved.id), false);
  assert.equal(await t.deleteSaleDocument(sale.id, saved.id), true);
  assert.equal((await t.getSale(sale.id))!.documents.length, 9);
});

after(() => {
  setTimeout(() => process.exit(process.exitCode ?? 0), 200);
});
