import {and, asc, count, desc, eq, inArray, isNotNull, sql} from "drizzle-orm";
import {z} from "zod";
import {bagMaterials, shopProductTypes, shopShapes, shopSizes} from "@/app/catalogue/shop-data";
import type {ShopMaterial, ShopProductType, ShopShape, ShopSize} from "@/app/catalogue/shop-data";
import {db, locations, orderItems, orders, products, saleCounter, saleDocuments, saleItems, sales, users} from "@/lib/db";
import {rateOn} from "@/lib/rates";
import type {Tx} from "@/lib/limits";
import {buildSku, skuProblem} from "@/lib/product-sku";
import {
  MAX_DOCUMENTS_PER_SALE,
  MAX_DOCUMENT_BYTES,
  documentType,
  isHotelChannel,
  jakartaDate,
  manualSaleChannels,
  saleDocumentKinds,
  saleSku,
  type SaleChannel,
  type SaleDocumentKind,
  type SaleDocumentView,
  type SaleView,
  type SalesPageData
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
  note: optionalText(1000)
});

const wholePrice = z
  .number({message: "Enter a price for every product."})
  .int("Prices are whole rupiah.")
  .min(0, "A price can't be below zero.")
  .max(1_000_000_000, "That price is too high.");
const quantitySchema = z.number({message: "Enter a quantity for every product."}).int("Quantities are whole numbers.").min(1, "Each product needs a quantity of at least 1.").max(999, "At most 999 of one product per line.");

