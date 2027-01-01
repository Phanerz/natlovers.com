import {and, asc, count, desc, eq, gte, inArray, lte, ne, or, sql, type SQL} from "drizzle-orm";
import {z} from "zod";
import {bagMaterials, shopProductTypes, shopShapes, shopSizes} from "@/app/catalogue/shop-data";
import type {ShopMaterial, ShopProductType, ShopShape, ShopSize} from "@/app/catalogue/shop-data";
import {db, locations, orderItems, orders, products, saleChanges, saleCounter, saleDocuments, saleItems, sales, users} from "@/lib/db";
import {inBoth, rateOn} from "@/lib/rates";
import {describeChanges} from "@/lib/sale-changes";
import {isSalesPeriod, salesSpan} from "@/lib/sales-periods";
import type {Tx} from "@/lib/limits";
import {buildSku, skuProblem} from "@/lib/product-sku";
import {
  MAX_DOCUMENTS_PER_SALE,
  MAX_DOCUMENT_BYTES,
  discountedPrice,
  fileType,
  isHotelChannel,
  jakartaDate,
  manualSaleChannels,
  notaDay,
  notaNumber,
  saleDocumentKinds,
  saleName,
  saleChannelLabels,
  saleSku,
  type SaleChannel,
  type SaleDocumentKind,
  type SaleDocumentView,
  type SaleFormData,
  type SaleView,
  type SalesListData
} from "@/lib/sale-shared";

// A refusal the admin can act on. Its message is safe to show; no other error message is.
export class SaleInputError extends Error {}
export class SaleNotFoundError extends SaleInputError {
  constructor() {
    super("Sale not found.");
  }
}

// The next serial number. The row stays locked until the surrounding transaction ends, so two sales
// recorded at the same moment queue up, and a sale that fails gives its number back.
export async function takeSerial(tx: Tx): Promise<number> {
  const [row] = await tx
    .insert(saleCounter)
    .values({id: "default", lastSerial: 1})
    .onConflictDoUpdate({target: saleCounter.id, set: {lastSerial: sql`${saleCounter.lastSerial} + 1`}})
    .returning({serial: saleCounter.lastSerial});
  return row.serial;
}

// Puts a name to the changes the database writes down for this transaction (the triggers in migration 0047).
export const actingAs = (tx: Tx, adminEmail: string) => tx.execute(sql`select set_config('natlovers.admin', ${adminEmail}, true)`);

// The next free nota number of a day. Numbers of voided sales are not given out again.
export async function nextNota(on: Tx | typeof db, soldOn: string): Promise<string> {
  const day = notaDay(soldOn);
  const [row] = await on.execute<{last: number}>(sql`
    select coalesce(max(substring(reference_number from '^[0-9]{6}-([0-9]{1,6})$')::int), 0) as last from sales where reference_number like ${`${day}-%`}`);
  return notaNumber(soldOn, row.last + 1);
}

// One nota, one sale: the same number on two sales usually means the same sale was logged twice.
async function checkNota(tx: Tx, nota: string | null, ownId: string | null): Promise<void> {
  if (!nota) return;
  const [other] = await tx
    .select({number: sales.number, referenceNumber: sales.referenceNumber, buyerName: sales.buyerName, soldOn: sales.soldOn})
    .from(sales)
    .where(and(eq(sales.channel, "direct"), eq(sales.status, "confirmed"), sql`lower(${sales.referenceNumber}) = lower(${nota})`, ownId ? ne(sales.id, ownId) : undefined))
    .limit(1);
  if (other) throw new SaleInputError(`Nota ${nota} is already on sale ${saleName(other)} (${other.buyerName ?? "no name"}, ${other.soldOn}). Check that it isn't the same sale, or give this one another nota number.`);
}

type CatalogueRow = {slug: string; name: string; productType: string; productCode: string | null; images: string[] | null};

