import {and, asc, eq, gte, inArray, isNull, lt, ne, sql} from "drizzle-orm";
import {z} from "zod";
import {
  db, products, saleItems, sales, stockistBills, stockistComments, stockistCounters, stockistDeliveries, stockistDeliveryItems,
  stockistFiles, stockistProducts, stockistStockCounts, stockists
} from "@/lib/db";
import type {Tx} from "@/lib/limits";
import {documentType, jakartaDate, saleSku} from "@/lib/sale-shared";
import {SaleInputError, isUniqueViolation, lockProducts, optionalText, parse, soldOnSchema, takeSerial, takeStock, voidManualSale} from "@/lib/sales";
import {MAX_FILE_BYTES, formatMonth, lineAmounts, parseDay, parsePercent, parseRupiah, parseTable, suggestedVendorPrice} from "./shared";

// Everything that changes the stockist portal. Each function checks its own input, and anything that
// moves stock or money does so in one transaction with the stockist's row locked, so two people
// working at the same moment can never sell the same piece or bill the same sale twice.

const requiredText = (label: string, max: number) => z.string({message: `${label} is needed.`}).trim().min(1, `${label} is needed.`).max(max, `${label} can be up to ${max} characters.`);
const money = (label: string) => z.number({message: `Enter ${label}.`}).int("Prices are whole rupiah.").min(0, "A price can't be below zero.").max(1_000_000_000, "That price is too high.");
const pieces = z.number({message: "Enter how many pieces."}).int("Quantities are whole numbers.").min(1, "Each product needs at least 1 piece.").max(9999, "At most 9,999 pieces per line.");
const percentage = (label: string) => z.number({message: `Enter ${label}.`}).min(0, `${label} can't be below 0%.`).max(100, `${label} can't be over 100%.`);
const dealSchema = z.enum(["consignment", "beli_putus"], {message: "Choose consignment or beli putus."});
const daySchema = z.string().refine((value) => parseDay(value) === value && value >= "2000-01-01", "Pick a real date.");

// Runs a write that must have a unique name or code, and says so plainly when it does not.
async function unique<T>(message: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isUniqueViolation(error)) throw new SaleInputError(message);
    throw error;
  }
}

async function nextNumber(tx: Tx, id: string): Promise<number> {
  const [row] = await tx
    .insert(stockistCounters)
    .values({id, last: 1})
    .onConflictDoUpdate({target: stockistCounters.id, set: {last: sql`${stockistCounters.last} + 1`}})
    .returning({last: stockistCounters.last});
  return row.last;
}

async function lockStockist(tx: Tx, id: string) {
  const [row] = await tx.select().from(stockists).where(eq(stockists.id, id)).for("update");
  if (!row) throw new SaleInputError("Choose a stockist.");
  return row;
}

// Pieces at a stockist: received on consignment, less returned, less sold, plus or minus what counts
// corrected. Beli putus pieces belong to the stockist, and past sales brought in from a report left
// before these records began, so neither is counted.
export const stockMoves = sql`(
  select d.stockist_id, i.product_id, case when d.kind = 'return' then -i.received else i.received end as moved
    from stockist_delivery_items i join stockist_deliveries d on d.id = i.delivery_id
    where d.status = 'validated' and d.deal_type = 'consignment'
  union all select stockist_id, product_id, delta from stockist_stock_counts
  union all select s.stockist_id, si.stockist_product_id, -si.quantity
    from sale_items si join sales s on s.id = si.sale_id
    where s.status = 'confirmed' and s.channel = 'consignment' and s.source = 'manual' and s.stockist_id is not null and si.stockist_product_id is not null
)`;

async function stockAt(tx: Tx, stockistId: string): Promise<Map<string, number>> {
  const rows = await tx.execute<{product_id: string; on_hand: number}>(
    sql`select product_id, sum(moved)::int as on_hand from ${stockMoves} moves where stockist_id = ${stockistId} group by product_id`
  );
  return new Map([...rows].map((row) => [row.product_id, row.on_hand]));
}

async function productsById(tx: Tx, ids: string[]) {
  const rows = await tx.select().from(stockistProducts).where(inArray(stockistProducts.id, [...new Set(ids)]));
  return new Map(rows.map((row) => [row.id, row]));
}

function noRepeats(ids: string[]) {
  if (new Set(ids).size !== ids.length) throw new SaleInputError("The same product is on two lines. Put it on one line with the full quantity.");
}

// ---------------------------------------------------------------------------
// Stockists and products
// ---------------------------------------------------------------------------

const stockistSchema = z.object({
  id: z.string().nullish(),
  name: requiredText("A name", 120),
  groupName: optionalText(120),
  dealType: dealSchema,
  sharePct: percentage("the Natlovers share").nullable(),
  taxPct: percentage("the tax"),
  address: optionalText(500),
  contactName: optionalText(120),
  phone: optionalText(60),
  email: optionalText(160),
  deliveryDays: z.number({message: "Enter the delivery time in days."}).int("Delivery time is in whole days.").min(0).max(365, "Delivery time can be up to 365 days."),
  notes: optionalText(2000)
});

