import {SHORT_DESCRIPTION_MAX} from "@/lib/default-description";
import {DISPATCH_NOTE_MAX, FULFILMENT_TYPES, availabilityFields, resolveCapGroup, resolveFulfilmentType, type CapGroup, type FulfilmentType} from "@/lib/atelier-limits";
import {and, desc, eq, like} from "drizzle-orm";
import {DESIGN_RULE, designInCode, findDesignOwner, isDesignCode} from "@/lib/product-sku";
import {z} from "zod";
import {AdminBodyShape, assertBodyShapeExists, getBodyShapeById} from "@/lib/admin-body-shapes";
import {db, bodyShapes, products} from "@/lib/db";
import {sanitizeDescriptionHtml} from "@/lib/sanitize-html";
import {logFailure} from "@/lib/safe-log";
import {addCatalogueProducts} from "@/lib/stockist/catalogue";
import {invalidateTtlCache} from "@/lib/ttl-cache";
import {resolveBagSize} from "@/lib/size-standard";
import {hasCustomisation, ProductOptions, productOptionsSchema} from "@/lib/product-options";
import {
  AccessoryCategory,
  ShopHandle,
  ShopMaterial,
  ShopProduct,
  ShopProductType,
  ShopShape,
  ShopSize,
  accessoryCategories,
  bagMaterials,
  parseHandles,
  serializeHandles,
  shopHandles,
  shopProductTypes,
  shopShapes,
  shopSizes
} from "@/app/catalogue/shop-data";

export type {ColourOption} from "@/lib/colour-library";
import type {ColourOption} from "@/lib/colour-library";

export const productStatuses = ["active", "draft", "archived"] as const;
export type ProductStatus = (typeof productStatuses)[number];

export const backorderPolicies = ["deny", "allow"] as const;
export type BackorderPolicy = (typeof backorderPolicies)[number];

export type AdminProduct = ShopProduct & {
  images: string[];
  imageZoomEnabled: boolean;
  description: string | null;
  shortDescription: string | null;
  tags: string[];
  collections: string[];
  isActive: boolean;
  status: ProductStatus;
  publishedAt: string | null;
  stock: number | null;
  lowStockThreshold: number | null;
  allowBackorders: BackorderPolicy;
  productCode: string | null;
  // A manual size for a bag whose calculated size (lib/size-standard.ts) is
  // misleading, with the admin's reason. Null = the saved size is calculated.
  sizeOverride: ShopSize | null;
  vendor: string | null;
  bodyShapeId: string | null;
  // Denormalized here (not just the id) so every read site  -  storefront
  // Dimensions accordion, admin list/form  -  has the real measurements
  // without a second fetch. Null means "unassigned," not "no body exists":
  // every product migrated from the old Small/Medium/Large size system
  // starts here until an admin picks the real body (see the body-shapes
  // migration notes).
  bodyShape: AdminBodyShape | null;
  subcategory: string | null;
  compareAtPriceIdr: number | null;
  // The fixed dollar prices, in cents, set by hand beside the rupiah ones.
  priceUsdCents: number | null;
  compareAtPriceUsdCents: number | null;
  costPriceIdr: number | null;
  metaTitle: string | null;
  metaDescription: string | null;
  hasBaseColour: boolean;
  baseColourOptions: ColourOption[];
  hasHandleColour: boolean;
  handleColourOptions: ColourOption[];
  hasPersonalisation: boolean;
  personalisationOptions: string[];
  // Admin-built extras (dolls, pets, per-part colours, reference photos). Null
  // when the product has none  -  every product created before this existed.
  customisation: ProductOptions | null;
  // Atelier limits. capGroup is the group in force (the override, or the default for the type);
  // capGroupOverride, maxPerOrder and the lead time are what was typed in admin, or null.
  capGroup: CapGroup;
  capGroupOverride: CapGroup | null;
  maxPerOrder: number | null;
  leadTimeWeeksMin: number | null;
  leadTimeWeeksMax: number | null;
  fulfilmentType: FulfilmentType;
  dispatchNote: string | null;
  createdAt: string;
  updatedAt: string;
};

export const PRODUCT_CODE_PREFIX = "NAT-";

export const MAX_PRODUCT_IMAGES = 8;

// The atelier limit fields from the product form. Blank means "use the default": no override, no
// own limit, no lead time shown.
function positiveIntOrNull(value: FormDataEntryValue | null, label: string): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const number = Number(text);
  if (!Number.isInteger(number) || number < 1 || number > 520) {
    throw new Error(`${label} must be a whole number of 1 or more.`);
  }
  return number;
}

function limitFieldsFromForm(formData: FormData, stock: number | null) {
  const group = String(formData.get("capGroup") ?? "");
  const leadTimeWeeksMin = positiveIntOrNull(formData.get("leadTimeWeeksMin"), "Lead time (from)");
  const leadTimeWeeksMax = positiveIntOrNull(formData.get("leadTimeWeeksMax"), "Lead time (to)");
  if (leadTimeWeeksMin != null && leadTimeWeeksMax != null && leadTimeWeeksMin > leadTimeWeeksMax) {
    throw new Error("Lead time (from) cannot be longer than lead time (to).");
  }
  const fulfilment = formData.has("fulfilmentType") ? resolveFulfilmentType(String(formData.get("fulfilmentType"))) : null;
  const note = String(formData.get("dispatchNote") ?? "").trim();
  if (note.length > DISPATCH_NOTE_MAX) {
    throw new Error(`The dispatch note can be at most ${DISPATCH_NOTE_MAX} characters.`);
  }
  return {
    capGroup: group === "PIECES" || group === "ATELIER_EXTRAS" ? group : null,
    maxPerOrder: positiveIntOrNull(formData.get("maxPerOrder"), "Max per order"),
    ...(fulfilment
      ? {...availabilityFields(fulfilment, stock, {min: leadTimeWeeksMin, max: leadTimeWeeksMax}), dispatchNote: fulfilment === "ready_to_ship" && note ? note : null}
      : {stock, leadTimeWeeksMin, leadTimeWeeksMax})
  };
}

const HEX_COLOUR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