// Locks the products being sold, always in the same order, so two sales can never block each other.
export async function lockProducts(tx: Tx, slugs: string[]): Promise<Map<string, CatalogueRow>> {
  if (!slugs.length) return new Map();
  const rows = await tx
    .select({slug: products.slug, name: products.name, productType: products.productType, productCode: products.productCode, images: products.images})
    .from(products)
    .where(inArray(products.slug, [...new Set(slugs)]))
    .orderBy(asc(products.slug))
    .for("update");
  return new Map(rows.map((row) => [row.slug, row]));
}

// Takes sold pieces off a product that tracks its stock, never below zero. Returns how many came off.
export async function takeStock(tx: Tx, slug: string, quantity: number): Promise<number> {
  const [row] = await tx.select({stock: products.stock}).from(products).where(eq(products.slug, slug));
  const taken = Math.min(Math.max(row?.stock ?? 0, 0), quantity);
  if (taken > 0) {
    await tx.update(products).set({stock: sql`${products.stock} - ${taken}`}).where(eq(products.slug, slug));
  }
  return taken;
}

// Called by markOrderPaid inside its transaction, once per order, when payment is confirmed: takes
// the next number, stamps it on every piece, reduces stock and keeps who and where it is going to.
export async function recordWebsiteSale(tx: Tx, orderId: string, adminEmail: string): Promise<void> {
  const [row] = await tx
    .select({order: orders, email: users.email})
    .from(orders)
    .leftJoin(users, eq(orders.userId, users.id))
    .where(eq(orders.id, orderId));
  const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.id));
  const catalogue = await lockProducts(tx, lines.map((line) => line.productSlug));
  const taken = new Map<string, number>();
  for (const line of lines) {
    taken.set(line.id, catalogue.has(line.productSlug) ? await takeStock(tx, line.productSlug, line.quantity) : 0);
  }

  const serial = await takeSerial(tx);
  const {order} = row;
  const [sale] = await tx
    .insert(sales)
    .values({
      serial,
      channel: "website",
      orderId,
      orderRef: order.orderRef,
      soldOn: jakartaDate(order.confirmedAt ?? new Date()),
      buyerName: order.shippingRecipientName,
      buyerPhone: order.shippingPhone,
      buyerEmail: row.email,
      address: [order.shippingStreet, order.shippingCity, order.shippingProvince, order.shippingPostalCode, order.shippingCountry].filter(Boolean).join(", "),
      currency: order.currency,
      totalIdr: order.totalIdr,
      totalUsdCents: order.totalUsdCents,
      recordedByEmail: adminEmail
    })
    .returning({id: sales.id});
  if (!lines.length) return;
  await tx.insert(saleItems).values(
    lines.map((line, position) => {
      const product = catalogue.get(line.productSlug);
      return {
        saleId: sale.id,
        orderItemId: line.id,
        productSlug: line.productSlug,
        productName: line.productName,
        productType: product?.productType ?? null,
        sku: saleSku(product?.productCode, serial),
        quantity: line.quantity,
        priceIdr: line.priceIdr,
        priceUsdCents: line.priceUsdCents,
        imageUrl: line.imageUrl ?? product?.images?.[0] ?? null,
        stockTaken: taken.get(line.id) ?? 0,
        position
      };
    })
  );
}