export async function saveStockist(body: unknown): Promise<string> {
  const {id, ...values} = parse(stockistSchema, body);
  return unique("There is already a stockist with that name.", async () => {
    const [row] = id
      ? await db.update(stockists).set({...values, updatedAt: new Date()}).where(eq(stockists.id, id)).returning({id: stockists.id})
      : await db.insert(stockists).values(values).returning({id: stockists.id});
    if (!row) throw new SaleInputError("That stockist no longer exists.");
    return row.id;
  });
}

const productSchema = z.object({
  id: z.string().nullish(),
  code: requiredText("A code", 60),
  name: requiredText("A name", 200),
  variant: optionalText(80),
  description: optionalText(2000),
  productSlug: optionalText(300),
  images: z.array(z.string().url().startsWith("https://")).max(8, "Up to 8 photos per product."),
  retailPriceIdr: money("the retail price"),
  vendorPriceIdr: money("the vendor price"),
  status: z.enum(["draft", "validated"])
});

export async function saveProduct(body: unknown): Promise<string> {
  const {id, ...values} = parse(productSchema, body);
  return unique("There is already a product with that code.", async () => {
    const [row] = id
      ? await db.update(stockistProducts).set({...values, updatedAt: new Date()}).where(eq(stockistProducts.id, id)).returning({id: stockistProducts.id})
      : await db.insert(stockistProducts).values(values).returning({id: stockistProducts.id});
    if (!row) throw new SaleInputError("That product no longer exists.");
    return row.id;
  });
}

export async function setArchived(kind: "stockist" | "product", id: string, archived: boolean): Promise<void> {
  const table = kind === "stockist" ? stockists : stockistProducts;
  await db.update(table).set({isActive: !archived, updatedAt: new Date()}).where(eq(table.id, id));
}

// ---------------------------------------------------------------------------
// Deliveries and returns
// ---------------------------------------------------------------------------

const deliverySchema = z.object({
  id: z.string().nullish(),
  idempotencyKey: z.string().min(8).max(100),
  kind: z.enum(["delivery", "return"]),
  stockistId: requiredText("A stockist", 100),
  dealType: dealSchema,
  internalReference: optionalText(160),
  deliveredOn: daySchema,
  note: optionalText(1000),
  items: z.array(z.object({productId: requiredText("A product", 100), quantity: pieces, unitPriceIdr: money("the price")})).min(1, "Add at least one product.").max(200, "At most 200 lines.")
});

export async function saveDelivery(body: unknown, adminEmail: string): Promise<string> {
  const {id, idempotencyKey, items, ...input} = parse(deliverySchema, body);
  noRepeats(items.map((item) => item.productId));
  // Beli putus pieces are the stockist's own, so only consignment pieces come back.
  const values = {...input, dealType: input.kind === "return" ? ("consignment" as const) : input.dealType};
  const existing = async () => (await db.select({id: stockistDeliveries.id}).from(stockistDeliveries).where(eq(stockistDeliveries.idempotencyKey, idempotencyKey)))[0]?.id ?? null;
  const already = id ? null : await existing();
  if (already) return already;
  try {
    return await db.transaction(async (tx) => {
      await lockStockist(tx, values.stockistId);
      const found = await productsById(tx, items.map((item) => item.productId));
      for (const item of items) {
        const product = found.get(item.productId);
        if (!product) throw new SaleInputError("One of the products no longer exists. Choose it again.");
        if (product.status !== "validated") throw new SaleInputError(`${product.name} is still a draft. Validate it on the Products page first.`);
      }
      let deliveryId = id;
      if (deliveryId) {
        const [current] = await tx.select().from(stockistDeliveries).where(eq(stockistDeliveries.id, deliveryId)).for("update");
        if (!current || current.kind !== values.kind) throw new SaleInputError("That delivery no longer exists.");
        if (current.status !== "draft") throw new SaleInputError("This one is already validated and can't be changed.");
        await tx.update(stockistDeliveries).set({...values, updatedAt: new Date()}).where(eq(stockistDeliveries.id, deliveryId));
        await tx.delete(stockistDeliveryItems).where(eq(stockistDeliveryItems.deliveryId, deliveryId));
      } else {
        const number = String(await nextNumber(tx, values.kind)).padStart(5, "0");
        const [row] = await tx
          .insert(stockistDeliveries)
          .values({...values, reference: `${values.kind === "return" ? "NRT" : "NDO"}${number}`, idempotencyKey, createdByEmail: adminEmail})
          .returning({id: stockistDeliveries.id});
        deliveryId = row.id;
      }
      await tx.insert(stockistDeliveryItems).values(items.map((item, position) => ({...item, deliveryId: deliveryId!, position})));
      return deliveryId;
    });
  } catch (error) {
    const winner = !id && isUniqueViolation(error) ? await existing() : null;
    if (!winner) throw error;
    return winner;
  }
}