// The multicolour swatch ("Colourful") has no single colour, so it carries an
// empty hex and an explicit flag instead; every other option needs a real hex.
const colourOptionSchema = z
  .object({
    label: z.string().trim().min(1, "Every colour option needs a name."),
    hex: z.string().trim(),
    multicolour: z.literal(true).optional()
  })
  .superRefine((option, context) => {
    if (!option.multicolour && !HEX_COLOUR_PATTERN.test(option.hex)) {
      context.addIssue({code: "custom", path: ["hex"], message: "Colour must be a valid hex code, e.g. #B7924B or #FFF."});
    }
  })
  .transform((option): ColourOption => (option.multicolour ? {label: option.label, hex: "", multicolour: true} : {label: option.label, hex: option.hex}));

// Every per-type attribute is optional at the schema level  -  which fields
// are actually required is enforced per productType below, not here, since
// a Doll requiring "shape" (a Bags-only field) would be nonsensical.
const shopProductInputSchema = z.object({
  name: z.string().trim().min(2, "Name is required."),
  priceIdr: z.coerce.number().int().positive("Price must be a positive number."),
  description: z.string().trim().optional(),
  productType: z.enum(shopProductTypes as unknown as [string, ...string[]]) as unknown as z.ZodType<ShopProductType>,
  bodyShapeId: z.string().trim().min(1).optional(),
  size: (z.enum(shopSizes as unknown as [string, ...string[]]) as unknown as z.ZodType<ShopSize>).optional(),
  shape: (z.enum(shopShapes as unknown as [string, ...string[]]) as unknown as z.ZodType<ShopShape>).optional(),
  handles: z.array(z.enum(shopHandles as unknown as [string, ...string[]]) as unknown as z.ZodType<ShopHandle>).optional(),
  accessoryCategory: (
    z.enum(accessoryCategories as unknown as [string, ...string[]]) as unknown as z.ZodType<AccessoryCategory>
  ).optional(),
  materials: z.array(z.string()).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  collections: z.array(z.string().trim().min(1)).optional(),
  shortDescription: z.string().trim().max(SHORT_DESCRIPTION_MAX, `Short description must be ${SHORT_DESCRIPTION_MAX} characters or fewer.`).optional(),
  subcategory: z.string().trim().optional(),
  vendor: z.string().trim().optional(),
  metaTitle: z.string().trim().optional(),
  metaDescription: z.string().trim().optional(),
  status: (z.enum(productStatuses as unknown as [string, ...string[]]) as unknown as z.ZodType<ProductStatus>).optional(),
  allowBackorders: (
    z.enum(backorderPolicies as unknown as [string, ...string[]]) as unknown as z.ZodType<BackorderPolicy>
  ).optional(),
  personalisationOptions: z.array(z.string().trim().min(1)).optional()
});

// Partial variant for edits: every field optional, only what's present gets
// validated and applied.
const shopProductUpdateSchema = shopProductInputSchema.partial();

function slugify(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

async function uniqueSlug(base: string) {
  const safeBase = base || "product";
  const taken = new Set((await db.select({slug: products.slug}).from(products)).map((row) => row.slug));

  if (!taken.has(safeBase)) {
    return safeBase;
  }

  let suffix = 2;
  while (taken.has(`${safeBase}-${suffix}`)) {
    suffix += 1;
  }
  return `${safeBase}-${suffix}`;
}

// Both fields are optional and "cleared" (empty input) means null, not 0 or
// ""  -  handled outside the zod object above since that clear-to-null
// behavior doesn't fit the shared create/.partial() update schema cleanly.
function parseStockField(formData: FormData): number | null {
  const raw = formData.get("stock");
  if (raw === null || raw.toString().trim() === "") {
    return null;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error("Stock must be a whole number of 0 or more.");
  }
  return value;
}

// Shared by compareAtPriceIdr/costPriceIdr/lowStockThreshold below - all
// three are optional positive-or-zero integers that clear to null on an
// empty input, same convention as stock.
function parseOptionalIntField(formData: FormData, field: string, label: string): number | null {
  const raw = formData.get(field);
  if (raw === null || raw.toString().trim() === "") {
    return null;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a whole number of 0 or more.`);
  }
  return value;
}

// A dollar amount typed in the admin form ("149" or "149.50"), stored as whole cents. Empty is null.
function parseUsdCentsField(formData: FormData, field: string, label: string): number | null {
  const raw = formData.get(field);
  if (raw === null || raw.toString().trim() === "") {
    return null;
  }
  const value = Number(raw.toString().trim());
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be an amount in dollars, like 149 or 149.50.`);
  }
  return Math.round(value * 100);
}

// publishedAt travels as an ISO/datetime-local string or is absent
// entirely; empty clears it back to null (e.g. moving a product back to
// draft in the same edit).
function parsePublishedAtField(formData: FormData): Date | null {
  const raw = formData.get("publishedAt");
  if (raw === null || raw.toString().trim() === "") {
    return null;
  }
  const date = new Date(raw.toString());
  if (Number.isNaN(date.getTime())) {
    throw new Error("Published date is invalid.");
  }
  return date;
}

function parseProductCodeField(formData: FormData): string | null {
  const raw = formData.get("productCode");
  if (raw === null || raw.toString().trim() === "") {
    return null;
  }
  const code = raw.toString().trim();
  if (!code.startsWith(PRODUCT_CODE_PREFIX) || code.length === PRODUCT_CODE_PREFIX.length) {
    throw new Error(`Product code must start with "${PRODUCT_CODE_PREFIX}" and include a code after it.`);
  }
  return code;
}

// Images are uploaded up front (see app/api/admin/products/images/route.ts)
// and arrive here as already-hosted URLs in their final, admin-chosen order
// (position 0 is the main image) - this just validates the count.
function parseImagesField(formData: FormData): string[] {
  const images = formData.getAll("images").map(String).filter(Boolean);
  if (images.length > MAX_PRODUCT_IMAGES) {
    throw new Error(`A product can have at most ${MAX_PRODUCT_IMAGES} images.`);
  }
  return images;
}

// Colour options travel as a JSON string (a plain repeated form field can't
// carry an ordered array of {label, hex} objects) and are re-validated here
// regardless of what the admin form already checked client-side - a hex
// value never reaches the database unvalidated.
// The whole definition travels as one JSON field. An empty field clears it.
function parseCustomisationField(formData: FormData): ProductOptions | null {
  const raw = formData.get("customisation");
  if (raw === null || raw.toString().trim() === "") {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString());
  } catch {
    throw new Error("Customisation options were malformed.");
  }
  const result = productOptionsSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error(result.error.issues[0]?.message ?? "Invalid customisation option.");
  }
  return hasCustomisation(result.data) ? result.data : null;
}

