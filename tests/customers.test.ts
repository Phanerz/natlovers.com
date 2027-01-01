// The first test needs no database. The rest need the scratch one: npx tsx scripts/test-db.ts tests/customers.test.ts
import assert from "node:assert/strict";
import {after, test} from "node:test";
import {countryOfPhone, tidyCountry} from "../lib/customer-country";
import {jakartaDate} from "../lib/sale-shared";

const url = process.env.DB_POSTGRES_URL ?? "";
const safe = /(scratch|test)[^/]*$/i.test(url) && /localhost|127\.0\.0\.1/.test(url);
const skip = safe ? false : "needs a local scratch database (DB_POSTGRES_URL)";
const tag = `cu-${Date.now()}`;
const boss = `${tag}-admin@example.test`;
process.env.ADMIN_EMAILS = boss;

test("a country is read from an address first, however it was typed, and from a phone number after that", () => {
  for (const [typed, country] of [["indonesia ", "Indonesia"], ["Indonesia", "Indonesia"], ["Singapura", "Singapore"], ["USA", "United States"], ["Atlantis", "Atlantis"], ["  ", null], [null, null]] as const) assert.equal(tidyCountry(typed), country, String(typed));
  for (const [phone, country] of [["+6281125001888", "Indonesia"], ["081125001888", "Indonesia"], ["+6591234567", "Singapore"], ["+85291234567", "Hong Kong"], ["+14155552671", "United States"], ["+447400123456", "United Kingdom"], ["", null], [null, null]] as const)
    assert.ok(country === null ? countryOfPhone(phone) === null : countryOfPhone(phone)?.startsWith(country), `${phone}: ${countryOfPhone(phone)}`);
});

const setup = async () => ({...(await import("../lib/db")), ...(await import("../lib/customers")), ...(await import("../lib/sales")), ...(await import("../lib/orders")), ...(await import("../lib/change-stamp")), ...(await import("../lib/dashboard-stats")), ...(await import("drizzle-orm"))});
type T = Awaited<ReturnType<typeof setup>>;
const person = async (t: T, name: string, patch = {}) => (await t.db.insert(t.users).values({email: `${tag}-${name}@example.test`, name, ...patch}).returning())[0].id;
const order = async (t: T, userId: string, ref: string) =>
  (
    await t.db
      .insert(t.orders)
      .values({userId, orderRef: `${tag}-${ref}`, totalIdr: 100_000, bankName: "B", accountName: "A", accountNumber: "1", shippingRecipientName: "R", shippingPhone: "1", shippingStreet: "S", shippingCity: "C", shippingPostalCode: "1", shippingCountry: "Indonesia"})
      .returning()
  )[0].id;
const direct = (t: T, buyerName: string, buyerPhone: string | null) =>
  t.createManualSale({idempotencyKey: crypto.randomUUID(), channel: "direct", soldOn: jakartaDate(), buyerName, buyerPhone, items: [{quantity: 1, priceIdr: 50_000, custom: {productType: "Bags", name: "Bag"}}]}, boss);

test("customers, new ones, returning ones and countries are counted from what really happened", {skip}, async () => {
  const t = await setup();
  const mine = async () => (await t.getCustomers()).filter((row) => row.email?.startsWith(tag) || row.name?.startsWith(tag));
  const ani = await person(t, "ani", {phone: "+6591234567"});
  const budi = await person(t, "budi", {phone: "+6281200000001"});
  const cici = await person(t, "cici", {createdAt: null});
  await t.db.insert(t.users).values({email: boss, name: "Boss", phone: "+6281200000009"});
  // Ani's number is from Singapore, but the address counts first.
  await t.db.insert(t.addresses).values({userId: ani, recipientName: "Ani", phone: "+6591234567", street: "x", city: "Sleman", province: "x", postalCode: "1", country: "indonesia", isDefault: true});
  let rows = await mine();
  let sum = t.telemetryOf(rows);
  assert.deepEqual(rows.map((row) => [row.name, row.country]).sort(), [["Boss", "Indonesia"], ["ani", "Indonesia"], ["budi", "Indonesia"], ["cici", null]]);
  // The admin is not a customer, and an account without a known date is not new.
  assert.deepEqual(sum, {totalCustomers: 3, newThisMonth: 2, buyers: 0, returningCustomers: 0, repeatPurchaseRate: 0, adminAccounts: 1});
  assert.deepEqual(t.customersByCountry(rows), [{country: "Indonesia", count: 2, percentage: 66.7}, {country: null, count: 1, percentage: 33.3}]);

  // Two orders of which one was cancelled is one purchase.
  await t.markOrderPaid(await order(t, ani, "1"), boss);
  await t.cancelOrder(await order(t, ani, "2"), boss);
  await order(t, budi, "3");
  sum = t.telemetryOf(await mine());
  assert.deepEqual([sum.buyers, sum.returningCustomers, sum.repeatPurchaseRate], [1, 0, 0]);
  // Bought again over WhatsApp, recognised by the phone number however it is written.
  await direct(t, "Ani S.", "+65 9123 4567");
  await direct(t, `${tag} Dewi`, "0812-9999-0000");
  await direct(t, `${tag} Dewi again`, "+6281299990000");
  const voided = await direct(t, `${tag} Nobody`, null);
  await t.voidManualSale(voided.id, boss);
  rows = await mine();
  sum = t.telemetryOf(rows);
  assert.deepEqual(sum, {totalCustomers: 4, newThisMonth: 3, buyers: 2, returningCustomers: 2, repeatPurchaseRate: 100, adminAccounts: 1});
  const detail = (await t.getCustomerDetail(ani))!;
  assert.equal(detail.totalSpent.idr, 150_000);
  assert.equal(rows.find((row) => row.id === cici)?.purchases, 0);
});

test("any change moves the stamp the open pages watch", {skip}, async () => {
  const t = await setup();
  // Postgres hands its counts over at most once a second per connection.
  const settle = async (before: string) => {
    for (let i = 0; i < 40; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      await t.db.execute(t.sql`select 1`);
      const now = await t.changeStamp();
      if (now !== before) return now;
    }
    return before;
  };
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const before = await t.changeStamp();
  await direct(t, `${tag} Stamp`, null);
  assert.notEqual(await settle(before), before);
});

test("the dashboard adds up to the same total for a period, its chart and its best sellers", {skip}, async () => {
  const t = await setup();
  const [stats, series, best] = await Promise.all([t.getDashboardStats("all"), t.getSalesSeries("all"), t.getBestSellingProducts(1000, "all")]);
  const charted = series.reduce((sum, point) => sum + point.retail.revenue.idr + point.stockist.revenue.idr, 0);
  assert.equal(charted, stats.totalRevenue.idr);
  assert.equal(stats.totalRevenue.idr, (await t.listSales({side: "all"})).revenue.idr);
  assert.equal(best.reduce((sum, product) => sum + product.unitsSold, 0), stats.itemsSold);
  assert.equal((await t.getBestSellingProducts(5, "2001")).length, 0);
});

after(() => {
  setTimeout(() => process.exit(process.exitCode ?? 0), 200);
});