export async function deleteDelivery(id: string): Promise<void> {
  const rows = await db.delete(stockistDeliveries).where(and(eq(stockistDeliveries.id, id), eq(stockistDeliveries.status, "draft"))).returning({id: stockistDeliveries.id});
  if (!rows.length) throw new SaleInputError("Only a draft can be deleted.");
}

const receivedSchema = z.array(z.object({itemId: z.string(), received: z.number({message: "Enter how many arrived."}).int("Quantities are whole numbers.").min(0, "Pieces can't be below zero.")}));

// The pieces arrived and were counted: from here they are in the stockist's stock (or back out of it),
// and a beli putus delivery becomes a sale. Pressing it twice does nothing the second time.
export async function validateDelivery(id: string, body: unknown, adminEmail: string): Promise<void> {
  const counts = new Map(parse(receivedSchema, body).map((row) => [row.itemId, row.received]));
  await db.transaction(async (tx) => {
    const [peek] = await tx.select({stockistId: stockistDeliveries.stockistId}).from(stockistDeliveries).where(eq(stockistDeliveries.id, id));
    if (!peek) throw new SaleInputError("That delivery no longer exists.");
    const stockist = await lockStockist(tx, peek.stockistId);
    const [delivery] = await tx.select().from(stockistDeliveries).where(eq(stockistDeliveries.id, id)).for("update");
    if (!delivery) throw new SaleInputError("That delivery no longer exists.");
    if (delivery.status === "validated") return;
    if (delivery.stockistId !== stockist.id) throw new SaleInputError("This delivery was just changed. Refresh the page and try again.");
    if (delivery.deliveredOn > jakartaDate()) throw new SaleInputError("Its date is still in the future.");
    const items = await tx.select().from(stockistDeliveryItems).where(eq(stockistDeliveryItems.deliveryId, id)).orderBy(asc(stockistDeliveryItems.position));
    const found = await productsById(tx, items.map((item) => item.productId));
    const lines = items.map((item) => {
      const received = counts.get(item.id);
      const product = found.get(item.productId)!;
      if (received === undefined) throw new SaleInputError("The products on this delivery were just changed. Refresh the page and count again.");
      if (received > item.quantity) throw new SaleInputError(`${product.name}: ${received} received, but only ${item.quantity} sent.`);
      return {...item, received, product};
    });
    if (!lines.some((line) => line.received > 0)) throw new SaleInputError("Nothing was received. Delete the draft instead.");

    const catalogue = await lockProducts(tx, lines.flatMap((line) => (line.product.productSlug ? [line.product.productSlug] : [])));
    const isReturn = delivery.kind === "return";
    if (isReturn) {
      const onHand = await stockAt(tx, stockist.id);
      for (const line of lines) {
        const have = onHand.get(line.productId) ?? 0;
        if (line.received > have) throw new SaleInputError(`${line.product.name}: only ${have} at ${stockist.name}, so ${line.received} can't come back.`);
      }
    }
    const taken = new Map<string, number>();
    for (const line of lines) {
      const slug = line.product.productSlug;
      await tx.update(stockistDeliveryItems).set({received: line.received}).where(eq(stockistDeliveryItems.id, line.id));
      if (!slug || !catalogue.has(slug) || !line.received) continue;
      if (isReturn) await tx.update(products).set({stock: sql`${products.stock} + ${line.received}`}).where(and(eq(products.slug, slug), sql`${products.stock} is not null`));
      else taken.set(line.id, await takeStock(tx, slug, line.received));
    }

    let saleId: string | null = null;
    if (!isReturn && delivery.dealType === "beli_putus") {
      const sold = lines.filter((line) => line.received > 0);
      const total = sold.reduce((sum, line) => sum + line.unitPriceIdr * line.received, 0);
      if (total > 2_000_000_000) throw new SaleInputError("The total is too high for one delivery. Split it into two.");
      const serial = await takeSerial(tx);
      const [sale] = await tx
        .insert(sales)
        .values({
          serial, channel: "beli_putus", source: "delivery", stockistId: stockist.id, soldOn: delivery.deliveredOn, locationId: stockist.locationId, locationName: stockist.name,
          address: stockist.address, buyerName: stockist.contactName, buyerPhone: stockist.phone, buyerEmail: stockist.email, referenceNumber: delivery.reference,
          note: delivery.internalReference, totalIdr: total, payoutIdr: total, recordedByEmail: adminEmail
        })
        .returning({id: sales.id});
      saleId = sale.id;
      await tx.insert(saleItems).values(
        sold.map((line, position) => {
          const amount = line.unitPriceIdr * line.received;
          return {
            saleId: sale.id, stockistProductId: line.productId, productSlug: line.product.productSlug, productName: line.product.name,
            productType: line.product.productSlug ? (catalogue.get(line.product.productSlug)?.productType ?? null) : null,
            sku: skuFor(line.product, catalogue, serial), quantity: line.received, priceIdr: line.unitPriceIdr, imageUrl: line.product.images[0] ?? null,
            stockTaken: taken.get(line.id) ?? 0, position, taxPct: 0, discPct: 0, fixDiscIdr: 0, partnerDiscPct: 0, sharePct: 100,
            netIdr: amount, shareIdr: amount, partnerDiscIdr: 0, payoutIdr: amount
          };
        })
      );
    }
    const now = new Date();
    await tx.update(stockistDeliveries).set({status: "validated", saleId, validatedAt: now, validatedByEmail: adminEmail, updatedAt: now}).where(eq(stockistDeliveries.id, id));
  });
}