function parseColourOptionsField(formData: FormData, field: string): ColourOption[] {
  const raw = formData.get(field);
  if (raw === null || raw.toString().trim() === "") {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString());
  } catch {
    throw new Error("Colour options were malformed.");
  }
  const result = z.array(colourOptionSchema).safeParse(parsed);
  if (!result.success) {
    throw new Error(result.error.issues[0]?.message ?? "Invalid colour option.");
  }
  return result.data;
}

function toAdminProduct(row: typeof products.$inferSelect, bodyShape: AdminBodyShape | null): AdminProduct {
  return {
    slug: row.slug,
    name: row.name,
    priceIdr: row.priceIdr,
    compareAtPriceIdr: row.compareAtPriceIdr,
    priceUsdCents: row.priceUsdCents,
    compareAtPriceUsdCents: row.compareAtPriceUsdCents,
    costPriceIdr: row.costPriceIdr,
    imageUrl: row.images[0] ?? "",
    images: row.images,
    imageZoomEnabled: row.imageZoomEnabled,
    description: row.description,
    shortDescription: row.shortDescription,
    productType: row.productType as ShopProductType,
    subcategory: row.subcategory,
    materials: row.materials as ShopMaterial[],
    size: (row.size as ShopSize) ?? null,
    shape: (row.shape as ShopShape) ?? null,
    handle: parseHandles(row.handleType)[0] ?? null,
    handles: parseHandles(row.handleType),
    accessoryCategory: (row.accessoryCategory as AccessoryCategory) ?? null,
    tags: row.tags,
    collections: row.collections,
    soldOut: row.soldOut,
    isActive: row.isActive,
    status: row.status as ProductStatus,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    stock: row.stock,
    lowStockThreshold: row.lowStockThreshold,
    allowBackorders: row.allowBackorders as BackorderPolicy,
    productCode: row.productCode,
    sizeOverride: (row.sizeOverride as ShopSize | null) ?? null,
    vendor: row.vendor,
    bodyShapeId: row.bodyShapeId,
    bodyShape,
    metaTitle: row.metaTitle,
    metaDescription: row.metaDescription,
    hasBaseColour: row.hasBaseColour,
    baseColourOptions: (row.baseColourOptions as ColourOption[] | null) ?? [],
    hasHandleColour: row.hasHandleColour,
    handleColourOptions: (row.handleColourOptions as ColourOption[] | null) ?? [],
    hasPersonalisation: row.hasPersonalisation,
    personalisationOptions: (row.personalisationOptions as string[] | null) ?? [],
    customisation: (row.customisation as ProductOptions | null) ?? null,
    capGroup: resolveCapGroup(row.capGroup, row.productType),
    capGroupOverride: row.capGroup === "PIECES" || row.capGroup === "ATELIER_EXTRAS" ? row.capGroup : null,
    maxPerOrder: row.maxPerOrder,
    leadTimeWeeksMin: row.leadTimeWeeksMin,
    leadTimeWeeksMax: row.leadTimeWeeksMax,
    fulfilmentType: resolveFulfilmentType(row.fulfilmentType),
    dispatchNote: row.dispatchNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

// isActive is the one column every existing query/RLS policy still filters
// on; status is the richer admin-facing field that must stay in sync with
// it on every write, computed here rather than trusted from the client.
function computeIsActive(status: ProductStatus): boolean {
  return status === "active";
}

// A new or changed code: its design part is four letters and belongs to no other product, shown or hidden.
async function assertProductCodeAvailable(code: string, excludeSlug?: string) {
  const design = designInCode(code);
  if (!design || !isDesignCode(design)) throw new Error(DESIGN_RULE);
  const sameDesign = await db
    .select({slug: products.slug, name: products.name, productCode: products.productCode})
    .from(products)
    .where(like(products.productCode, `NAT-__-${design}-%`));
  const owner = findDesignOwner(design, sameDesign, excludeSlug);
  if (owner) throw new Error(`The design code ${design} is already used by "${owner.name}". Each product needs its own.`);
}

// A bag's size is the one the admin picked, or else the one its body gives by the NATLOVERS
// size standard. A bag with neither keeps whatever size it already had (an existing product whose
// body hasn't been assigned yet must stay saveable)  -  but a brand new one
// can't be created without a size, and nothing is ever defaulted to Small.
async function resolveBagSizeForSave(args: {
  productType: ShopProductType;
  formData: FormData;
  bodyShapeId: string | null | undefined;
  existing?: {size: string | null; sizeOverride: string | null};
}): Promise<{size: ShopSize | undefined; sizeOverride: ShopSize | null}> {
  if (args.productType !== "Bags") {
    return {size: undefined, sizeOverride: null};
  }

  const submitted = args.formData.has("sizeOverride");
  const rawOverride = submitted ? String(args.formData.get("sizeOverride") ?? "").trim() : (args.existing?.sizeOverride ?? "");
  let sizeOverride: ShopSize | null = null;
  if (rawOverride) {
    if (!shopSizes.includes(rawOverride as ShopSize)) {
      throw new Error("The size isn't a valid size.");
    }
    sizeOverride = rawOverride as ShopSize;
  }

  const body = await getBodyShapeById(args.bodyShapeId ?? null);
  const resolved = resolveBagSize({body, manualSize: sizeOverride});
  const size = resolved.size ?? (args.existing?.size as ShopSize | null | undefined) ?? undefined;
  if (!size) {
    throw new Error("Pick a size.");
  }
  return {size, sizeOverride};
}

// Each product type owns its own required-field set and its own valid
// materials list  -  a Bag can only carry bagMaterials, Dolls/Accessories/
// Apparel carry none. `requireBody` is only true on creation: a brand new
// Bag/Doll must pick a real body from the catalog (see the product form's
// Body dropdown), but an existing product migrated from the old Small/
// Medium/Large size system starts with no body assigned at all (see the
// body-shapes migration), and every other edit to that product (price,
// stock, hiding it, etc.) must keep working without forcing the admin to
// assign a body first  -  that's a deliberate, gradual, admin-driven
// migration, not a blocking requirement.
function attributesForType(
  productType: ShopProductType,
  parsed: {
    bodyShapeId?: string;
    size?: ShopSize;
    shape?: ShopShape;
    handles?: ShopHandle[];
    accessoryCategory?: AccessoryCategory;
    materials?: string[];
  },
  options: {requireBody: boolean; requireSize: boolean}
): {
  bodyShapeId: string | null;
  size: ShopSize | null;
  shape: ShopShape | null;
  // Comma-separated, see serializeHandles.
  handleType: string | null;
  accessoryCategory: AccessoryCategory | null;
  materials: ShopMaterial[];
} {
  if (productType === "Bags") {
    if (!parsed.shape || !parsed.handles?.length) {
      throw new Error("Shape and handle are required for bags.");
    }
    if (options.requireBody && !parsed.bodyShapeId) {
      throw new Error("Body is required for bags.");
    }
    if (options.requireSize && !parsed.size) {
      throw new Error("Size is required for bags.");
    }
    const materials = (parsed.materials ?? []).filter((value): value is ShopMaterial =>
      bagMaterials.includes(value as ShopMaterial)
    );
    if (!materials.length) {
      throw new Error("Pick at least one material.");
    }
    return {
      bodyShapeId: parsed.bodyShapeId ?? null,
      size: parsed.size ?? null,
      shape: parsed.shape,
      handleType: serializeHandles(parsed.handles),
      accessoryCategory: null,
      materials
    };
  }

  if (productType === "Dolls") {
    if (options.requireBody && !parsed.bodyShapeId) {
      throw new Error("Body is required for dolls.");
    }
    if (options.requireSize && !parsed.size) {
      throw new Error("Size is required for dolls.");
    }
    return {
      bodyShapeId: parsed.bodyShapeId ?? null,
      size: parsed.size ?? null,
      shape: null,
      handleType: null,
      accessoryCategory: null,
      materials: []
    };
  }

  if (productType === "Accessories") {
    if (!parsed.accessoryCategory) {
      throw new Error("Category is required for accessories.");
    }
    return {bodyShapeId: null, size: null, shape: null, handleType: null, accessoryCategory: parsed.accessoryCategory, materials: []};
  }

  // Apparel: no per-type attributes at all.
  return {bodyShapeId: null, size: null, shape: null, handleType: null, accessoryCategory: null, materials: []};
}

function toAdminBodyShapeRow(row: typeof bodyShapes.$inferSelect | null): AdminBodyShape | null {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    shapeType: row.shapeType as AdminBodyShape["shapeType"],
    widthCm: row.widthCm,
    widthBottomCm: row.widthBottomCm,
    heightCm: row.heightCm,
    depthCm: row.depthCm,
    diameterCm: row.diameterCm,
    thicknessCm: row.thicknessCm,
    inStock: row.inStock,
    notes: row.notes,
    isArchived: row.isArchived,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

// Public catalogue feed: isActive gates whether the storefront can serve
// the product at all.
export async function getAllProducts(): Promise<AdminProduct[]> {
  const rows = await db
    .select({product: products, body: bodyShapes})
    .from(products)
    .leftJoin(bodyShapes, eq(products.bodyShapeId, bodyShapes.id))
    .where(eq(products.isActive, true))
    .orderBy(desc(products.createdAt));
  return rows.map((row) => toAdminProduct(row.product, toAdminBodyShapeRow(row.body)));
}

// Public: the product detail page's single source of truth for one product.
// Deliberately mirrors getAllProducts' isActive filter  -  a deactivated
// product must stay invisible on its own detail page the same way it's
// invisible in the catalogue grid, not just hidden from listings.
export async function getProductBySlug(slug: string): Promise<AdminProduct | null> {
  const [row] = await db
    .select({product: products, body: bodyShapes})
    .from(products)
    .leftJoin(bodyShapes, eq(products.bodyShapeId, bodyShapes.id))
    .where(and(eq(products.slug, slug), eq(products.isActive, true)));
  return row ? toAdminProduct(row.product, toAdminBodyShapeRow(row.body)) : null;
}

// Admin-only: includes deactivated products so the Manage Products view can
// still find and reactivate them, unlike the public catalogue feed above.
export async function getAllProductsForAdmin(): Promise<AdminProduct[]> {
  const rows = await db
    .select({product: products, body: bodyShapes})
    .from(products)
    .leftJoin(bodyShapes, eq(products.bodyShapeId, bodyShapes.id))
    .orderBy(desc(products.createdAt));
  return rows.map((row) => toAdminProduct(row.product, toAdminBodyShapeRow(row.body)));
}

export async function createProduct(formData: FormData): Promise<AdminProduct> {
  const parsed = shopProductInputSchema.parse({
    name: formData.get("name"),
    priceIdr: formData.get("priceIdr"),
    description: formData.get("description") ?? undefined,
    productType: formData.get("productType"),
    bodyShapeId: formData.get("bodyShapeId") || undefined,
    size: formData.get("size") || undefined,
    shape: formData.get("shape") || undefined,
    handles: formData.getAll("handle").map(String).filter(Boolean),
    accessoryCategory: formData.get("accessoryCategory") || undefined,
    materials: formData.getAll("materials").map(String),
    tags: formData.getAll("tags").map(String),
    collections: formData.getAll("collections").map(String).filter(Boolean),
    shortDescription: formData.get("shortDescription") || undefined,
    subcategory: formData.get("subcategory") || undefined,
    vendor: formData.get("vendor") || undefined,
    metaTitle: formData.get("metaTitle") || undefined,
    metaDescription: formData.get("metaDescription") || undefined,
    status: formData.get("status") || undefined,
    allowBackorders: formData.get("allowBackorders") || undefined,
    personalisationOptions: formData.getAll("personalisationOptions").map(String)
  });

  const bag = await resolveBagSizeForSave({
    productType: parsed.productType,
    formData,
    bodyShapeId: parsed.bodyShapeId
  });
  const attributes = attributesForType(parsed.productType, {...parsed, size: bag.size ?? parsed.size}, {requireBody: true, requireSize: true});
  if (attributes.bodyShapeId) {
    await assertBodyShapeExists(attributes.bodyShapeId);
  }

  const images = parseImagesField(formData);
  if (!images.length) {
    throw new Error("At least one image is required.");
  }

  const stock = parseStockField(formData);
  const productCode = parseProductCodeField(formData);
  if (productCode) {
    await assertProductCodeAvailable(productCode);
  }
  const hasBaseColour = formData.get("hasBaseColour") === "true";
  const baseColourOptions = hasBaseColour ? parseColourOptionsField(formData, "baseColourOptions") : [];
  const hasHandleColour = formData.get("hasHandleColour") === "true";
  const handleColourOptions = hasHandleColour ? parseColourOptionsField(formData, "handleColourOptions") : [];
  const hasPersonalisation = formData.get("hasPersonalisation") === "true";
  const personalisationOptions = hasPersonalisation ? (parsed.personalisationOptions ?? []) : [];

  const compareAtPriceIdr = parseOptionalIntField(formData, "compareAtPriceIdr", "Compare-at price");
  const priceUsdCents = parseUsdCentsField(formData, "priceUsd", "USD price");
  if (priceUsdCents === null || priceUsdCents <= 0) {
    throw new Error("A USD price is required: every piece has its own fixed price in dollars.");
  }
  const compareAtPriceUsdCents = parseUsdCentsField(formData, "compareAtPriceUsd", "USD compare-at price");
  const costPriceIdr = parseOptionalIntField(formData, "costPriceIdr", "Cost price");
  const lowStockThreshold = parseOptionalIntField(formData, "lowStockThreshold", "Low stock threshold");

  const status: ProductStatus = parsed.status ?? "active";
  const publishedAtInput = parsePublishedAtField(formData);
  const publishedAt = publishedAtInput ?? (status === "active" ? new Date() : null);

  const description = parsed.description ? sanitizeDescriptionHtml(parsed.description) : null;

  const slug = await uniqueSlug(slugify(parsed.name));

  const [row] = await db
    .insert(products)
    .values({
      slug,
      name: parsed.name,
      priceIdr: parsed.priceIdr,
      priceUsdCents,
      compareAtPriceUsdCents,
      compareAtPriceIdr,
      costPriceIdr,
      description,
      shortDescription: parsed.shortDescription ?? null,
      images,
      imageZoomEnabled: formData.get("imageZoomEnabled") !== "false",
      productType: parsed.productType,
      subcategory: parsed.subcategory ?? null,
      ...limitFieldsFromForm(formData, stock),
      materials: attributes.materials,
      bodyShapeId: attributes.bodyShapeId,
      size: attributes.size,
      sizeOverride: bag.sizeOverride,
      sizeOverrideReason: null,
      shape: attributes.shape,
      handleType: attributes.handleType,
      accessoryCategory: attributes.accessoryCategory,
      tags: parsed.tags ?? [],
      collections: parsed.collections ?? [],
      status,
      publishedAt,
      isActive: computeIsActive(status),
      lowStockThreshold,
      allowBackorders: parsed.allowBackorders ?? "deny",
      productCode,
      vendor: parsed.vendor ?? null,
      metaTitle: parsed.metaTitle ?? null,
      metaDescription: parsed.metaDescription ?? null,
      hasBaseColour,
      baseColourOptions,
      hasHandleColour,
      handleColourOptions,
      hasPersonalisation,
      personalisationOptions,
      customisation: parseCustomisationField(formData)
    })
    .returning();

  // The stockist portal can send it out too. The product itself is saved either way.
  await addCatalogueProducts([row.slug]).catch((error) => logFailure("Adding a new product to the stockist portal failed", error));
  invalidateTtlCache("dashboard-stats");
  return toAdminProduct(row, await getBodyShapeById(row.bodyShapeId));
}

export async function updateProduct(slug: string, formData: FormData): Promise<AdminProduct> {
  const [existing] = await db.select().from(products).where(eq(products.slug, slug));
  if (!existing) {
    throw new Error("Product not found.");
  }

  const raw: Record<string, unknown> = {};
  if (formData.has("name")) raw.name = formData.get("name");
  if (formData.has("priceIdr")) raw.priceIdr = formData.get("priceIdr");
  if (formData.has("description")) raw.description = formData.get("description");
  if (formData.has("productType")) raw.productType = formData.get("productType");
  if (formData.has("bodyShapeId")) raw.bodyShapeId = formData.get("bodyShapeId") || undefined;
  if (formData.has("size")) raw.size = formData.get("size") || undefined;
  if (formData.has("shape")) raw.shape = formData.get("shape") || undefined;
  if (formData.has("handle")) raw.handles = formData.getAll("handle").map(String).filter(Boolean);
  if (formData.has("accessoryCategory")) raw.accessoryCategory = formData.get("accessoryCategory") || undefined;
  if (formData.getAll("materials").length) raw.materials = formData.getAll("materials").map(String);
  if (formData.getAll("tags").length) raw.tags = formData.getAll("tags").map(String);
  if (formData.has("collections")) raw.collections = formData.getAll("collections").map(String).filter(Boolean);
  if (formData.has("shortDescription")) raw.shortDescription = formData.get("shortDescription");
  if (formData.has("subcategory")) raw.subcategory = formData.get("subcategory");
  if (formData.has("vendor")) raw.vendor = formData.get("vendor");
  if (formData.has("metaTitle")) raw.metaTitle = formData.get("metaTitle");
  if (formData.has("metaDescription")) raw.metaDescription = formData.get("metaDescription");
  if (formData.has("status")) raw.status = formData.get("status") || undefined;
  if (formData.has("allowBackorders")) raw.allowBackorders = formData.get("allowBackorders") || undefined;
  if (formData.has("hasPersonalisation")) raw.personalisationOptions = formData.getAll("personalisationOptions").map(String);

  const parsed = shopProductUpdateSchema.parse(raw);
  if (parsed.bodyShapeId) {
    await assertBodyShapeExists(parsed.bodyShapeId);
  }

  const stock = formData.has("stock") ? parseStockField(formData) : existing.stock;
  const productCode = formData.has("productCode") ? parseProductCodeField(formData) : existing.productCode;
  if (productCode && productCode !== existing.productCode) {
    await assertProductCodeAvailable(productCode, slug);
  }
  const hasBaseColour = formData.has("hasBaseColour") ? formData.get("hasBaseColour") === "true" : existing.hasBaseColour;
  const baseColourOptions = hasBaseColour
    ? formData.has("baseColourOptions")
      ? parseColourOptionsField(formData, "baseColourOptions")
      : ((existing.baseColourOptions as ColourOption[] | null) ?? [])
    : [];
  const hasHandleColour = formData.has("hasHandleColour")
    ? formData.get("hasHandleColour") === "true"
    : existing.hasHandleColour;
  const handleColourOptions = hasHandleColour
    ? formData.has("handleColourOptions")
      ? parseColourOptionsField(formData, "handleColourOptions")
      : ((existing.handleColourOptions as ColourOption[] | null) ?? [])
    : [];
  const hasPersonalisation = formData.has("hasPersonalisation")
    ? formData.get("hasPersonalisation") === "true"
    : existing.hasPersonalisation;
  const personalisationOptions = hasPersonalisation
    ? (parsed.personalisationOptions ?? (existing.personalisationOptions as string[] | null) ?? [])
    : [];

  const compareAtPriceIdr = formData.has("compareAtPriceIdr")
    ? parseOptionalIntField(formData, "compareAtPriceIdr", "Compare-at price")
    : existing.compareAtPriceIdr;
  let priceUsdCents = existing.priceUsdCents;
  if (formData.has("priceUsd")) {
    const typed = parseUsdCentsField(formData, "priceUsd", "USD price");
    if (typed === null || typed <= 0) {
      throw new Error("A USD price is required: every piece has its own fixed price in dollars.");
    }
    priceUsdCents = typed;
  }
  const compareAtPriceUsdCents = formData.has("compareAtPriceUsd")
    ? parseUsdCentsField(formData, "compareAtPriceUsd", "USD compare-at price")
    : existing.compareAtPriceUsdCents;
  const costPriceIdr = formData.has("costPriceIdr")
    ? parseOptionalIntField(formData, "costPriceIdr", "Cost price")
    : existing.costPriceIdr;
  const lowStockThreshold = formData.has("lowStockThreshold")
    ? parseOptionalIntField(formData, "lowStockThreshold", "Low stock threshold")
    : existing.lowStockThreshold;

  const status: ProductStatus = (parsed.status as ProductStatus | undefined) ?? (existing.status as ProductStatus);
  // publishedAt: an explicit value in the form always wins; otherwise keep
  // the existing one, except the first time a product transitions into
  // 'active' with no publishedAt yet, which is treated as a real publish.
  const publishedAtInput = formData.has("publishedAt") ? parsePublishedAtField(formData) : undefined;
  const publishedAt =
    publishedAtInput !== undefined
      ? publishedAtInput
      : (existing.publishedAt ?? (status === "active" ? new Date() : null));

  // productType may not be changing on this edit  -  attribute validation
  // always runs against whichever type the product actually is (the
  // incoming type if it's being changed, otherwise the existing one), using
  // a merge of new + existing values so an edit that only touches, say,
  // price doesn't spuriously fail attribute validation.
  const effectiveType = parsed.productType ?? (existing.productType as ShopProductType);
  const bag = await resolveBagSizeForSave({
    productType: effectiveType,
    formData,
    bodyShapeId: parsed.bodyShapeId ?? existing.bodyShapeId,
    existing
  });
  const attributes = attributesForType(
    effectiveType,
    {
      bodyShapeId: parsed.bodyShapeId ?? existing.bodyShapeId ?? undefined,
      size: bag.size ?? (parsed.size as ShopSize | undefined) ?? (existing.size as ShopSize | undefined) ?? undefined,
      shape: (parsed.shape as ShopShape | undefined) ?? (existing.shape as ShopShape | undefined) ?? undefined,
      handles: (parsed.handles as ShopHandle[] | undefined) ?? parseHandles(existing.handleType),
      accessoryCategory:
        (parsed.accessoryCategory as AccessoryCategory | undefined) ??
        (existing.accessoryCategory as AccessoryCategory | undefined) ??
        undefined,
      materials: parsed.materials ?? existing.materials
    },
    {requireBody: false, requireSize: false}
  );

  let images: string[] | undefined;
  if (formData.has("images")) {
    images = parseImagesField(formData);
    if (!images.length) {
      throw new Error("At least one image is required.");
    }
  }

  const [row] = await db
    .update(products)
    .set({
      ...(parsed.name !== undefined ? {name: parsed.name} : {}),
      ...(parsed.priceIdr !== undefined ? {priceIdr: parsed.priceIdr} : {}),
      ...(parsed.description !== undefined ? {description: sanitizeDescriptionHtml(parsed.description)} : {}),
      ...(parsed.shortDescription !== undefined ? {shortDescription: parsed.shortDescription || null} : {}),
      ...(parsed.productType !== undefined ? {productType: parsed.productType} : {}),
      ...(parsed.subcategory !== undefined ? {subcategory: parsed.subcategory || null} : {}),
      ...(formData.has("capGroup") ? limitFieldsFromForm(formData, stock) : {stock}),
      ...(parsed.vendor !== undefined ? {vendor: parsed.vendor || null} : {}),
      ...(parsed.metaTitle !== undefined ? {metaTitle: parsed.metaTitle || null} : {}),
      ...(parsed.metaDescription !== undefined ? {metaDescription: parsed.metaDescription || null} : {}),
      bodyShapeId: attributes.bodyShapeId,
      size: attributes.size,
      sizeOverride: bag.sizeOverride,
      sizeOverrideReason: null,
      shape: attributes.shape,
      handleType: attributes.handleType,
      accessoryCategory: attributes.accessoryCategory,
      materials: attributes.materials,
      ...(parsed.tags !== undefined ? {tags: parsed.tags} : {}),
      ...(parsed.collections !== undefined ? {collections: parsed.collections} : {}),
      ...(parsed.allowBackorders !== undefined ? {allowBackorders: parsed.allowBackorders} : {}),
      status,
      publishedAt,
      isActive: computeIsActive(status),
      ...(images ? {images} : {}),
      ...(formData.has("imageZoomEnabled") ? {imageZoomEnabled: formData.get("imageZoomEnabled") !== "false"} : {}),
      compareAtPriceIdr,
      priceUsdCents,
      compareAtPriceUsdCents,
      costPriceIdr,
      lowStockThreshold,
      productCode,
      hasBaseColour,
      baseColourOptions,
      hasHandleColour,
      handleColourOptions,
      hasPersonalisation,
      personalisationOptions,
      ...(formData.has("customisation") ? {customisation: parseCustomisationField(formData)} : {}),
      // A real publish supersedes any staged preview draft  -  keeps the
      // preview route from ever showing edits older than what's now live.
      draftData: null,
      updatedAt: new Date()
    })
    .where(eq(products.slug, slug))
    .returning();

  invalidateTtlCache("dashboard-stats");
  return toAdminProduct(row, await getBodyShapeById(row.bodyShapeId));
}

// The same admin-editable fields AdminProduct exposes, all optional since a
// draft is a partial overlay  -  identity/lifecycle fields (slug, status,
// publishedAt, isActive, createdAt, updatedAt) are deliberately excluded,
// since previewing a draft should show it as if published, regardless of
// the row's real current status.
type ProductDraftData = Partial<
  Omit<AdminProduct, "slug" | "status" | "publishedAt" | "isActive" | "createdAt" | "updatedAt">
>;

// Stages the admin edit form's current state without touching any live
// column - deliberately NOT the same code path as updateProduct (which
// writes live columns and is already relied on for real publishes). Reuses
// the same field parsers/validation so a draft can never hold data that
// wouldn't also be valid to publish.
export async function saveDraftProduct(slug: string, formData: FormData): Promise<void> {
  const [existing] = await db.select().from(products).where(eq(products.slug, slug));
  if (!existing) {
    throw new Error("Product not found.");
  }

  const raw: Record<string, unknown> = {};
  if (formData.has("name")) raw.name = formData.get("name");
  if (formData.has("priceIdr")) raw.priceIdr = formData.get("priceIdr");
  if (formData.has("description")) raw.description = formData.get("description");
  if (formData.has("productType")) raw.productType = formData.get("productType");
  if (formData.has("bodyShapeId")) raw.bodyShapeId = formData.get("bodyShapeId") || undefined;
  if (formData.has("size")) raw.size = formData.get("size") || undefined;
  if (formData.has("shape")) raw.shape = formData.get("shape") || undefined;
  if (formData.has("handle")) raw.handles = formData.getAll("handle").map(String).filter(Boolean);
  if (formData.has("accessoryCategory")) raw.accessoryCategory = formData.get("accessoryCategory") || undefined;
  if (formData.getAll("materials").length) raw.materials = formData.getAll("materials").map(String);
  if (formData.getAll("tags").length) raw.tags = formData.getAll("tags").map(String);
  if (formData.has("collections")) raw.collections = formData.getAll("collections").map(String).filter(Boolean);
  if (formData.has("shortDescription")) raw.shortDescription = formData.get("shortDescription");
  if (formData.has("subcategory")) raw.subcategory = formData.get("subcategory");
  if (formData.has("vendor")) raw.vendor = formData.get("vendor");
  if (formData.has("metaTitle")) raw.metaTitle = formData.get("metaTitle");
  if (formData.has("metaDescription")) raw.metaDescription = formData.get("metaDescription");
  if (formData.has("allowBackorders")) raw.allowBackorders = formData.get("allowBackorders") || undefined;
  if (formData.has("hasPersonalisation")) raw.personalisationOptions = formData.getAll("personalisationOptions").map(String);

  const parsed = shopProductUpdateSchema.parse(raw);
  if (parsed.bodyShapeId) {
    await assertBodyShapeExists(parsed.bodyShapeId);
  }

  const stock = formData.has("stock") ? parseStockField(formData) : existing.stock;
  const productCode = formData.has("productCode") ? parseProductCodeField(formData) : existing.productCode;
  if (productCode && productCode !== existing.productCode) {
    await assertProductCodeAvailable(productCode, slug);
  }
  const hasBaseColour = formData.has("hasBaseColour") ? formData.get("hasBaseColour") === "true" : existing.hasBaseColour;
  const baseColourOptions = hasBaseColour
    ? formData.has("baseColourOptions")
      ? parseColourOptionsField(formData, "baseColourOptions")
      : ((existing.baseColourOptions as ColourOption[] | null) ?? [])
    : [];
  const hasHandleColour = formData.has("hasHandleColour")
    ? formData.get("hasHandleColour") === "true"
    : existing.hasHandleColour;
  const handleColourOptions = hasHandleColour
    ? formData.has("handleColourOptions")
      ? parseColourOptionsField(formData, "handleColourOptions")
      : ((existing.handleColourOptions as ColourOption[] | null) ?? [])
    : [];
  const hasPersonalisation = formData.has("hasPersonalisation")
    ? formData.get("hasPersonalisation") === "true"
    : existing.hasPersonalisation;
  const personalisationOptions = hasPersonalisation
    ? (parsed.personalisationOptions ?? (existing.personalisationOptions as string[] | null) ?? [])
    : [];

  const compareAtPriceIdr = formData.has("compareAtPriceIdr")
    ? parseOptionalIntField(formData, "compareAtPriceIdr", "Compare-at price")
    : existing.compareAtPriceIdr;
  let priceUsdCents = existing.priceUsdCents;
  if (formData.has("priceUsd")) {
    const typed = parseUsdCentsField(formData, "priceUsd", "USD price");
    if (typed === null || typed <= 0) {
      throw new Error("A USD price is required: every piece has its own fixed price in dollars.");
    }
    priceUsdCents = typed;
  }
  const compareAtPriceUsdCents = formData.has("compareAtPriceUsd")
    ? parseUsdCentsField(formData, "compareAtPriceUsd", "USD compare-at price")
    : existing.compareAtPriceUsdCents;
  const costPriceIdr = formData.has("costPriceIdr")
    ? parseOptionalIntField(formData, "costPriceIdr", "Cost price")
    : existing.costPriceIdr;
  const lowStockThreshold = formData.has("lowStockThreshold")
    ? parseOptionalIntField(formData, "lowStockThreshold", "Low stock threshold")
    : existing.lowStockThreshold;

  const effectiveType = parsed.productType ?? (existing.productType as ShopProductType);
  const bag = await resolveBagSizeForSave({
    productType: effectiveType,
    formData,
    bodyShapeId: parsed.bodyShapeId ?? existing.bodyShapeId,
    existing
  });
  const attributes = attributesForType(
    effectiveType,
    {
      bodyShapeId: parsed.bodyShapeId ?? existing.bodyShapeId ?? undefined,
      size: bag.size ?? (parsed.size as ShopSize | undefined) ?? (existing.size as ShopSize | undefined) ?? undefined,
      shape: (parsed.shape as ShopShape | undefined) ?? (existing.shape as ShopShape | undefined) ?? undefined,
      handles: (parsed.handles as ShopHandle[] | undefined) ?? parseHandles(existing.handleType),
      accessoryCategory:
        (parsed.accessoryCategory as AccessoryCategory | undefined) ??
        (existing.accessoryCategory as AccessoryCategory | undefined) ??
        undefined,
      materials: parsed.materials ?? existing.materials
    },
    {requireBody: false, requireSize: false}
  );

  let images = existing.images;
  if (formData.has("images")) {
    images = parseImagesField(formData);
    if (!images.length) {
      throw new Error("At least one image is required.");
    }
  }

  const draft: ProductDraftData = {
    name: parsed.name ?? existing.name,
    priceIdr: parsed.priceIdr ?? existing.priceIdr,
    compareAtPriceIdr,
    priceUsdCents,
    compareAtPriceUsdCents,
    costPriceIdr,
    description: parsed.description !== undefined ? sanitizeDescriptionHtml(parsed.description) : existing.description,
    shortDescription: parsed.shortDescription !== undefined ? parsed.shortDescription || null : existing.shortDescription,
    images,
    imageZoomEnabled: formData.has("imageZoomEnabled") ? formData.get("imageZoomEnabled") !== "false" : existing.imageZoomEnabled,
    productType: effectiveType,
    subcategory: parsed.subcategory !== undefined ? parsed.subcategory || null : existing.subcategory,
    materials: attributes.materials,
    size: attributes.size,
    shape: attributes.shape,
    handle: parseHandles(attributes.handleType)[0] ?? null,
    handles: parseHandles(attributes.handleType),
    accessoryCategory: attributes.accessoryCategory,
    tags: parsed.tags ?? existing.tags,
    collections: parsed.collections ?? existing.collections,
    ...availabilityFields(
      resolveFulfilmentType(formData.has("fulfilmentType") ? String(formData.get("fulfilmentType")) : existing.fulfilmentType),
      stock,
      {min: Number(formData.get("leadTimeWeeksMin")) || existing.leadTimeWeeksMin, max: Number(formData.get("leadTimeWeeksMax")) || existing.leadTimeWeeksMax}
    ),
    lowStockThreshold,
    allowBackorders: (parsed.allowBackorders as BackorderPolicy | undefined) ?? (existing.allowBackorders as BackorderPolicy),
    productCode,
    vendor: parsed.vendor !== undefined ? parsed.vendor || null : existing.vendor,
    bodyShapeId: attributes.bodyShapeId,
    bodyShape: await getBodyShapeById(attributes.bodyShapeId),
    metaTitle: parsed.metaTitle !== undefined ? parsed.metaTitle || null : existing.metaTitle,
    metaDescription: parsed.metaDescription !== undefined ? parsed.metaDescription || null : existing.metaDescription,
    hasBaseColour,
    baseColourOptions,
    hasHandleColour,
    handleColourOptions,
    hasPersonalisation,
    personalisationOptions,
    customisation: formData.has("customisation") ? parseCustomisationField(formData) : (existing.customisation as ProductOptions | null) ?? null
  };

  await db.update(products).set({draftData: draft}).where(eq(products.slug, slug));
}

// Admin-only: fetches a product regardless of its real isActive status
// (a draft/archived product must still be previewable), with any
// staged draftData overlaid on top so the preview reflects unsaved edits,
// not just what's already published. Never used by any public route.
export async function getProductForPreview(slug: string): Promise<AdminProduct | null> {
  const [row] = await db.select().from(products).where(eq(products.slug, slug));
  if (!row) {
    return null;
  }
  const base = toAdminProduct(row, await getBodyShapeById(row.bodyShapeId));
  const draft = row.draftData as ProductDraftData | null;
  return draft ? {...base, ...draft} : base;
}

// order_items snapshot productName/priceIdr at order time with no foreign
// key back to `products`  -  so a hard delete here can never orphan or
// corrupt existing order history, even for a product that's been ordered
// before. Safe to call unconditionally.
export async function deleteProductPermanently(slug: string): Promise<boolean> {
  const [deleted] = await db.delete(products).where(eq(products.slug, slug)).returning({slug: products.slug});
  invalidateTtlCache("dashboard-stats");
  return Boolean(deleted);
}

// The simple list-row Activate/Deactivate action  -  a quick toggle that
// doesn't require opening the full edit form's Status field. Deactivating
// this way always lands on 'archived' (the closest existing status to
// "turned off, not currently for sale"); reactivating always lands back on
// 'active'. A product that genuinely needs the finer-grained 'draft'
// status still gets there via the edit form.
export async function setProductActive(slug: string, isActive: boolean): Promise<AdminProduct> {
  const status: ProductStatus = isActive ? "active" : "archived";
  const [row] = await db
    .update(products)
    .set({isActive: computeIsActive(status), status, updatedAt: new Date()})
    .where(eq(products.slug, slug))
    .returning();
  if (!row) {
    throw new Error("Product not found.");
  }
  invalidateTtlCache("dashboard-stats");
  return toAdminProduct(row, await getBodyShapeById(row.bodyShapeId));
}

const availabilityInput = z.object({
  type: z.enum(FULFILMENT_TYPES, {errorMap: () => ({message: "Choose Ready Stock or Open Order."})}),
  quantity: z.number({invalid_type_error: "The quantity must be a whole number."}).int("The quantity must be a whole number.").min(0, "The quantity cannot be below 0.").max(9999, "The quantity can be at most 9,999.").optional(),
  weeks: z
    .object({min: z.number().int().min(1).max(52), max: z.number().int().min(1).max(52)}, {errorMap: () => ({message: "The waiting time must be 1 to 52 weeks."})})
    .optional()
});

// The Ready Stock / Open Order switch in the product list. It changes nothing else about the product,
// and an open order keeps the waiting time it already had unless a new one is sent.
export async function setProductAvailability(slug: string, input: unknown): Promise<AdminProduct> {
  const parsed = availabilityInput.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Choose Ready Stock or Open Order.");
  const [existing] = await db
    .select({min: products.leadTimeWeeksMin, max: products.leadTimeWeeksMax})
    .from(products)
    .where(eq(products.slug, slug));
  if (!existing) throw new Error("Product not found.");
  const [row] = await db
    .update(products)
    .set({...availabilityFields(parsed.data.type, parsed.data.quantity ?? null, parsed.data.weeks ?? existing), updatedAt: new Date()})
    .where(eq(products.slug, slug))
    .returning();
  if (!row) throw new Error("Product not found.");
  invalidateTtlCache("dashboard-stats");
  return toAdminProduct(row, await getBodyShapeById(row.bodyShapeId));
}
