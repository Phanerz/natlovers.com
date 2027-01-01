// The photo a customer orders, extra dolls and the limit for each bag. The last test writes to a scratch database.
import assert from "node:assert/strict";
import {after, test} from "node:test";
import {addedDolls, basicChoiceLines, choosablePhotos, extraLimits, fullOptions, hasCustomisation, productOptionsSchema, resolveOptions} from "../lib/product-options";
import {lineExtrasTotal} from "../lib/pricing";

const dolls = {
  kind: "addon", id: "d", label: "Extra dolls", itemLabel: "extra doll", includedCount: 0, minCount: 0, maxCount: 20, unitPriceIdr: 280_000, unitPriceUsdCents: 1500,
  fields: [
    {kind: "choice", id: "s", label: "Size", options: [{label: "Small"}, {label: "Medium"}, {label: "Large"}]},
    {kind: "colour", id: "c", label: "Main clothing colour", options: [{label: "Ivory White", hex: "#f5f0e6"}, {label: "Poppy Red", hex: "#cc3344"}]}
  ]
};
const options = productOptionsSchema.parse({enabled: true, fields: [dolls]});
const mine = "https://shop123.public.blob.vercel-storage.com/order-references/me.jpg";
const answers = {d: {count: 2, items: [{s: "Large", c: "Poppy Red", photo: mine}, {s: "Small", c: "Ivory White", photo: "https://elsewhere.example/x.jpg"}]}};

test("every extra doll costs Rp280,000 or US$15, whatever its size", () => {
  const {lines, extraIdr} = resolveOptions(options, answers);
  assert.deepEqual(lines.map((line) => `${line.label}: ${line.value}`), ["Extra doll 1: Size: Large · Main clothing colour: Poppy Red", "Extra doll 2: Size: Small · Main clothing colour: Ivory White"]);
  assert.equal(extraIdr, 560_000);
  assert.equal(lineExtrasTotal({priceIdr: 2_250_000, priceUsdCents: 14_500}, lines, "USD"), 30);
  // Their own photo is kept, and only when it was uploaded here.
  assert.deepEqual(lines.map((line) => line.images), [[mine], undefined]);
  assert.equal(addedDolls(options, answers), 2);
});

test("dolls and animals each have their own limit, three unless the product says otherwise", () => {
  assert.deepEqual(extraLimits(null, 8), {dolls: 3, animals: 3});
  assert.deepEqual(extraLimits({enabled: true, fields: []}, 8), {dolls: 3, animals: 3});
  assert.deepEqual(extraLimits({dollLimit: 5, animalLimit: 2}, 8), {dolls: 5, animals: 2});
  // Saved while one limit covered both.
  assert.deepEqual(extraLimits({dollLimit: 5}, 8), {dolls: 5, animals: 5});
  assert.deepEqual(extraLimits({dollLimit: null}, 8), {dolls: Number.POSITIVE_INFINITY, animals: 8});
});

test("a photo choice works on its own, and needs at least two photos", () => {
  const only = fullOptions({photoChoice: true});
  assert.equal(hasCustomisation(only), true);
  assert.equal(only.enabled, false);
  assert.equal(choosablePhotos(only, ["a"]), null);
  assert.deepEqual(choosablePhotos(only, ["a", "b"]), ["a", "b"]);
  assert.equal(choosablePhotos(null, ["a", "b"]), null);
  assert.deepEqual(basicChoiceLines({photo: {url: "b", number: 2}, personalisationNote: "Blue dress"}).map((line) => `${line.label}: ${line.value}`), ["Chosen photo: Photo 2", "Note: Blue dress"]);
});

const url = process.env.DB_POSTGRES_URL ?? "";
const safe = /scratch|test/i.test(url.split("/").pop()?.split("?")[0] ?? "") && /localhost|127\.0\.0\.1/.test(url);