function skuFor(product: typeof stockistProducts.$inferSelect, catalogue: Awaited<ReturnType<typeof lockProducts>>, serial: number): string | null {
  const own = product.productSlug ? catalogue.get(product.productSlug)?.productCode : null;
  return own ? saleSku(own, serial) : product.code;
}

// Someone counted the shelf: the records are set to what is really there.
export async function countStock(body: unknown, adminEmail: string): Promise<void> {
  const input = parse(
    z.object({stockistId: z.string(), productId: requiredText("A product", 100), counted: z.number({message: "Enter how many are there."}).int("Quantities are whole numbers.").min(0, "Pieces can't be below zero.").max(9999), note: optionalText(300)}),
    body
  );
  await db.transaction(async (tx) => {
    await lockStockist(tx, input.stockistId);
    const current = (await stockAt(tx, input.stockistId)).get(input.productId) ?? 0;
    if (current === input.counted) throw new SaleInputError(`The records already say ${current}.`);
    await tx.insert(stockistStockCounts).values({...input, delta: input.counted - current, createdByEmail: adminEmail});
  });
}

// ---------------------------------------------------------------------------
// Consignment sales
// ---------------------------------------------------------------------------

const saleSchema = z.object({
  idempotencyKey: z.string().min(8).max(100),
  stockistId: requiredText("A stockist", 100),
  soldOn: soldOnSchema,
  referenceNumber: optionalText(80),
  note: optionalText(1000),
  taxPct: percentage("the tax"),
  sharePct: percentage("the Natlovers share"),
  items: z
    .array(
      z.object({
        productId: requiredText("A product", 100), quantity: pieces, priceIdr: money("the selling price"), discPct: percentage("the discount"),
        fixDiscIdr: money("the fixed discount"), partnerDiscPct: percentage("the part of the discount Natlovers carries")
      })
    )
    .min(1, "Add at least one product.")
    .max(100, "At most 100 lines in one sale.")
});

export async function recordConsignmentSale(body: unknown, adminEmail: string): Promise<string> {
  const input = parse(saleSchema, body);
  noRepeats(input.items.map((item) => item.productId));
  const lines = input.items.map((item) => ({...item, amounts: lineAmounts({...item, taxPct: input.taxPct, sharePct: input.sharePct})}));
  if (lines.some((line) => line.amounts.netIdr < 0)) throw new SaleInputError("A discount is larger than the price it comes off.");
  if (lines.some((line) => line.amounts.payoutIdr < 0)) throw new SaleInputError("The discount Natlovers carries is larger than its share.");
  const total = lines.reduce((sum, line) => sum + line.amounts.netIdr, 0);
  if (lines.reduce((sum, line) => sum + line.amounts.grossIdr, 0) > 2_000_000_000) throw new SaleInputError("The total is too high for one sale. Split it into two.");
  const existing = async () => (await db.select({id: sales.id}).from(sales).where(eq(sales.idempotencyKey, input.idempotencyKey)))[0]?.id ?? null;
  const already = await existing();
  if (already) return already;
  try {
    return await db.transaction(async (tx) => {
      const stockist = await lockStockist(tx, input.stockistId);
      const found = await productsById(tx, lines.map((line) => line.productId));
      const onHand = await stockAt(tx, stockist.id);
      for (const line of lines) {
        const product = found.get(line.productId);
        if (!product) throw new SaleInputError("One of the products no longer exists. Choose it again.");
        const have = onHand.get(line.productId) ?? 0;
        if (line.quantity > have) throw new SaleInputError(`${product.name}: only ${have} at ${stockist.name}. If more are really there, correct the count on the stockist's page first.`);
      }
      const catalogue = await lockProducts(tx, lines.flatMap((line) => found.get(line.productId)!.productSlug ?? []));
      const serial = await takeSerial(tx);
      const [sale] = await tx
        .insert(sales)
        .values({
          serial, channel: "consignment", stockistId: stockist.id, soldOn: input.soldOn, locationId: stockist.locationId, locationName: stockist.name, address: stockist.address,
          referenceNumber: input.referenceNumber, note: input.note, totalIdr: total, payoutIdr: lines.reduce((sum, line) => sum + line.amounts.payoutIdr, 0),
          recordedByEmail: adminEmail, idempotencyKey: input.idempotencyKey
        })
        .returning({id: sales.id});
      await tx.insert(saleItems).values(
        lines.map(({amounts, ...line}, position) => {
          const product = found.get(line.productId)!;
          return {
            saleId: sale.id, stockistProductId: product.id, productSlug: product.productSlug, productName: product.name,
            productType: product.productSlug ? (catalogue.get(product.productSlug)?.productType ?? null) : null,
            sku: skuFor(product, catalogue, serial), quantity: line.quantity, priceIdr: line.priceIdr, imageUrl: product.images[0] ?? null, position,
            taxPct: input.taxPct, sharePct: input.sharePct, discPct: line.discPct, fixDiscIdr: line.fixDiscIdr, partnerDiscPct: line.partnerDiscPct,
            netIdr: amounts.netIdr, shareIdr: amounts.shareIdr, partnerDiscIdr: amounts.partnerDiscIdr, payoutIdr: amounts.payoutIdr
          };
        })
      );
      return sale.id;
    });
  } catch (error) {
    const winner = isUniqueViolation(error) ? await existing() : null;
    if (!winner) throw error;
    return winner;
  }
}