const itemSchema = z.union([
  z.object({productSlug: z.string().min(1), quantity: quantitySchema, priceIdr: wholePrice}),
  z.object({
    custom: z.object({
      productType: z.enum(shopProductTypes as [ShopProductType, ...ShopProductType[]]),
      name: z.string().trim().min(1, "Give every product a name.").max(160, "Product names can be up to 160 characters."),
      design: z.string().max(20),
      variant: z.string().max(5),
      material: z.enum(bagMaterials as [ShopMaterial, ...ShopMaterial[]]).nullable(),
      shape: z.enum(shopShapes as [ShopShape, ...ShopShape[]]).nullable(),
      size: z.enum(shopSizes as [ShopSize, ...ShopSize[]]).nullable()
    }),
    quantity: quantitySchema,
    priceIdr: wholePrice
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
function parseItem(value: unknown): z.infer<typeof itemSchema> {
  const isCustom = Boolean(value && typeof value === "object" && "custom" in value);
  return parse(itemSchema.options[isCustom ? 1 : 0] as z.ZodType<z.infer<typeof itemSchema>, z.ZodTypeDef, unknown>, value);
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
  const totalIdr = items.reduce((sum, item) => sum + item.priceIdr * item.quantity, 0);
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
          if ("custom" in item) {
            const problem = skuProblem({...item.custom, registration: ""});
            if (problem) throw new SaleInputError(`${item.custom.name}: ${problem}`);
          }
          taken.push("productSlug" in item ? await takeStock(tx, item.productSlug, item.quantity) : 0);
        }

        const serial = await takeSerial(tx);
        const [sale] = await tx
          .insert(sales)
          .values({
            serial,
            channel: input.channel,
            soldOn: input.soldOn,
            ...destination,
            buyerName: input.buyerName,
            buyerPhone: input.buyerPhone,
            referenceNumber: input.referenceNumber,
            note: input.note,
            totalIdr,
            recordedByEmail: adminEmail,
            idempotencyKey: input.idempotencyKey
          })
          .returning({id: sales.id});
        await tx.insert(saleItems).values(
          items.map((item, position) => {
            const shared = {saleId: sale.id, quantity: item.quantity, priceIdr: item.priceIdr, stockTaken: taken[position], position};
            if ("custom" in item) {
              const code = buildSku({...item.custom, registration: ""});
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
export async function updateManualSale(id: string, body: unknown): Promise<SaleView> {
  const input = parse(detailsSchema, body);
  await db.transaction(async (tx) => {
    const [sale] = await tx.select().from(sales).where(eq(sales.id, id)).for("update");
    if (!sale) throw new SaleNotFoundError();
    if (sale.channel === "website") throw new SaleInputError("A website sale follows its order and can't be edited here.");
    if (sale.stockistId) throw new SaleInputError("This sale belongs to the stockist portal and is looked after there.");
    if (sale.status === "void") throw new SaleInputError("This sale was voided and can't be edited.");
    const destination = await resolveDestination(tx, input, sale);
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
  const contentType = documentType(file.bytes);
  if (!contentType) throw new SaleInputError("Upload a PDF or a JPG, PNG or WEBP picture.");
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

export async function deleteSaleDocument(saleId: string, documentId: string): Promise<boolean> {
  const rows = await db
    .delete(saleDocuments)
    .where(and(eq(saleDocuments.id, documentId), eq(saleDocuments.saleId, saleId)))
    .returning({id: saleDocuments.id});
  return rows.length > 0;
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
  const [rateRows, itemRows, documentRows] = await Promise.all([
    db.select({id: sales.id, rate: rateOn(sales.soldOn)}).from(sales).where(inArray(sales.id, ids)),
    db.select().from(saleItems).where(inArray(saleItems.saleId, ids)).orderBy(asc(saleItems.position)),
    db.select(documentColumns).from(saleDocuments).where(inArray(saleDocuments.saleId, ids)).orderBy(asc(saleDocuments.createdAt))
  ]);
  const rates = new Map(rateRows.map((row) => [row.id, row.rate]));
  return rows.map((row) => ({
    id: row.id,
    // Past sales brought into the stockist portal have no number, and are never read through here.
    serial: row.serial ?? 0,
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
    items: itemRows
      .filter((item) => item.saleId === row.id)
      .map(({id, productSlug, productName, productType, sku, quantity, priceIdr, priceUsdCents}) => ({id, productSlug, productName, productType, sku, quantity, priceIdr, priceUsdCents})),
    documents: documentRows.filter((document) => document.saleId === row.id).map(toDocumentView)
  }));
}

export async function getSale(id: string): Promise<SaleView | null> {
  const [view] = await toViews(await db.select().from(sales).where(eq(sales.id, id)));
  return view ?? null;
}

export async function getSalesPageData(): Promise<SalesPageData> {
  const [saleRows, productRows, hotelRows, [counter]] = await Promise.all([
    db.select().from(sales).where(isNotNull(sales.serial)).orderBy(desc(sales.serial)),
    db
      .select({
        slug: products.slug,
        name: products.name,
        productType: products.productType,
        productCode: products.productCode,
        priceIdr: products.priceIdr,
        stock: products.stock,
        isActive: products.isActive
      })
      .from(products)
      .orderBy(asc(products.name)),
    db.select().from(locations).where(eq(locations.type, "stockist")).orderBy(asc(locations.name)),
    db.select().from(saleCounter)
  ]);
  return {
    sales: await toViews(saleRows),
    products: productRows,
    hotels: hotelRows.map((row) => ({id: row.id, name: row.name, address: [row.addressLine1, row.addressLine2].filter(Boolean).join(", "), isActive: row.isActive})),
    nextSerial: (counter?.lastSerial ?? 0) + 1
  };
}

// The number and SKUs of website orders, for the Orders page.
export async function getOrderSerials(orderIds: string[]): Promise<Map<string, {serial: number; skus: Map<string, string | null>}>> {
  const result = new Map<string, {serial: number; skus: Map<string, string | null>}>();
  if (!orderIds.length) return result;
  const rows = await db
    .select({orderId: sales.orderId, serial: sales.serial, orderItemId: saleItems.orderItemId, sku: saleItems.sku})
    .from(sales)
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(inArray(sales.orderId, orderIds));
  for (const row of rows) {
    if (!row.orderId || row.serial === null) continue;
    const entry = result.get(row.orderId) ?? {serial: row.serial, skus: new Map()};
    if (row.orderItemId) entry.skus.set(row.orderItemId, row.sku);
    result.set(row.orderId, entry);
  }
  return result;
}