test("database: an order keeps the chosen photo, and the server holds to the rules", {skip: safe ? false : "needs a local scratch database (DB_POSTGRES_URL)"}, async () => {
  const {db, products, users, storeSettings, orderItems, addonColourGroups, addonColours, addonSpecies} = await import("../lib/db");
  const {createOrder, OrderInputError, cancelOrder} = await import("../lib/orders");
  const {loadTemplateInputs} = await import("../lib/order-emails");
  const {eq} = await import("drizzle-orm");
  const tag = `ph-${Date.now()}`;
  const address = {label: "Home", recipientName: "T T", phone: "+620000000", street: "S", city: "C", province: "", postalCode: "1", country: "Indonesia"};
  const bank = {bankName: "B", accountName: "A", accountNumber: "1"};
  await db.insert(storeSettings).values({id: "default"}).onConflictDoNothing();
  await db.update(storeSettings).set({piecesMonthlyCap: 50, piecesMaxPerOrder: 5}).where(eq(storeSettings.id, "default"));
  const [group] = await db.insert(addonColourGroups).values({name: tag}).returning();
  const [colour] = await db.insert(addonColours).values({groupId: group.id, label: "White", kind: "solid", hexes: ["#ffffff"], isDefault: true}).returning();
  const [cat] = await db.insert(addonSpecies).values({name: "Cat", slug: tag, colourGroupId: group.id}).returning();
  const slug = `${tag}-bag`;
  const images = ["/one.webp", "/two.webp", "/three.webp"];
  await db.insert(products).values({slug, name: "Nona", priceIdr: 2_000_000, priceUsdCents: 14_500, productType: "Bags", images, customisation: {...options, photoChoice: true, animals: {mode: "all", speciesIds: []}}});
  const [user] = await db.insert(users).values({email: `${tag}@example.test`}).returning();
  let count = 0;
  const place = (config: object | null, currency: "IDR" | "USD" = "IDR") =>
    createOrder(user.id, [{slug, quantity: 1, config: config && ({kind: "productSelection", ...config} as never)}], bank, address, currency, {idempotencyKey: `${tag}-${(count += 1)}`});
  const friend = {speciesId: cat.id, colourId: colour.id};

  await assert.rejects(() => place(null), (error: Error) => error instanceof OrderInputError && /choose a photo of Nona/.test(error.message));
  await assert.rejects(() => place({photo: {url: "https://elsewhere.example/x.jpg", number: 1}}), OrderInputError);
  const photo = {url: images[1], number: 2};
  const four = {d: {count: 4, items: []}};
  await assert.rejects(() => place({photo, custom: {answers}, addons: [friend, friend, friend, friend]}), /up to 3 animals/);
  await assert.rejects(() => place({photo, custom: {answers: four}}), /up to 3 dolls/);
  // Three of each fit on one bag: they are not counted together.
  const both = await place({photo, custom: {answers: {d: {count: 3, items: []}}}, addons: [friend, friend, friend]});
  const [full] = await db.select().from(orderItems).where(eq(orderItems.orderId, both.order.id));
  assert.equal(full.priceIdr, 2_000_000 + 3 * 280_000 + 3 * 180_000);
  await cancelOrder(both.order.id, "admin@example.test");

  // The number is worked out here, whatever the request says.
  const {order} = await place({photo: {url: images[1], number: 9}, personalisationNote: "Blue dress", custom: {answers}, addons: [friend]}, "USD");
  const [line] = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  assert.equal(line.imageUrl, "/two.webp");
  assert.deepEqual((line.config as {photo?: unknown}).photo, {url: "/two.webp", number: 2});
  assert.equal(line.priceUsdCents, 14_500 + 2 * 1500 + 1000);
  const {order: mail} = await loadTemplateInputs({...order, customerEmail: null} as never);
  assert.deepEqual([mail.items[0].options[0].label, mail.items[0].options[0].value, mail.items[0].note], ["Chosen photo", "Photo 2", "Blue dress"]);
  assert.match(mail.items[0].imageUrl ?? "", /two\.webp/);
  await cancelOrder(order.id, "admin@example.test");

  // Switched off, nothing has to be chosen and an old choice is dropped.
  await db.update(products).set({customisation: {...options, photoChoice: false}}).where(eq(products.slug, slug));
  const plain = await place({photo: {url: images[1], number: 2}});
  const [after] = await db.select().from(orderItems).where(eq(orderItems.orderId, plain.order.id));
  assert.deepEqual([after.imageUrl, (after.config as {photo?: unknown}).photo, after.priceIdr], ["/one.webp", undefined, 2_000_000]);
});

after(async () => {
  await (globalThis as {__natloversPgClient?: {end: () => Promise<void>}}).__natloversPgClient?.end();
});