export async function voidStockistSale(id: string, adminEmail: string): Promise<void> {
  await voidManualSale(id, adminEmail);
  // A past sale that was brought in wrong can be brought in again once it is void.
  await db.update(sales).set({importKey: null}).where(and(eq(sales.id, id), eq(sales.status, "void")));
}

// ---------------------------------------------------------------------------
// Bills: one stockist, one month
// ---------------------------------------------------------------------------

const nextMonth = (period: string): string => {
  const [year, month] = period.split("-").map(Number);
  return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
};

// Puts every sale of that month that is not on a bill yet onto a new draft bill.
export async function createBill(body: unknown, adminEmail: string): Promise<string> {
  const {stockistId, month} = parse(z.object({stockistId: requiredText("A stockist", 100), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month.")}), body);
  const period = `${month}-01`;
  return db.transaction(async (tx) => {
    const stockist = await lockStockist(tx, stockistId);
    const rows = await tx
      .select({id: sales.id, payoutIdr: sales.payoutIdr, totalIdr: sales.totalIdr})
      .from(sales)
      .where(and(eq(sales.stockistId, stockistId), eq(sales.status, "confirmed"), ne(sales.source, "import"), isNull(sales.billId), gte(sales.soldOn, period), lt(sales.soldOn, nextMonth(period))))
      .for("update");
    if (!rows.length) throw new SaleInputError(`${stockist.name} has no unbilled sales in ${formatMonth(period)}.`);
    const billDate = jakartaDate();
    const number = `NB${billDate.slice(2, 4)}${billDate.slice(5, 7)}${String(await nextNumber(tx, "bill")).padStart(5, "0")}`;
    const [bill] = await tx
      .insert(stockistBills)
      .values({
        number, stockistId, period, billDate, reference: `Omset ${stockist.name} ${formatMonth(period)}`,
        amountIdr: rows.reduce((sum, row) => sum + (row.payoutIdr ?? row.totalIdr), 0), createdByEmail: adminEmail
      })
      .returning({id: stockistBills.id});
    await tx.update(sales).set({billId: bill.id, updatedAt: new Date()}).where(inArray(sales.id, rows.map((row) => row.id)));
    return bill.id;
  });
}

export async function changeBill(id: string, action: unknown, paidOn: unknown): Promise<void> {
  const step = parse(z.enum(["post", "pay", "unpay", "cancel"]), action);
  await db.transaction(async (tx) => {
    const [bill] = await tx.select().from(stockistBills).where(eq(stockistBills.id, id)).for("update");
    if (!bill) throw new SaleInputError("That bill no longer exists.");
    if (bill.status === "cancelled") throw new SaleInputError("This bill was cancelled.");
    const set = (values: Partial<typeof stockistBills.$inferInsert>) => tx.update(stockistBills).set({...values, updatedAt: new Date()}).where(eq(stockistBills.id, id));
    if (step === "post") await set({status: "posted"});
    if (step === "pay") {
      if (bill.status !== "posted") throw new SaleInputError("Post the bill before marking it as paid.");
      const day = parse(daySchema, paidOn);
      if (day > jakartaDate()) throw new SaleInputError("The payment date can't be in the future.");
      await set({paidOn: day});
    }
    if (step === "unpay") await set({paidOn: null});
    if (step === "cancel") {
      if (bill.paidOn) throw new SaleInputError("This bill is paid. Mark it as unpaid before cancelling it.");
      await set({status: "cancelled"});
      await tx.update(sales).set({billId: null, updatedAt: new Date()}).where(eq(sales.billId, id));
    }
  });
}

// ---------------------------------------------------------------------------
// Notes and files
// ---------------------------------------------------------------------------

export async function addComment(body: unknown, adminEmail: string): Promise<void> {
  const values = parse(z.object({subject: z.enum(["product", "delivery", "bill"]), subjectId: z.string().min(1).max(100), body: requiredText("A note", 2000)}), body);
  await db.insert(stockistComments).values({...values, authorEmail: adminEmail});
}

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function fileType(name: string, bytes: Buffer): string | null {
  const known = documentType(bytes);
  if (known) return known;
  if (/\.xlsx$/i.test(name) && bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return XLSX;
  if (/\.xls$/i.test(name) && bytes.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) return "application/vnd.ms-excel";
  if (/\.csv$/i.test(name) && !bytes.includes(0)) return "text/csv";
  return null;
}

export async function addFile(file: {name: string; bytes: Buffer}, link: {stockistId?: string | null; deliveryId?: string | null; billId?: string | null}, adminEmail: string): Promise<string> {
  if (!file.bytes.length) throw new SaleInputError("That file is empty.");
  if (file.bytes.length > MAX_FILE_BYTES) throw new SaleInputError("That file is over 4 MB.");
  const contentType = fileType(file.name, file.bytes);
  if (!contentType) throw new SaleInputError("Upload a PDF, an Excel or CSV table, or a JPG, PNG or WEBP picture.");
  const fileName = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, "").trim().slice(-150) || "document";
  const [row] = await db
    .insert(stockistFiles)
    .values({stockistId: link.stockistId || null, deliveryId: link.deliveryId || null, billId: link.billId || null, fileName, contentType, sizeBytes: file.bytes.length, data: file.bytes, uploadedByEmail: adminEmail})
    .returning({id: stockistFiles.id});
  return row.id;
}

export async function deleteFile(id: string): Promise<void> {
  await db.delete(stockistFiles).where(eq(stockistFiles.id, id));
}

// ---------------------------------------------------------------------------
// Bringing in tables: products, and past sales from a stockist's own report
// ---------------------------------------------------------------------------

export type ImportResult = {added: number; updated: number; skipped: number; errors: string[]};
const MAX_ROWS = 5000;
const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9%]/g, "");

type Columns = Record<string, number>;
// Finds the row that holds the column names, wherever it is in the first rows of the table.
function findHeader(rows: string[][], names: Record<string, string[]>, needed: string[]): {columns: Columns; start: number} | null {
  for (let index = 0; index < Math.min(rows.length, 10); index++) {
    // Sarinah writes the letter of its formula after some names: "Hak Mitra (%)(F)".
    const cells = rows[index].map((cell) => key(cell.replace(/\(\s*[a-z]\s*\)\s*$/i, "")));
    const columns: Columns = {};
    for (const [field, options] of Object.entries(names)) {
      const at = options.map((option) => cells.indexOf(option)).find((position) => position >= 0);
      if (at !== undefined) columns[field] = at;
    }
    if (needed.every((field) => field in columns)) return {columns, start: index + 1};
  }
  return null;
}

const PRODUCT_COLUMNS = {
  code: ["code", "sku", "productcode", "kode", "kodeproduk", "barcode"], name: ["name", "product", "productname", "namaproduk", "nama"],
  retail: ["retailprice", "hargajual", "price", "retail", "salesprice", "harga"], vendor: ["vendorprice", "vendorprices", "hargavendor", "vendor"],
  variant: ["variant", "productvariant", "varian"], description: ["description", "deskripsi"]
};

export async function importProducts(text: string): Promise<ImportResult> {
  const rows = parseTable(text);
  const header = findHeader(rows, PRODUCT_COLUMNS, ["code", "name", "retail"]);
  if (!header) throw new SaleInputError("The table needs a first row with the column names Code, Name and Retail price.");
  const result: ImportResult = {added: 0, updated: 0, skipped: 0, errors: []};
  const found = new Map<string, typeof stockistProducts.$inferInsert>();
  const body = rows.slice(header.start);
  if (body.length > MAX_ROWS) throw new SaleInputError(`That is more than ${MAX_ROWS.toLocaleString("en-GB")} rows. Bring it in in parts.`);
  body.forEach((cells, index) => {
    const cell = (field: string) => cells[header.columns[field] ?? -1] ?? "";
    const retail = parseRupiah(cell("retail"));
    const vendor = cell("vendor") ? parseRupiah(cell("vendor")) : retail === null ? null : suggestedVendorPrice(retail);
    if (!cell("code") || !cell("name") || retail === null || vendor === null || retail < 0 || vendor < 0 || retail > 1_000_000_000 || vendor > 1_000_000_000) {
      result.errors.push(`Row ${header.start + index + 1}: needs a code, a name and a price.`);
      return;
    }
    const variant = cell("variant").slice(0, 80);
    found.set(cell("code").slice(0, 60), {
      code: cell("code").slice(0, 60), name: cell("name").slice(0, 200), retailPriceIdr: retail, vendorPriceIdr: vendor, status: "validated",
      ...(variant ? {variant} : {}), ...(cell("description") ? {description: cell("description").slice(0, 2000)} : {})
    });
  });
  if (result.errors.length) return result;
  await db.transaction(async (tx) => {
    const known = new Set((await tx.select({code: stockistProducts.code}).from(stockistProducts)).map((row) => row.code));
    const fresh = [...found.values()].filter((row) => !known.has(row.code));
    for (let i = 0; i < fresh.length; i += 200) await tx.insert(stockistProducts).values(fresh.slice(i, i + 200));
    for (const row of found.values()) {
      if (known.has(row.code)) await tx.update(stockistProducts).set({...row, updatedAt: new Date()}).where(eq(stockistProducts.code, row.code));
    }
    result.added = fresh.length;
    result.updated = found.size - fresh.length;
  });
  return result;
}

// The columns of Sarinah's sales report, by name. Without a name row, its own column order is used.
const SALE_COLUMNS = {
  date: ["date", "tanggal", "orderdate"], order: ["noso", "order", "ordernumber", "orderref"], code: ["sku", "code", "kode"], name: ["product", "name", "productname", "namaproduk"],
  location: ["location", "lokasi", "stockist", "hotel"], quantity: ["qty", "quantity", "jumlah"], tax: ["tax%", "tax", "ppn%"], price: ["hargajual", "price", "harga"],
  disc: ["disc%", "discount%"], fixDisc: ["fixdisc", "fixeddiscount"], partnerDisc: ["discmitra%"], share: ["hakmitra%", "share%"], payout: ["setelahdisc", "hakmitrasetelahdisc", "payout"]
};
const SARINAH_ORDER: Columns = {date: 0, order: 1, code: 2, name: 3, location: 4, quantity: 6, tax: 7, price: 8, disc: 10, fixDisc: 11, partnerDisc: 13, share: 14, payout: 17};

type PastLine = {day: string; order: string; code: string; name: string; location: string; quantity: number; price: number; tax: number; disc: number; fixDisc: number; partnerDisc: number; share: number; payout: number | null};

// Past sales, for the year-on-year figures. They get no serial number, move no stock and are never
// offered for billing, and a sale already brought in is skipped.
export async function importSales(text: string, options: {createStockists: boolean; groupName: string | null}, adminEmail: string): Promise<ImportResult> {
  const rows = parseTable(text);
  const header = findHeader(rows, SALE_COLUMNS, ["date", "name", "location", "quantity", "price"]);
  if (!header && !(parseDay(rows[0]?.[0] ?? "") && (rows[0]?.length ?? 0) >= 18)) {
    throw new SaleInputError("The table needs a first row with the column names Date, No. SO, SKU, Product, Location, Qty and Harga Jual, as in Sarinah's sales report.");
  }
  const columns = header?.columns ?? SARINAH_ORDER;
  const start = header?.start ?? 0;
  const body = rows.slice(start);
  if (body.length > MAX_ROWS) throw new SaleInputError(`That is more than ${MAX_ROWS.toLocaleString("en-GB")} rows. Bring it in in parts.`);
  const result: ImportResult = {added: 0, updated: 0, skipped: 0, errors: []};

  const known = await db.select().from(stockists);
  const byName = new Map(known.map((row) => [key(row.name), row]));
  const missing = new Map<string, {name: string; share: number | null; tax: number}>();
  const lines: PastLine[] = [];
  body.forEach((cells, index) => {
    const cell = (field: string) => cells[columns[field] ?? -1] ?? "";
    const label = `Row ${start + index + 1}`;
    const day = parseDay(cell("date"));
    // The totals under the report are not sales.
    if (!cell("date") || /^total/i.test(cell("date"))) return;
    const quantity = parseRupiah(cell("quantity"));
    const price = parseRupiah(cell("price"));
    const location = cell("location");
    const stockist = byName.get(key(location));
    const share = cell("share") ? parsePercent(cell("share")) : (stockist?.sharePct ?? null);
    const tax = cell("tax") ? parsePercent(cell("tax")) : (stockist?.taxPct ?? 11);
    if (!day || day > jakartaDate()) return void result.errors.push(`${label}: "${cell("date")}" is not a past date.`);
    if (!location) return void result.errors.push(`${label}: the location is empty.`);
    if (!cell("name") || quantity === null || quantity < 1 || quantity > 9999 || price === null || price < 0 || price * quantity > 2_000_000_000) return void result.errors.push(`${label}: needs a product, a quantity and a price.`);
    if (share === null || tax === null || share > 100 || tax > 100) return void result.errors.push(`${label}: needs the Hak Mitra (%), or a share set for ${location}.`);
    if (!stockist) missing.set(key(location), {name: location, share, tax});
    lines.push({
      day, order: cell("order").slice(0, 80), code: cell("code").slice(0, 60), name: cell("name").slice(0, 200), location: key(location), quantity, price, tax, share,
      disc: parsePercent(cell("disc")) ?? 0, fixDisc: parseRupiah(cell("fixDisc")) ?? 0, partnerDisc: parsePercent(cell("partnerDisc")) ?? 0, payout: parseRupiah(cell("payout"))
    });
  });
  if (missing.size && !options.createStockists) result.errors.unshift(`Not a stockist yet: ${[...missing.values()].map((row) => row.name).join(", ")}. Add them, or tick the box to have them added.`);
  if (!lines.length && !result.errors.length) result.errors.push("No sales were found in that table.");
  if (result.errors.length) return result;

  // Lines with the same order number, day and place are one sale. Without an order number each line is its own.
  const groups = new Map<string, PastLine[]>();
  const seen = new Map<string, number>();
  for (const line of lines) {
    let id = [line.location, line.day, line.order].join("|");
    if (!line.order) {
      id = [line.location, line.day, line.code || line.name, line.quantity, line.price].join("|");
      const times = (seen.get(id) ?? 0) + 1;
      seen.set(id, times);
      id = `${id}|${times}`;
    }
    groups.set(id, [...(groups.get(id) ?? []), line]);
  }

  await db.transaction(async (tx) => {
    // One import at a time, so two people bringing in the same report can't collide.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('stockist-import'))`);
    for (const [id, row] of missing) {
      const [made] = await tx
        .insert(stockists)
        .values({name: row.name.slice(0, 120), groupName: options.groupName?.trim().slice(0, 120) || null, sharePct: row.share, taxPct: row.tax})
        .onConflictDoUpdate({target: stockists.name, set: {updatedAt: new Date()}})
        .returning();
      byName.set(id, made);
    }
    const codes = new Map((await tx.select({id: stockistProducts.id, code: stockistProducts.code}).from(stockistProducts)).map((row) => [row.code, row.id]));
    const newProducts = new Map(lines.filter((line) => line.code && !codes.has(line.code)).map((line) => [line.code, line]));
    const productRows = [...newProducts.values()].map((line) => ({code: line.code, name: line.name, retailPriceIdr: line.price, vendorPriceIdr: suggestedVendorPrice(line.price), status: "validated"}));
    for (let i = 0; i < productRows.length; i += 200) {
      for (const row of await tx.insert(stockistProducts).values(productRows.slice(i, i + 200)).returning({id: stockistProducts.id, code: stockistProducts.code})) codes.set(row.code, row.id);
    }
    const entries = [...groups].map(([groupId, group]) => {
      const stockist = byName.get(group[0].location)!;
      const items = group.map((line) => {
        const amounts = lineAmounts({quantity: line.quantity, priceIdr: line.price, discPct: line.disc, fixDiscIdr: line.fixDisc, taxPct: line.tax, sharePct: line.share, partnerDiscPct: line.partnerDisc});
        // The report's own figure is what was really paid.
        return {line, amounts: {...amounts, payoutIdr: line.payout ?? amounts.payoutIdr}};
      });
      return {
        items,
        sale: {
          channel: "consignment", source: "import", importKey: `${stockist.id}|${groupId}`, stockistId: stockist.id, soldOn: group[0].day, locationId: stockist.locationId, locationName: stockist.name,
          address: stockist.address, referenceNumber: group[0].order || null, totalIdr: items.reduce((sum, item) => sum + item.amounts.netIdr, 0),
          payoutIdr: items.reduce((sum, item) => sum + item.amounts.payoutIdr, 0), recordedByEmail: adminEmail
        }
      };
    });
    for (let i = 0; i < entries.length; i += 200) {
      const part = entries.slice(i, i + 200);
      const saved = await tx.insert(sales).values(part.map((entry) => entry.sale)).onConflictDoNothing({target: sales.importKey}).returning({id: sales.id, importKey: sales.importKey});
      const ids = new Map(saved.map((row) => [row.importKey, row.id]));
      const itemRows = part.flatMap(({sale, items}) => {
        const saleId = ids.get(sale.importKey);
        return !saleId ? [] : items.map(({line, amounts}, position) => ({
          saleId, stockistProductId: line.code ? codes.get(line.code)! : null, productName: line.name, sku: line.code || null, quantity: line.quantity, priceIdr: line.price, position,
          taxPct: line.tax, sharePct: line.share, discPct: line.disc, fixDiscIdr: line.fixDisc, partnerDiscPct: line.partnerDisc,
          netIdr: amounts.netIdr, shareIdr: amounts.shareIdr, partnerDiscIdr: amounts.partnerDiscIdr, payoutIdr: amounts.payoutIdr
        }));
      });
      for (let j = 0; j < itemRows.length; j += 200) await tx.insert(saleItems).values(itemRows.slice(j, j + 200));
      result.added += saved.length;
      result.skipped += part.length - saved.length;
    }
  });
  return result;
}