// ---------------------------------------------------------------------------
// Sales logged by hand
// ---------------------------------------------------------------------------

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep each text field under ${max} characters.`)
    .nullish()
    .transform((value) => value || null);

export const soldOnSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date of the sale.")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value) && value >= "2000-01-01";
  }, "Pick a real date.")
  .refine((value) => value <= jakartaDate(), "The date of the sale can't be in the future.");

const detailsSchema = z.object({
  channel: z.enum(manualSaleChannels as [string, ...string[]], {message: "Choose what kind of sale this is."}),
  soldOn: soldOnSchema,
  locationId: optionalText(100),
  buyerName: optionalText(160),
  buyerPhone: optionalText(60),
  address: optionalText(500),
  referenceNumber: optionalText(80),
  // The nota number on the form is the suggested one, so the sale takes the next free one when it is saved.
  autoNota: z.boolean().default(false),
  note: optionalText(1000)
});

const wholePrice = z
  .number({message: "Enter a price for every product."})
  .int("Prices are whole rupiah.")
  .min(0, "A price can't be below zero.")
  .max(1_000_000_000, "That price is too high.");
const quantitySchema = z.number({message: "Enter a quantity for every product."}).int("Quantities are whole numbers.").min(1, "Each product needs a quantity of at least 1.").max(999, "At most 999 of one product per line.");

// priceIdr is the price of one piece before the discount.
const lineFields = {
  quantity: quantitySchema,
  priceIdr: wholePrice,
  discount: z
    .object({
      kind: z.enum(["percent", "rupiah"]),
      value: z.number({message: "Enter the discount as a number."}).min(0, "A discount can't be below zero.").max(1_000_000_000, "That discount is too high.")
    })
    .nullish()
};
const itemSchema = z.union([
  z.object({productSlug: z.string().min(1), ...lineFields}),
  z.object({
    custom: z.object({
      productType: z.enum(shopProductTypes as [ShopProductType, ...ShopProductType[]]),
      name: z.string().trim().min(1, "Give every product a name.").max(160, "Product names can be up to 160 characters."),
      // Empty for a piece that gets no SKU of its own. It is then known by the sale number alone.
      design: z.string().max(20).default(""),
      variant: z.string().max(5).default("1"),
      material: z.enum(bagMaterials as [ShopMaterial, ...ShopMaterial[]]).nullable().default(null),
      shape: z.enum(shopShapes as [ShopShape, ...ShopShape[]]).nullable().default(null),
      size: z.enum(shopSizes as [ShopSize, ...ShopSize[]]).nullable().default(null)
    }),
    ...lineFields
  })
]);

const createSchema = detailsSchema.extend({
  idempotencyKey: z.string().min(8).max(100),
  items: z.array(z.unknown()).min(1, "Add at least one product.").max(50, "At most 50 lines in one sale.")
});

export function parse<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new SaleInputError(result.error.issues[0]?.message ?? "Check the form and try again.");
  return result.data;
}

// Each kind of line is checked by its own schema, so the message names the real problem.
function parseItem(value: unknown) {
  const isCustom = Boolean(value && typeof value === "object" && "custom" in value);
  const item = parse(itemSchema.options[isCustom ? 1 : 0] as z.ZodType<z.infer<typeof itemSchema>, z.ZodTypeDef, unknown>, value);
  const discount = item.discount && item.discount.value > 0 ? item.discount : null;
  if (discount?.kind === "percent" && discount.value > 100) throw new SaleInputError("A discount can't be over 100%.");
  if (discount?.kind === "rupiah" && !Number.isInteger(discount.value)) throw new SaleInputError("Discounts in rupiah are whole rupiah.");
  const finalIdr = discountedPrice(item.priceIdr, discount);
  if (finalIdr < 0) throw new SaleInputError("A discount is larger than the price it comes off.");
  return {...item, finalIdr, listPriceIdr: discount ? item.priceIdr : null, discPct: discount?.kind === "percent" ? discount.value : null};
}

type Details = z.infer<typeof detailsSchema>;

// Who it was sold to, or which hotel on the map it went to. The hotel's name and address are copied in.
async function resolveDestination(tx: Tx, details: Details, current?: {locationId: string | null; locationName: string | null; address: string | null}) {
  if (!isHotelChannel(details.channel)) {
    if (!details.buyerName) throw new SaleInputError("Enter who it was sold to.");
    return {locationId: null, locationName: null, address: details.address};
  }
  // The hotel has since been removed from the map: the record keeps the name it already has.
  if (!details.locationId && current && !current.locationId && current.locationName) {
    return {locationId: null, locationName: current.locationName, address: current.address};
  }
  if (!details.locationId) throw new SaleInputError("Choose the hotel it was sent to.");
  if (current && details.locationId === current.locationId) {
    return {locationId: current.locationId, locationName: current.locationName, address: current.address};
  }
  const [hotel] = await tx.select().from(locations).where(and(eq(locations.id, details.locationId), eq(locations.type, "stockist")));
  if (!hotel) throw new SaleInputError("That hotel is no longer on the map. Refresh the page and choose again.");
  return {locationId: hotel.id, locationName: hotel.name, address: [hotel.addressLine1, hotel.addressLine2].filter(Boolean).join(", ")};
}

export const isUniqueViolation = (error: unknown): boolean => {
  const e = error as {code?: string; cause?: {code?: string}} | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
};

export async function createManualSale(body: unknown, adminEmail: string): Promise<SaleView> {
  const input = parse(createSchema, body);
  const items = input.items.map(parseItem);
  const totalIdr = items.reduce((sum, item) => sum + item.finalIdr * item.quantity, 0);
  if (totalIdr > 2_000_000_000) throw new SaleInputError("The total is too high for one sale. Split it into two.");

  const existingId = async () => {
    const [row] = await db.select({id: sales.id}).from(sales).where(eq(sales.idempotencyKey, input.idempotencyKey));
    return row?.id ?? null;
  };

  let saleId = await existingId();
  if (!saleId) {
    try {
      saleId = await db.transaction(async (tx) => {
        const destination = await resolveDestination(tx, input);
        const catalogue = await lockProducts(tx, items.flatMap((item) => ("productSlug" in item ? [item.productSlug] : [])));
        const taken: number[] = [];
        for (const item of items) {
          if ("productSlug" in item && !catalogue.has(item.productSlug)) {
            throw new SaleInputError("One of the products is no longer in the catalogue. Refresh the page and choose again.");
          }
          if ("custom" in item && item.custom.design) {
            const problem = skuProblem({...item.custom, registration: ""});
            if (problem) throw new SaleInputError(`${item.custom.name}: ${problem}`);
          }
          taken.push("productSlug" in item ? await takeStock(tx, item.productSlug, item.quantity) : 0);
        }

        // From here on sales are saved one at a time, so no two can take the same sale or nota number.
        const serial = await takeSerial(tx);
        const referenceNumber = input.autoNota ? await nextNota(tx, input.soldOn) : input.referenceNumber;
        if (input.channel === "direct" && !input.autoNota) await checkNota(tx, referenceNumber, null);
        const [sale] = await tx
          .insert(sales)
          .values({
            serial,
            channel: input.channel,
            soldOn: input.soldOn,
            ...destination,
            buyerName: input.buyerName,
            buyerPhone: input.buyerPhone,
            referenceNumber,
            note: input.note,
            totalIdr,
            recordedByEmail: adminEmail,
            idempotencyKey: input.idempotencyKey
          })
          .returning({id: sales.id});
        await tx.insert(saleItems).values(
          items.map((item, position) => {
            const shared = {saleId: sale.id, quantity: item.quantity, priceIdr: item.finalIdr, listPriceIdr: item.listPriceIdr, discPct: item.discPct, stockTaken: taken[position], position};
            if ("custom" in item) {
              const code = item.custom.design ? buildSku({...item.custom, registration: ""}) : null;
              return {...shared, productName: item.custom.name, productType: item.custom.productType, sku: saleSku(code, serial)};
            }
            const product = catalogue.get(item.productSlug)!;
            return {
              ...shared,
              productSlug: product.slug,
              productName: product.name,
              productType: product.productType,
              sku: saleSku(product.productCode, serial),
              imageUrl: product.images?.[0] ?? null
            };
          })
        );
        return sale.id;
      });
    } catch (error) {
      // The same form was saved twice at the same moment: the other save won, and this one was undone.
      const winner = isUniqueViolation(error) ? await existingId() : null;
      if (!winner) throw error;
      saleId = winner;
    }
  }
  return (await getSale(saleId))!;
}

// Corrects who, where, when and the notes. What was sold and its number never change: a wrong
// product means voiding the sale and logging it again.
export async function updateManualSale(id: string, body: unknown, adminEmail = ""): Promise<SaleView> {
  const input = parse(detailsSchema, body);
  await db.transaction(async (tx) => {
    await actingAs(tx, adminEmail);
    const [sale] = await tx.select().from(sales).where(eq(sales.id, id)).for("update");
    if (!sale) throw new SaleNotFoundError();
    if (sale.channel === "website") throw new SaleInputError("A website sale follows its order and can't be edited here.");
    if (sale.stockistId) throw new SaleInputError("This sale belongs to the stockist portal and is looked after there.");
    if (sale.status === "void") throw new SaleInputError("This sale was voided and can't be edited.");
    const destination = await resolveDestination(tx, input, sale);
    if (input.channel === "direct" && input.referenceNumber !== sale.referenceNumber) {
      // The same lock a new sale takes, so a nota number can't be used by both.
      await tx.select({id: saleCounter.id}).from(saleCounter).for("update");
      await checkNota(tx, input.referenceNumber, id);
    }
    await tx
      .update(sales)
      .set({
        channel: input.channel,
        soldOn: input.soldOn,
        ...destination,
        buyerName: input.buyerName,
        buyerPhone: input.buyerPhone,
        referenceNumber: input.referenceNumber,
        note: input.note,
        updatedAt: new Date()
      })
      .where(eq(sales.id, id));
  });
  return (await getSale(id))!;
}

// For a sale logged by mistake or returned. It stays in the list with its number, which is never
// given out again, and the stock it took goes back. Voiding twice does nothing the second time.
export async function voidManualSale(id: string, adminEmail: string): Promise<SaleView> {
  await db.transaction(async (tx) => {
    await actingAs(tx, adminEmail);
    const [sale] = await tx.select().from(sales).where(eq(sales.id, id)).for("update");
    if (!sale) throw new SaleNotFoundError();
    if (sale.channel === "website") throw new SaleInputError("A website sale follows its order and can't be voided here.");
    if (sale.status === "void") return;
    if (sale.billId) throw new SaleInputError("This sale is on a bill. Cancel the bill first, then the sale.");
    if (sale.paid) throw new SaleInputError("This sale is marked as paid. Mark it as not paid first.");
    const lines = await tx.select().from(saleItems).where(eq(saleItems.saleId, id));
    await lockProducts(tx, lines.flatMap((line) => (line.productSlug ? [line.productSlug] : [])));
    for (const line of lines) {
      if (!line.productSlug || !line.stockTaken) continue;
      await tx
        .update(products)
        .set({stock: sql`${products.stock} + ${line.stockTaken}`})
        .where(and(eq(products.slug, line.productSlug), sql`${products.stock} is not null`));
    }
    const now = new Date();
    await tx.update(sales).set({status: "void", voidedAt: now, voidedByEmail: adminEmail, updatedAt: now}).where(eq(sales.id, id));
  });
  return (await getSale(id))!;
}

// ---------------------------------------------------------------------------
// Proof files
// ---------------------------------------------------------------------------

export async function addSaleDocument(saleId: string, file: {name: string; bytes: Buffer}, kind: unknown, adminEmail: string): Promise<SaleDocumentView> {
  if (!saleDocumentKinds.includes(kind as SaleDocumentKind)) throw new SaleInputError("Choose what kind of proof this is.");
  if (!file.bytes.length) throw new SaleInputError("That file is empty.");
  if (file.bytes.length > MAX_DOCUMENT_BYTES) throw new SaleInputError("That file is over 4 MB.");
  const contentType = fileType(file.name, file.bytes);
  if (!contentType) throw new SaleInputError("Upload a PDF or a JPG, PNG or WEBP picture, or an Excel or CSV table.");
  const fileName = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, "").trim().slice(-150) || "proof";

  return db.transaction(async (tx) => {
    const [sale] = await tx.select({id: sales.id}).from(sales).where(eq(sales.id, saleId)).for("update");
    if (!sale) throw new SaleNotFoundError();
    const [{value}] = await tx.select({value: count()}).from(saleDocuments).where(eq(saleDocuments.saleId, saleId));
    if (value >= MAX_DOCUMENTS_PER_SALE) throw new SaleInputError(`A sale can hold up to ${MAX_DOCUMENTS_PER_SALE} files.`);
    const [row] = await tx
      .insert(saleDocuments)
      .values({saleId, kind: kind as string, fileName, contentType, sizeBytes: file.bytes.length, data: file.bytes, uploadedByEmail: adminEmail})
      .returning(documentColumns);
    return toDocumentView(row);
  });
}

export async function getSaleDocument(saleId: string, documentId: string) {
  const [row] = await db
    .select({fileName: saleDocuments.fileName, contentType: saleDocuments.contentType, data: saleDocuments.data})
    .from(saleDocuments)
    .where(and(eq(saleDocuments.id, documentId), eq(saleDocuments.saleId, saleId)));
  return row ?? null;
}

export async function deleteSaleDocument(saleId: string, documentId: string, adminEmail = ""): Promise<boolean> {
  return db.transaction(async (tx) => {
    await actingAs(tx, adminEmail);
    const rows = await tx
      .delete(saleDocuments)
      .where(and(eq(saleDocuments.id, documentId), eq(saleDocuments.saleId, saleId)))
      .returning({id: saleDocuments.id});
    return rows.length > 0;
  });
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

// Everything about a file except the file itself, so a list never loads the files.
const documentColumns = {
  id: saleDocuments.id,
  saleId: saleDocuments.saleId,
  kind: saleDocuments.kind,
  fileName: saleDocuments.fileName,
  contentType: saleDocuments.contentType,
  sizeBytes: saleDocuments.sizeBytes,
  createdAt: saleDocuments.createdAt
};

function toDocumentView(row: {id: string; kind: string; fileName: string; contentType: string; sizeBytes: number; createdAt: Date}): SaleDocumentView {
  return {id: row.id, kind: row.kind as SaleDocumentKind, fileName: row.fileName, contentType: row.contentType, sizeBytes: row.sizeBytes, createdAt: row.createdAt.toISOString()};
}

async function toViews(rows: (typeof sales.$inferSelect)[]): Promise<SaleView[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const [rateRows, itemRows, documentRows, changeRows] = await Promise.all([
    db.select({id: sales.id, rate: rateOn(sales.soldOn)}).from(sales).where(inArray(sales.id, ids)),
    db.select().from(saleItems).where(inArray(saleItems.saleId, ids)).orderBy(asc(saleItems.position)),
    db.select(documentColumns).from(saleDocuments).where(inArray(saleDocuments.saleId, ids)).orderBy(asc(saleDocuments.createdAt)),
    db.select().from(saleChanges).where(inArray(saleChanges.saleId, ids)).orderBy(desc(saleChanges.id))
  ]);
  const rates = new Map(rateRows.map((row) => [row.id, row.rate]));
  const bySale = <T extends {saleId: string}>(list: T[]) => {
    const map = new Map<string, T[]>();
    for (const entry of list) map.set(entry.saleId, [...(map.get(entry.saleId) ?? []), entry]);
    return (id: string) => map.get(id) ?? [];
  };
  const itemsOf = bySale(itemRows);
  const documentsOf = bySale(documentRows);
  const changesOf = bySale(changeRows);
  return rows.map((row) => ({
    id: row.id,
    serial: row.serial,
    number: row.number,
    channel: row.channel as SaleChannel,
    status: row.status === "void" ? "void" : "confirmed",
    orderRef: row.orderRef,
    soldOn: row.soldOn,
    stockistId: row.stockistId,
    locationId: row.locationId,
    locationName: row.locationName,
    buyerName: row.buyerName,
    buyerPhone: row.buyerPhone,
    buyerEmail: row.buyerEmail,
    address: row.address,
    referenceNumber: row.referenceNumber,
    note: row.note,
    currency: row.currency,
    totalIdr: row.totalIdr,
    totalUsdCents: row.totalUsdCents,
    rate: rates.get(row.id) ?? null,
    recordedByEmail: row.recordedByEmail,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    voidedByEmail: row.voidedByEmail,
    createdAt: row.createdAt.toISOString(),
    items: itemsOf(row.id).map(({id, productSlug, productName, productType, sku, quantity, priceIdr, priceUsdCents, listPriceIdr, discPct, imageUrl}) => ({
      id, productSlug, productName, productType, sku, quantity, priceIdr, priceUsdCents, listPriceIdr, discPct, imageUrl
    })),
    documents: documentsOf(row.id).map(toDocumentView),
    changes: describeChanges(changesOf(row.id))
  }));
}

export async function getSale(id: string): Promise<SaleView | null> {
  const [view] = await toViews(await db.select().from(sales).where(eq(sales.id, id)));
  return view ?? null;
}

// The filters of the Sales page. Searching, filtering and paging all happen in the database, so the page
// stays as quick with a hundred thousand sales as with ten.
export type SalesFilters = {q?: string | null; side?: string | null; place?: string | null; period?: string | null; page?: number; size?: number};

function salesFilter({q, side, place, period}: SalesFilters): SQL | undefined {
  const like = (word: string) => `%${word.replace(/[\\%_]/g, "\\$&")}%`;
  const words = (q ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  const span = isSalesPeriod(period) ? salesSpan(period, jakartaDate()).now : null;
  // A phone number is found however it is typed: 0812 3456, 62812... or +62 812-3456.
  const digits = (q ?? "").replace(/\D/g, "");
  const phone = /^\s*(\+|0|62)[\d\s()+-]*$/.test(q ?? "") && digits.length >= 5 ? digits.replace(/^0/, "62") : null;
  const byWords = and(
    ...words.map((word) => {
      const found = like(word);
      return sql`(concat_ws(' ', ${sales.number}, ${sales.orderRef}, ${sales.locationName}, ${sales.buyerName}, ${sales.buyerPhone}, ${sales.buyerEmail}, ${sales.address}, ${sales.referenceNumber}, ${sales.note}) ilike ${found}
        ${/^\d{1,6}$/.test(word) ? sql`or ${sales.serial} = ${Number(word)}` : sql``}
        or exists (select 1 from sale_items i where i.sale_id = ${sales.id} and concat_ws(' ', i.product_name, i.sku) ilike ${found}))`;
    })
  );
  return and(
    phone ? or(byWords, sql`regexp_replace(${sales.buyerPhone}, '[^0-9]', '', 'g') like ${`%${phone}%`}`) : byWords,
    side === "retail" ? inArray(sales.channel, ["website", "direct"]) : side === "stockist" ? inArray(sales.channel, ["beli_putus", "consignment"]) : undefined,
    place ? eq(sales.locationName, place) : undefined,
    span ? and(gte(sales.soldOn, span.from), lte(sales.soldOn, span.to)) : undefined
  );
}

// The first year with a sale in it, which is how far back the periods to choose from go.
export async function firstSaleYear(): Promise<number | null> {
  const [row] = await db.select({year: sql<number | null>`extract(year from min(${sales.soldOn}))::int`}).from(sales).where(eq(sales.status, "confirmed"));
  return row.year;
}

export async function listSales(filters: SalesFilters = {}): Promise<SalesListData> {
  const size = Math.min(Math.max(filters.size ?? 10, 1), 100);
  const where = salesFilter(filters);
  const worth = inBoth({currency: sales.currency, rate: rateOn(sales.soldOn), idr: sql`coalesce(${sales.payoutIdr}, ${sales.totalIdr})`, usdCents: sales.totalUsdCents});
  const counts = sql`${sales.status} = 'confirmed'`;
  const [[sum], placeRows, firstYear] = await Promise.all([
    db
      .select({
        total: count(), confirmed: sql<number>`(count(*) filter (where ${counts}))::int`,
        idr: sql<number>`coalesce(sum(${worth.idr}) filter (where ${counts}), 0)::float8`, usd: sql<number | null>`(sum(${worth.usd}) filter (where ${counts}))::float8`
      })
      .from(sales)
      .where(where),
    db.selectDistinct({name: sales.locationName}).from(sales).where(sql`${sales.locationName} is not null`).orderBy(asc(sales.locationName)),
    firstSaleYear()
  ]);
  // A page that no longer exists, after a filter or a removal, becomes the last one.
  const page = Math.min(Math.max(filters.page ?? 1, 1), Math.max(1, Math.ceil(sum.total / size)));
  const rows = await db.select().from(sales).where(where).orderBy(desc(sales.soldOn), desc(sales.createdAt), desc(sales.serial), asc(sales.id)).limit(size).offset((page - 1) * size);
  return {sales: await toViews(rows), total: sum.total, confirmed: sum.confirmed, revenue: {idr: sum.idr, usd: sum.usd ?? (sum.idr ? null : 0)}, page, firstYear, places: placeRows.flatMap((row) => row.name ?? [])};
}

// The same list as a table, one line for each product sold.
export async function exportSales(filters: SalesFilters): Promise<(string | number | null)[][]> {
  const rows = await db
    .select({sale: sales, item: saleItems})
    .from(sales)
    .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(salesFilter(filters))
    .orderBy(asc(sales.soldOn), asc(sales.createdAt), asc(sales.id), asc(saleItems.position))
    .limit(100_000);
  return [
    ["Date", "Sale number", "Nota number", "Website order", "Kind", "Status", "Buyer", "Phone", "Email", "Outlet", "Address", "Product", "SKU", "Quantity", "Price before discount (Rp)", "Discount (%)", "Price sold (Rp)", "Line total (Rp)", "Currency paid", "Price sold (USD)", "Note", "Logged by", "Logged at (UTC)"],
    ...rows.map(({sale, item}) => [
      sale.soldOn, sale.number, sale.referenceNumber, sale.orderRef, saleChannelLabels[sale.channel as SaleChannel] ?? sale.channel, sale.status === "void" ? "Void" : "Confirmed", sale.buyerName, sale.buyerPhone, sale.buyerEmail, sale.locationName, sale.address,
      item.productName, item.sku, item.quantity, item.listPriceIdr ?? item.priceIdr, item.discPct, item.priceIdr, item.netIdr ?? item.priceIdr * item.quantity, sale.currency, item.priceUsdCents === null ? null : item.priceUsdCents / 100, sale.note, sale.recordedByEmail, sale.createdAt.toISOString().slice(0, 19).replace("T", " ")
    ])
  ];
}

// What the form for a new sale needs.
export async function getSaleFormData(): Promise<SaleFormData> {
  const [productRows, [counter], nota] = await Promise.all([
    db
      .select({
        slug: products.slug,
        name: products.name,
        productType: products.productType,
        productCode: products.productCode,
        priceIdr: products.priceIdr,
        stock: products.stock,
        isActive: products.isActive,
        image: sql<string | null>`${products.images}[1]`
      })
      .from(products)
      .orderBy(asc(products.name)),
    db.select().from(saleCounter),
    nextNota(db, jakartaDate())
  ]);
  return {
    products: productRows,
    nextSerial: (counter?.lastSerial ?? 0) + 1,
    nota
  };
}

// The number and SKUs of website orders, for the Orders page.
export async function getOrderSerials(orderIds: string[]): Promise<Map<string, {serial: number; number: string | null; skus: Map<string, string | null>}>> {
  const result = new Map<string, {serial: number; number: string | null; skus: Map<string, string | null>}>();
  if (!orderIds.length) return result;
  const rows = await db
    .select({orderId: sales.orderId, serial: sales.serial, number: sales.number, orderItemId: saleItems.orderItemId, sku: saleItems.sku})
    .from(sales)
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(inArray(sales.orderId, orderIds));
  for (const row of rows) {
    if (!row.orderId || row.serial === null) continue;
    const entry = result.get(row.orderId) ?? {serial: row.serial, number: row.number, skus: new Map()};
    if (row.orderItemId) entry.skus.set(row.orderItemId, row.sku);
    result.set(row.orderId, entry);
  }
  return result;
}
