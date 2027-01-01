import {sql} from "drizzle-orm";
import {
  type AnyPgColumn,
  bigserial,
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex
} from "drizzle-orm/pg-core";

type ProviderType = "oauth" | "email" | "credentials";

// RLS note (applies to every table below): the app's own Postgres role
// (see DB_POSTGRES_URL  -  connects as the Supabase-managed `postgres` role)
// has BYPASSRLS, confirmed via `select rolbypassrls from pg_roles`, so none
// of this affects the Next.js server's own queries. What it does affect is
// Supabase's auto-generated PostgREST/GraphQL API, which is reachable by
// anyone holding the project's anon key regardless of whether this app
// happens to use it  -  RLS is what stands between that API and this data.
//
// This app authenticates entirely through NextAuth (its own session table,
// checked server-side), not Supabase Auth  -  no Supabase JWT is ever issued
// for a signed-in user, so `auth.uid()` is always null for every request
// PostgREST receives here. A policy written as `auth.uid() = user_id`
// would look like a real "read your own row" rule but would never actually
// match anyone, since there's no session for it to match against  -  writing
// one would be misleading, not protective. So every PII-bearing table below
// gets RLS enabled with *no* policies for `anon`/`authenticated`, which
// means default-deny for the public API while the app itself is unaffected.
// Only genuinely public storefront data (products, hero cards) gets a real
// anon-readable policy, since that data is meant to be public regardless of
// which door it's read through.
// Admin-managed catalog of real bag/doll bodies (e.g. "Oval Mdg INBB",
// "Cowak L")  -  a product picks exactly one, via products.bodyShapeId below,
// replacing the old Small/Medium/Large size system with the workshop's own
// real named bodies and their real measurements. Two dimension vocabularies
// share one row rather than two tables, since a body is only ever one or
// the other: `shapeType: "box"` uses width/height/depth (widthBottomCm is
// for a tapered body whose rim and base widths differ, e.g. an oval basket
// quoted as "40/27"); `shapeType: "round"` uses diameter/thickness, with
// height only when the body is tall enough to have one distinct from its
// thickness (e.g. Bumbung) rather than a flat drum shape (e.g. Rebana).
// Every dimension column is nullable  -  a real body can exist in the
// catalog before its measurements are known (e.g. "Palit lodong/bucket",
// out of stock with no measurement yet), and the admin fills them in once
// they have the piece in hand.
export const bodyShapes = pgTable("body_shapes", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  shapeType: text("shape_type").notNull(),
  widthCm: doublePrecision("width_cm"),
  widthBottomCm: doublePrecision("width_bottom_cm"),
  heightCm: doublePrecision("height_cm"),
  depthCm: doublePrecision("depth_cm"),
  diameterCm: doublePrecision("diameter_cm"),
  thicknessCm: doublePrecision("thickness_cm"),
  // "Body habis"  -  the workshop is temporarily out of this body, but it
  // stays in the catalog (existing products keep it assigned, its real
  // dimensions keep showing) rather than being archived, which is for a
  // body that's been retired from the catalog entirely.
  inStock: boolean("in_stock").notNull().default(true),
  notes: text("notes"),
  isArchived: boolean("is_archived").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow()
}).enableRLS();

export const products = pgTable(
  "products",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    priceIdr: integer("price_idr").notNull(),
    // The price in US dollars, set by hand (in cents) beside the rupiah price: each currency has
    // its own fixed price, nothing is converted at an exchange rate.
    priceUsdCents: integer("price_usd_cents"),
    compareAtPriceUsdCents: integer("compare_at_price_usd_cents"),
    // Optional strike-through reference price and internal cost, both IDR
    // like priceIdr. Neither is customer-facing beyond compareAtPriceIdr's
    // strike-through use  -  costPriceIdr is for margin visibility in the
    // admin only, never sent to any storefront-facing query.
    compareAtPriceIdr: integer("compare_at_price_idr"),
    costPriceIdr: integer("cost_price_idr"),
    // Sanitized HTML (see lib/sanitize-html.ts), written by the admin rich
    // text editor. Pre-existing rows hold plain text from before that editor
    // existed  -  safe to render as-is since plain text has no markup to
    // misinterpret, as long as the render site keeps white-space: pre-wrap.
    description: text("description"),
    // Short, plain-text summary shown near the price (search-result-style),
    // distinct from the longer rich `description` above.
    shortDescription: text("short_description"),
    images: text("images").array().notNull().default([]),
    // Whether the storefront gallery's click-to-expand/zoom lightbox is
    // offered for this product  -  see components/product/product-gallery.tsx.
    imageZoomEnabled: boolean("image_zoom_enabled").notNull().default(true),
    // Bags/Dolls-only. References bodyShapes above  -  null means
    // "unassigned," the grandfathered state every product migrated from the
    // old Small/Medium/Large size system starts in (see the body-shapes
    // migration), not an error state. onDelete: "set null" so removing a
    // body from the catalog un-assigns it from any product rather than
    // failing or cascading.
    bodyShapeId: text("body_shape_id").references(() => bodyShapes.id, {onDelete: "set null"}),
    // Bags/Dolls-only. A coarse, admin-assigned Small/Medium/Large browsing
    // tag  -  independent of bodyShapeId above, which carries the product's
    // real dimensions. This is purely for catalogue filtering/labelling
    // (an admin picks whichever bucket best fits the body they assigned),
    // not a customer purchase choice and not tied to any real measurement
    // or price delta  -  both of those were the old size system, which this
    // does not bring back.
    size: text("size"),
    // A manual size classification for a bag whose proportions make the
    // calculated one (lib/size-standard.ts) misleading. Null means the size
    // above is the calculated one. The reason column is no longer used.
    sizeOverride: text("size_override"),
    sizeOverrideReason: text("size_override_reason"),
    materials: text("materials").array().notNull().default([]),
    // No longer used: sizes and measurements always come from the assigned body.
    dimensions: text("dimensions"),
    // Bags-only.
    shape: text("shape"),
    handleType: text("handle_type"),
    // Per-product colour options, each an admin-entered hex swatch (not a
    // fixed enum). Defaults to true/on: colour choice shows for a product
    // unless the admin explicitly turns it off for one that genuinely has
    // none. Same pattern for handle colour, a separate axis from bag body
    // colour.
    hasBaseColour: boolean("has_base_colour").notNull().default(true),
    baseColourOptions: jsonb("base_colour_options").$type<{label: string; hex: string}[]>(),
    hasHandleColour: boolean("has_handle_colour").notNull().default(true),
    handleColourOptions: jsonb("handle_colour_options").$type<{label: string; hex: string}[]>(),
    // A third, simpler options axis alongside base/handle colour  -  free-text
    // labels (e.g. "Initials (Embroidery)"), not hex swatches, for a product
    // whose customisation isn't colour-based. Off by default, unlike the
    // colour axes above, since it doesn't apply to most products.
    hasPersonalisation: boolean("has_personalisation").notNull().default(false),
    personalisationOptions: jsonb("personalisation_options").$type<string[]>(),
    // Admin-built customisation (see lib/product-options.ts): extra dolls,
    // pets, per-part colours, reference photos, with prices. Null = none, which
    // is how every existing product behaves.
    customisation: jsonb("customisation").$type<import("@/lib/product-options").ProductOptions>(),
    // Accessories-only.
    accessoryCategory: text("accessory_category"),
    productType: text("product_type").notNull(),
    // Free-text refinement under productType (e.g. productType "Bags",
    // subcategory "Backpacks")  -  not a managed taxonomy, just a label the
    // admin types, since the real filterable taxonomy is still shape/handle/
    // materials for Bags and their equivalents for other types.
    subcategory: text("subcategory"),
    tags: text("tags").array().notNull().default([]),
    // Same free-text-array pattern as tags  -  a product can belong to
    // several named collections (e.g. "Spring Collection 2025") with no
    // separate collections table to manage; existing names just get reused
    // as the admin types them on other products.
    collections: text("collections").array().notNull().default([]),
    soldOut: boolean("sold_out").notNull().default(false),
    // status decides storefront exposure; isActive below stays the single
    // real gate every existing query already filters on (RLS policy
    // included) and is always kept in sync with it: isActive = status =
    // 'active'. There used to be a separate visibility axis (public/
    // private/hidden) layered on top of status, but that was one dial too
    // many for what admins actually needed  -  a product is either live
    // (active) or it isn't (draft/archived), full stop.
    status: text("status").notNull().default("active"),
    // Set the first time status becomes 'active'; left alone after that
    // (including if the product is later archived) so it keeps answering
    // "when did this first go live," not "when did it last change."
    publishedAt: timestamp("published_at"),
    isActive: boolean("is_active").notNull().default(true),
    // Optional  -  most products don't track a count yet. When set, it's
    // decremented on payment confirmation (see markOrderPaid in lib/orders.ts)
    // and floored at 0 rather than going negative.
    stock: integer("stock"),
    lowStockThreshold: integer("low_stock_threshold"),
    // Whether an order can be placed once stock hits 0. Irrelevant while
    // stock is null (not tracked at all).
    allowBackorders: text("allow_backorders").notNull().default("deny"),
    // Includes the "NAT-" prefix (e.g. "NAT-BAG007"), stored whole rather than
    // split, so every read site (table, form, order emails) shows the same
    // string without reassembling it. Optional  -  older products have none.
    productCode: text("product_code").unique(),
    vendor: text("vendor"),
    // SEO card overrides  -  null falls back to name/shortDescription at
    // render time, so most products never need these set explicitly.
    metaTitle: text("meta_title"),
    metaDescription: text("meta_description"),
    // An admin's unsaved edit-form state, staged here by the "Preview"
    // action so /catalogue/[slug]?preview=1 (admin-only, see
    // getProductForPreview) can render it through the real storefront page
    // components without touching the live columns above. Cleared back to
    // null whenever a real "Save changes" publish happens (see
    // updateProduct), since the live row now supersedes it. Never read by
    // any public/customer-facing query.
    draftData: jsonb("draft_data"),
    // Atelier limits (see lib/limits.ts). capGroup is PIECES or ATELIER_EXTRAS; null means "use the
    // default for this product type". maxPerOrder null means "use the group's per-order limit".
    // The lead time range, in weeks, is optional: nothing is shown on the storefront unless set.
    capGroup: text("cap_group"),
    maxPerOrder: integer("max_per_order"),
    leadTimeWeeksMin: integer("lead_time_weeks_min"),
    leadTimeWeeksMax: integer("lead_time_weeks_max"),
    // "made_to_order" (the default, counted towards the monthly cap) or "ready_to_ship" (finished
    // stock: limited by `stock`, not counted, no lead time). dispatchNote is an optional line shown
    // with a ready-to-ship product, for example how soon it is posted.
    fulfilmentType: text("fulfilment_type").notNull().default("made_to_order"),
    dispatchNote: text("dispatch_note"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow()
  },
  (table) => [
    // Only active/visible products  -  a hidden or deactivated product must
    // stay invisible to the public API the same way it's invisible on the
    // storefront. Writes are never granted here: creating/editing products
    // stays server-only via the bypassing app role.
    pgPolicy("Public can view active products", {
      as: "permissive",
      for: "select",
      to: "anon",
      using: sql`${table.isActive} = true`
    })
  ]
).enableRLS();

// Editorial collection banners shown between the products in the catalogue
// grid (e.g. "The Garden Collection"). A banner is never a product: it is
// slotted into the displayed list after insert_after products (0 = before the
// first), optionally only in one category, and spans desktop_span grid cells on
// large screens and mobile_span on phones. Rows are ordered by display_order.
export const catalogueBanners = pgTable(
  "catalogue_banners",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    eyebrow: text("eyebrow"),
    title: text("title").notNull(),
    description: text("description"),
    imageUrl: text("image_url").notNull(),
    ctaLabel: text("cta_label"),
    // An internal path ("/catalogue?type=Bags") or an https URL.
    destinationUrl: text("destination_url"),
    isActive: boolean("is_active").notNull().default(true),
    // Null = shown in every category; otherwise a product type ("Bags", ...).
    category: text("category"),
    insertAfter: integer("insert_after").notNull().default(6),
    // '1x1' | '2x1' | 'full'
    desktopSpan: text("desktop_span").notNull().default("2x1"),
    // 'full' | 'single'
    mobileSpan: text("mobile_span").notNull().default("full"),
    // 'dark' | 'light' | 'none'  -  the wash laid over the image behind the text.
    overlay: text("overlay").notNull().default("dark"),
    displayOrder: integer("display_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow()
  },
  () => [
    pgPolicy("Public can view active catalogue banners", {
      as: "permissive",
      for: "select",
      to: "anon",
      using: sql`is_active = true`
    })
  ]
).enableRLS();

// Hero card stack (Tinder-style swipeable deck on the homepage hero). Rows
// are shown in displayOrder; card_type picks which field the card renders
// from ('color' -> colorValue, 'image' -> imageUrl).
export const heroCards = pgTable(
  "hero_cards",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    displayOrder: integer("display_order").notNull().default(0),
    cardType: text("card_type").notNull().default("color"),
    colorValue: text("color_value"),
    imageUrl: text("image_url"),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  () => [
    // Every row here is meant to be shown on the public homepage  -  there's
    // no hidden/draft state, so no filter is needed on top of "public".
    pgPolicy("Public can view hero cards", {as: "permissive", for: "select", to: "anon", using: sql`true`})
  ]
).enableRLS();

// NextAuth @auth/drizzle-adapter Postgres schema, matched field-for-field to
// the adapter's own table definitions (packages/adapter-drizzle/src/lib/pg.ts)
// so DrizzleAdapter(db) works with no custom table mapping.
export const users = pgTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("emailVerified", {mode: "date"}),
  image: text("image"),
  // App-specific additions beyond the adapter's required shape  -  the
  // adapter only ever reads/writes the four columns above, so these are
  // safely ignored by it and only touched by our own /api/account route.
  phone: text("phone"),
  bio: text("bio"),
  // When the account was made. Kept since January 2027; null for an account older than that.
  createdAt: timestamp("created_at").defaultNow(),
  // Ordered list of up to 4 metric keys (see lib/admin-widgets.ts) an admin
  // has chosen to pin to their account-page overview  -  array order is
  // display order. Null/empty means "hasn't customized yet," which the app
  // treats as the same default 4-widget set the page always showed before
  // this was configurable, not an empty section. Non-admin accounts never
  // write this column at all (the picker UI is admin-gated), so it stays
  // null for every regular customer.
  adminWidgets: text("admin_widgets").array()
}).enableRLS();

// A customer's reusable, editable shipping address  -  kept separate from any
// order so it can be added/edited/reused across checkouts. What actually
// ships with a given order is a frozen copy on that order row (see the
// shipping* columns below), not a live reference to a row here, so editing
// or deleting a saved address here never rewrites history for an order
// that already shipped.
export const addresses = pgTable("addresses", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, {onDelete: "cascade"}),
  label: text("label").notNull().default("Home"),
  recipientName: text("recipient_name").notNull(),
  phone: text("phone").notNull(),
  street: text("street").notNull(),
  city: text("city").notNull(),
  // Not every country uses a province/state  -  Singapore and Hong Kong
  // addresses, for instance, genuinely don't have one, so this stays
  // optional rather than forcing a fake value in to satisfy a NOT NULL.
  province: text("province"),
  postalCode: text("postal_code").notNull(),
  country: text("country").notNull().default("Indonesia"),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow()
}).enableRLS();

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    productSlug: text("product_slug").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    compositePk: primaryKey({columns: [table.userId, table.productSlug]})
  })
).enableRLS();

export const cartItems = pgTable(
  "cart_items",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    productSlug: text("product_slug").notNull(),
    quantity: integer("quantity").notNull().default(1),
    // The customisation chosen when this line was added (a ProductSelection  -
    // see lib/product-selection.ts), or null for a product added with no
    // customisation, e.g. an Accessory. One line per product per
    // user (same composite PK as before), so re-adding the same product with
    // a different configuration replaces the stored config rather than
    // creating a second line  -  the same "last write wins" behaviour the
    // quantity field already has.
    config: jsonb("config"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow()
  },
  (table) => ({
    compositePk: primaryKey({columns: [table.userId, table.productSlug]})
  })
).enableRLS();

export const orders = pgTable("orders", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, {onDelete: "cascade"}),
  orderRef: text("order_ref").notNull().unique(),
  status: text("status").notNull().default("pending_transfer"),
  totalIdr: integer("total_idr").notNull(),
  // What the customer chose to pay in. "IDR" orders use totalIdr; "USD" orders use totalUsdCents
  // (totalIdr then only holds the rupiah list price, for reference).
  currency: text("currency").notNull().default("IDR"),
  totalUsdCents: integer("total_usd_cents"),
  bankName: text("bank_name").notNull(),
  accountName: text("account_name").notNull(),
  accountNumber: text("account_number").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  // Payment-confirmation audit trail. Stored as a plain email snapshot
  // rather than a userId FK so the record survives even if that admin
  // account is later renamed or removed  -  if a customer disputes a
  // payment, this needs to keep answering "who marked it paid and when"
  // regardless of what happens to the admin's account afterward.
  confirmedByEmail: text("confirmed_by_email"),
  confirmedAt: timestamp("confirmed_at"),
  // Shipment tracking, set once an admin fulfills a paid order.
  trackingCourier: text("tracking_courier"),
  trackingNumber: text("tracking_number"),
  // Shipping address, frozen at checkout time  -  same snapshot philosophy as
  // order_items' productName/priceIdr: this is what actually shipped, so it
  // must stay accurate even if the customer later edits or deletes the
  // saved address it was copied from.
  shippingRecipientName: text("shipping_recipient_name").notNull(),
  shippingPhone: text("shipping_phone").notNull(),
  shippingStreet: text("shipping_street").notNull(),
  shippingCity: text("shipping_city").notNull(),
  shippingProvince: text("shipping_province"),
  shippingPostalCode: text("shipping_postal_code").notNull(),
  shippingCountry: text("shipping_country").notNull(),
  // A bank-transfer order is held for 24 hours; after that the expiry job marks it expired and its
  // slots are released. Null for orders placed before this existed (they never expire).
  expiresAt: timestamp("expires_at"),
  // Where the piece is in the atelier, separate from payment status: received, in_atelier,
  // finishing, shipped.
  fulfilmentStage: text("fulfilment_stage").notNull().default("received"),
  fulfilmentStageUpdatedAt: timestamp("fulfilment_stage_updated_at"),
  cancelledAt: timestamp("cancelled_at"),
  cancelledByEmail: text("cancelled_by_email"),
  // Client-generated key for one checkout attempt; a repeated submit returns the same order.
  idempotencyKey: text("idempotency_key")
}, (table) => [uniqueIndex("orders_user_idempotency_key").on(table.userId, table.idempotencyKey)]).enableRLS();

// Snapshots product name/price at order time  -  deliberately not a foreign
// key to `products`, so an order stays accurate even if the product is
// later edited, deactivated, or deleted from the catalogue.
export const orderItems = pgTable("order_items", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, {onDelete: "cascade"}),
  productSlug: text("product_slug").notNull(),
  productName: text("product_name").notNull(),
  priceIdr: integer("price_idr").notNull(),
  priceUsdCents: integer("price_usd_cents"),
  quantity: integer("quantity").notNull(),
  // The limit group this line counted against when it was ordered (PIECES or ATELIER_EXTRAS).
  capGroup: text("cap_group"),
  // "ready_to_ship" when the product was ready stock at the time. Null (every older line) means made
  // to order. Ready lines are not counted towards the monthly cap, and the snapshot keeps that
  // true even if the product is switched later.
  fulfilmentType: text("fulfilment_type"),
  // What the piece looked like and was called at checkout, so an order email can show it from this
  // row alone. Null on every older line (those fall back to the live product).
  imageUrl: text("image_url"),
  shortDescription: text("short_description"),
  // The hex of the chosen base and handle colour. The config only keeps their names.
  baseColourHex: text("base_colour_hex"),
  handleColourHex: text("handle_colour_hex"),
  // Snapshot of the cart line's config at checkout time, same snapshot
  // philosophy as productName/priceIdr above  -  what was actually ordered
  // must stay legible even if the cart line it came from is long gone.
  config: jsonb("config")
}).enableRLS();

// Single shared row (id "default") for the /aoh pricing calculator's rate
// table and settings  -  there's no login for that tool, so this is the one
// config every device reads and writes, last write wins. RLS enabled with
// no policies: same default-deny-to-the-public-API treatment as every other
// non-public table here, since this is internal shop pricing, not
// storefront content.
export const aohConfig = pgTable("aoh_config", {
  id: text("id").primaryKey().default("default"),
  priceData: jsonb("price_data").notNull(),
  settings: jsonb("settings").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow()
}).enableRLS();

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    type: text("type").$type<ProviderType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state")
  },
  (account) => ({
    compositePk: primaryKey({columns: [account.provider, account.providerAccountId]})
  })
).enableRLS();

export const sessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, {onDelete: "cascade"}),
  expires: timestamp("expires", {mode: "date"}).notNull()
}).enableRLS();

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", {mode: "date"}).notNull()
  },
  (verificationToken) => ({
    compositePk: primaryKey({columns: [verificationToken.identifier, verificationToken.token]})
  })
).enableRLS();

// LEGACY: the Custom Studio was removed from the site. These tables (custom_requests,
// custom_request_images and store_settings) are kept only so requests already received
// are not lost; nothing reads or writes them any more, and they can be dropped later.
//
// Custom Studio intake. A request is the customer's *configuration* plus
// their inspiration photos  -  not an order. It carries an estimated price
// the studio can revise (finalPriceIdr) once someone has actually looked at
// what was asked for, which is why the two are separate columns rather than
// one price that gets overwritten: the quote and what the customer was
// originally shown both need to stay legible side by side.
//
// `configuration` is jsonb because each product type has a genuinely
// different shape (a bag has shape/handle/colour, a doll has subject and
// size) and modelling three divergent option sets as nullable columns would
// mean a table where most columns are null on most rows. The authoritative
// shapes live in lib/custom-studio.ts as zod schemas and are validated on
// write, so the looseness is at the storage layer only.
export const customRequests = pgTable(
  "custom_requests",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Human-quotable reference shown to the customer on the success screen
    // and used by the studio when they get back in touch. Null while the
    // row is still a draft  -  a draft has nothing to quote yet  -  and
    // assigned once at submit time.
    requestRef: text("request_ref").unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    // One of shopProductTypes (Bags/Dolls/Apparels), matching the catalogue
    // vocabulary rather than inventing a second set of type names.
    productType: text("product_type").notNull(),
    configuration: jsonb("configuration").notNull().default({}),
    // Prices are stored in IDR like orders.totalIdr  -  IDR is the currency
    // the business actually operates in, and every display currency in the
    // app is a formatted conversion of it (see lib/format.ts). `currency`
    // records which one the customer was *looking at* when they submitted,
    // so a follow-up conversation can be held in the same units they saw.
    estimatedPriceIdr: integer("estimated_price_idr").notNull().default(0),
    finalPriceIdr: integer("final_price_idr"),
    currency: text("currency").notNull().default("IDR"),
    notes: text("notes"),
    status: text("status").notNull().default("draft"),
    // Studio-only. Never returned by any customer-facing query.
    adminNotes: text("admin_notes"),
    submittedAt: timestamp("submitted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow()
  },
  (table) => ({
    // A customer has at most one open draft at a time, so returning to
    // /custom resumes rather than accumulating abandoned rows. Enforced in
    // the database rather than by a read-then-write in the route, because
    // two tabs saving at once would otherwise both find "no draft" and both
    // insert. Partial, so it constrains only drafts and never submitted
    // requests  -  a customer may of course submit as many as they like.
    oneDraftPerUser: uniqueIndex("custom_requests_one_draft_per_user")
      .on(table.userId)
      .where(sql`status = 'draft'`),
    statusIdx: index("custom_requests_status_idx").on(table.status),
    userIdx: index("custom_requests_user_idx").on(table.userId)
  })
).enableRLS();

// Inspiration photos uploaded alongside a request. storageKey is the Vercel
// Blob pathname, kept separately from the public url so the blob can still
// be deleted after the fact  -  url alone is enough to display an image but
// not to manage it.
export const customRequestImages = pgTable(
  "custom_request_images",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    customRequestId: text("custom_request_id")
      .notNull()
      .references(() => customRequests.id, {onDelete: "cascade"}),
    url: text("url").notNull(),
    storageKey: text("storage_key").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    requestIdx: index("custom_request_images_request_idx").on(table.customRequestId)
  })
).enableRLS();

// Single-row store-wide settings. Exists for the Custom Studio intake
// pause  -  the studio is one small team in Yogyakarta, and the honest
// failure mode of a public custom-order form is accepting more work than
// there are hands to make it. The pause is the capacity guardrail: it
// closes new submissions without taking the page down or losing drafts.
//
// Keyed by a fixed id rather than being a schemaless key/value store so
// each setting stays a real typed column.
// Small pieces of editable site copy and pictures, one row per piece (for example the "Anita Yan"
// card on the home page). value is JSON so each piece can have its own fields.
export const siteContent = pgTable("site_content", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedByEmail: text("updated_by_email"),
  updatedAt: timestamp("updated_at").notNull().defaultNow()
}).enableRLS();

export const storeSettings = pgTable("store_settings", {
  id: text("id").primaryKey().default("default"),
  customIntakePaused: boolean("custom_intake_paused").notNull().default(false),
  // Optional override for the message shown in place of the studio form.
  // Null falls back to the default copy in lib/custom-studio.ts.
  customIntakePausedMessage: text("custom_intake_paused_message"),
  // Atelier limits, editable on the admin Atelier page. The extras group has no monthly cap unless
  // one is set. wholesaleContactUrl is where "get in touch" links go; empty until set.
  piecesMonthlyCap: integer("pieces_monthly_cap").notNull().default(50),
  piecesMaxPerOrder: integer("pieces_max_per_order").notNull().default(5),
  extrasMaxPerOrder: integer("extras_max_per_order").notNull().default(10),
  extrasMonthlyCap: integer("extras_monthly_cap"),
  wholesaleContactUrl: text("wholesale_contact_url"),
  updatedByEmail: text("updated_by_email"),
  updatedAt: timestamp("updated_at").notNull().defaultNow()
}).enableRLS();

// Who changed which limit, when, from what to what.
export const limitChanges = pgTable("limit_changes", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  setting: text("setting").notNull(),
  oldValue: text("old_value"),
  newValue: text("new_value"),
  changedByEmail: text("changed_by_email").notNull(),
  changedAt: timestamp("changed_at").notNull().defaultNow()
}).enableRLS();

// Email-only waiting list for when the atelier's monthly limit is reached.
export const waitingList = pgTable(
  "waiting_list",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    email: text("email").notNull(),
    // "id" or "en": the language the person saw the form in, used for the emails sent to them.
    language: text("language").notNull().default("en"),
    unsubscribeToken: text("unsubscribe_token").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    notifiedAt: timestamp("notified_at"),
    unsubscribedAt: timestamp("unsubscribed_at")
  },
  (table) => [
    uniqueIndex("waiting_list_email_unique").on(table.email),
    uniqueIndex("waiting_list_unsubscribe_token_unique").on(table.unsubscribeToken)
  ]
).enableRLS();

// A tiny hit log for rate limiting public forms (the waiting list). The key is a hash, never a raw
// address.
export const rateLimitHits = pgTable(
  "rate_limit_hits",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    key: text("key").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => [index("rate_limit_hits_key_created").on(table.key, table.createdAt)]
).enableRLS();

// The public /outlets page's studio + stockist list. type is plain text
// rather than a Postgres enum, matching bodyShapes.shapeType's own pattern
// elsewhere in this file  -  the fixed set of allowed values is enforced
// with zod at the admin write path (see lib/admin-locations.ts). No icon
// column: every marker is the same house pictogram, sized by type
// (main_studio vs stockist) rather than admin-picked, so there's nothing
// to store beyond type itself. contact is optional (studio has a WhatsApp
// number, a stockist may not). displayOrder controls the list order; the
// map itself no longer numbers pins, so this is purely a sort key now.
export const locations = pgTable(
  "locations",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text("name").notNull(),
    type: text("type").notNull(),
    addressLine1: text("address_line_1").notNull(),
    addressLine2: text("address_line_2"),
    latitude: numeric("latitude", {precision: 9, scale: 6, mode: "number"}).notNull(),
    longitude: numeric("longitude", {precision: 9, scale: 6, mode: "number"}).notNull(),
    hoursDisplay: text("hours_display"),
    contact: text("contact"),
    displayOrder: integer("display_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow()
  },
  (table) => [
    pgPolicy("Public can view active locations", {
      as: "permissive",
      for: "select",
      to: "anon",
      using: sql`${table.isActive} = true`
    })
  ]
).enableRLS();

// ---------------------------------------------------------------------------
// Add-ons: the felted animals (and later Anita Dolls) a customer attaches to a
// bag through Make it yours. Everything a customer can pick is admin data,
// never hardcoded: species, their colour lists, pose variants and the image
// library. The flat price is one global setting, not a per-record column.
// ---------------------------------------------------------------------------

// Single row (id "default"): the one flat price every add-on costs, whatever
// the species or colour, in both currencies the shop sells in, plus the most
// add-ons one bag may carry.
export const addonSettings = pgTable("addon_settings", {
  id: text("id").primaryKey().default("default"),
  priceIdr: integer("price_idr").notNull().default(180000),
  priceUsdCents: integer("price_usd_cents").notNull().default(1000),
  maxPerBag: integer("max_per_bag").notNull().default(4),
  updatedAt: timestamp("updated_at").notNull().defaultNow()
}).enableRLS();

// A named list of colours that more than one species can share (Kangaroo and
// Koala point at the same group). Species with their own list get a group of
// their own, so the model is uniform.
export const addonColourGroups = pgTable("addon_colour_groups", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow()
}).enableRLS();

// One colour in a group. `kind` is "solid" (one hex), "two_tone" (two hexes
// split down the middle) or "gradient" (two or three hexes blended). `hexes`
// holds the stops in order. `isDefault` means shown pre-selected to the
// customer; `active` false hides it without deleting it.
export const addonColours = pgTable(
  "addon_colours",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    groupId: text("group_id")
      .notNull()
      .references(() => addonColourGroups.id, {onDelete: "cascade"}),
    label: text("label").notNull(),
    kind: text("kind").notNull().default("solid"),
    hexes: jsonb("hexes").notNull().$type<string[]>(),
    isDefault: boolean("is_default").notNull().default(false),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0)
  },
  (table) => ({
    groupIdx: index("addon_colours_group_idx").on(table.groupId)
  })
).enableRLS();

// One add-on creature. `kind` is "animal" today and "doll" when Anita Dolls
// join, so both reuse the same tables. `active` is the storefront curation
// toggle: an inactive species stays in the system for later reactivation.
export const addonSpecies = pgTable(
  "addon_species",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    kind: text("kind").notNull().default("animal"),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    colourGroupId: text("colour_group_id")
      .notNull()
      .references(() => addonColourGroups.id, {onDelete: "restrict"}),
    // What the pose selector is called for this species ("Pose", "View").
    poseLabel: text("pose_label"),
    // Whether customers choose if this animal is carried (held) or sits on its own.
    carryOption: boolean("carry_option").notNull().default(false),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    slugIdx: uniqueIndex("addon_species_slug_idx").on(table.slug)
  })
).enableRLS();

// Pose or view variants (Cow: Front / Side). A separate axis from colour.
// A species with no rows here shows no pose selector.
export const addonPoses = pgTable(
  "addon_poses",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    speciesId: text("species_id")
      .notNull()
      .references(() => addonSpecies.id, {onDelete: "cascade"}),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull().default(0)
  },
  (table) => ({
    speciesIdx: index("addon_poses_species_idx").on(table.speciesId)
  })
).enableRLS();

// The reference image library. A row with no species is an unassigned photo
// waiting for a human to place it. A row may narrow to a pose and/or a colour;
// the storefront picks the most specific match and falls back to the species'
// primary image.
export const addonImages = pgTable(
  "addon_images",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    speciesId: text("species_id").references(() => addonSpecies.id, {onDelete: "set null"}),
    poseId: text("pose_id").references(() => addonPoses.id, {onDelete: "set null"}),
    colourId: text("colour_id").references(() => addonColours.id, {onDelete: "set null"}),
    url: text("url").notNull(),
    // Set for Blob uploads, null for files shipped in /public.
    storageKey: text("storage_key"),
    caption: text("caption"),
    // Zoom applied when a shared photo stands in for a species without its own.
    zoom: doublePrecision("zoom").notNull().default(1),
    isPrimary: boolean("is_primary").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    speciesIdx: index("addon_images_species_idx").on(table.speciesId)
  })
).enableRLS();

// What a customer chose, frozen on the order line at checkout. Names and hexes
// are copied, not referenced, so editing or deleting a species later never
// changes an old order. The price columns are what was charged for this one.
export const orderItemAddons = pgTable(
  "order_item_addons",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    orderItemId: text("order_item_id")
      .notNull()
      .references(() => orderItems.id, {onDelete: "cascade"}),
    speciesId: text("species_id"),
    speciesName: text("species_name").notNull(),
    colourLabel: text("colour_label").notNull(),
    colourKind: text("colour_kind").notNull().default("solid"),
    colourHexes: jsonb("colour_hexes").notNull().$type<string[]>(),
    poseLabel: text("pose_label"),
    // "Carried" or "On its own" when the animal offers that choice.
    carryLabel: text("carry_label"),
    note: text("note"),
    imageUrl: text("image_url"),
    // The customer's own photos of the pet, person or house to copy, shown
    // inline in the admin order view.
    referenceImages: jsonb("reference_images").notNull().$type<string[]>().default(sql`'[]'::jsonb`),
    priceIdr: integer("price_idr").notNull(),
    priceUsdCents: integer("price_usd_cents").notNull(),
    sortOrder: integer("sort_order").notNull().default(0)
  },
  (table) => ({
    itemIdx: index("order_item_addons_item_idx").on(table.orderItemId)
  })
).enableRLS();

// The shared colour palette admin builds every animal colour from: Brown, Black,
// White, Grey, Dark Tan and so on. A swatch picks its stops from here (or a one-off
// hex), so the same basic colour looks the same on every animal. Changing a shade
// here does not rewrite colours already made; it is the palette for new ones.
export const addonLibraryColours = pgTable(
  "addon_library_colours",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text("name").notNull(),
    hex: text("hex").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    nameIdx: uniqueIndex("addon_library_colours_name_idx").on(table.name)
  })
).enableRLS();

// One anonymous row per new device whose visitor chose "Accept all" on the cookie notice:
// the country their connection comes from and whether it was a phone or a laptop. No name,
// email, IP address or any other identifier is stored, so a row cannot be traced to a person.
export const siteVisits = pgTable(
  "site_visits",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    country: text("country").notNull(),
    device: text("device").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    createdIdx: index("site_visits_created_idx").on(table.createdAt)
  })
).enableRLS();

// ---------------------------------------------------------------------------
// Sales: every confirmed sale, from the website or logged by hand (a direct sale, or bags sent to
// a hotel as an outright purchase or on consignment). Each one takes the next serial number, which replaces the
// "XXXX" at the end of the SKU of everything in it. See lib/sales.ts.
// ---------------------------------------------------------------------------

const percent = (name: string) => numeric(name, {precision: 5, scale: 2, mode: "number"});

const bytea = customType<{data: Buffer}>({
  dataType() {
    return "bytea";
  }
});

// Single row (id "default") holding the last serial number given out. It is raised inside the same
// transaction that records the sale, so a number is never skipped, reused or given twice.
export const saleCounter = pgTable("sale_counter", {
  id: text("id").primaryKey().default("default"),
  lastSerial: integer("last_serial").notNull().default(0)
}).enableRLS();

// Who bought it and where it went are copied in, so the record stays true if the order, the
// customer's account or the hotel on the map is changed or removed later.
export const sales = pgTable(
  "sales",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Null only for past sales brought in from a report (source "import"): they never use up a number.
    serial: integer("serial").unique(),
    // What people read and quote: the year of the sale, then the serial ("2027-0038"). Filled in
    // by the database when the sale is saved (migration 0048) and never changed afterwards.
    number: text("number").unique(),
    // website, direct, beli_putus or consignment.
    channel: text("channel").notNull(),
    // confirmed or void. A voided sale keeps its row and its number.
    status: text("status").notNull().default("confirmed"),
    // Website sales only; unique, so one order can never be recorded twice.
    orderId: text("order_id")
      .unique()
      .references(() => orders.id, {onDelete: "set null"}),
    orderRef: text("order_ref"),
    soldOn: date("sold_on", {mode: "string"}).notNull(),
    // The hotel, picked from the places on the Outlets map.
    locationId: text("location_id").references(() => locations.id, {onDelete: "set null"}),
    locationName: text("location_name"),
    buyerName: text("buyer_name"),
    buyerPhone: text("buyer_phone"),
    buyerEmail: text("buyer_email"),
    address: text("address"),
    // The number on the nota of a direct sale, which is the sale's own unless a paper nota has another one,
    // or on the receipt of a store.
    referenceNumber: text("reference_number"),
    note: text("note"),
    currency: text("currency").notNull().default("IDR"),
    totalIdr: integer("total_idr").notNull(),
    totalUsdCents: integer("total_usd_cents"),
    recordedByEmail: text("recorded_by_email").notNull(),
    // The stockist portal only (lib/stockist): who sold it, how the record came about (manual,
    // delivery = an outright purchase received, import = a past sale), what Natlovers earns from it,
    // and the bill it is on. A sale without earnings of its own is worth its full total.
    source: text("source").notNull().default("manual"),
    stockistId: text("stockist_id").references((): AnyPgColumn => stockists.id, {onDelete: "restrict"}),
    payoutIdr: integer("payout_idr"),
    billId: text("bill_id").references((): AnyPgColumn => stockistBills.id, {onDelete: "set null"}),
    // Whether the stockist's money for it has arrived. The day can be unknown for a past sale.
    paid: boolean("paid").notNull().default(false),
    paidOn: date("paid_on", {mode: "string"}),
    // Tells a past sale apart, so bringing in the same report twice adds nothing.
    importKey: text("import_key").unique(),
    voidedAt: timestamp("voided_at"),
    voidedByEmail: text("voided_by_email"),
    // One key per form, so pressing Save twice records one sale.
    idempotencyKey: text("idempotency_key").unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow()
  },
  (table) => ({
    locationIdx: index("sales_location_idx").on(table.locationId),
    soldOnIdx: index("sales_sold_on_idx").on(table.soldOn),
    stockistIdx: index("sales_stockist_idx").on(table.stockistId, table.soldOn),
    billIdx: index("sales_bill_idx").on(table.billId)
  })
).enableRLS();

export const saleItems = pgTable(
  "sale_items",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    saleId: text("sale_id")
      .notNull()
      .references(() => sales.id, {onDelete: "cascade"}),
    // The website order line this came from.
    orderItemId: text("order_item_id"),
    // Null for a piece that is not in the catalogue.
    productSlug: text("product_slug"),
    productName: text("product_name").notNull(),
    productType: text("product_type"),
    // The full SKU with the sale's serial number in it. Null only if the product had no code.
    sku: text("sku"),
    quantity: integer("quantity").notNull(),
    // What one piece was really sold for, after any discount.
    priceIdr: integer("price_idr").notNull(),
    priceUsdCents: integer("price_usd_cents"),
    // The price of one piece before its discount. Null when there was none.
    listPriceIdr: integer("list_price_idr"),
    imageUrl: text("image_url"),
    // How many came off the product's tracked stock, so voiding puts back exactly that many.
    stockTaken: integer("stock_taken").notNull().default(0),
    position: integer("position").notNull().default(0),
    // The stockist portal's columns: see lineAmounts in lib/stockist/shared.ts. Null on other sales.
    stockistProductId: text("stockist_product_id").references((): AnyPgColumn => stockistProducts.id, {onDelete: "restrict"}),
    taxPct: percent("tax_pct"),
    discPct: percent("disc_pct"),
    fixDiscIdr: integer("fix_disc_idr"),
    partnerDiscPct: percent("partner_disc_pct"),
    sharePct: percent("share_pct"),
    netIdr: integer("net_idr"),
    shareIdr: integer("share_idr"),
    partnerDiscIdr: integer("partner_disc_idr"),
    payoutIdr: integer("payout_idr")
  },
  (table) => ({
    saleIdx: index("sale_items_sale_idx").on(table.saleId),
    stockistProductIdx: index("sale_items_stockist_product_idx").on(table.stockistProductId)
  })
).enableRLS();

// Proof of a sale: nota, kwitansi, an email and so on. The file itself is kept here rather than in
// the public photo storage, because it names buyers and amounts; only an admin route serves it.
export const saleDocuments = pgTable(
  "sale_documents",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    saleId: text("sale_id")
      .notNull()
      .references(() => sales.id, {onDelete: "cascade"}),
    kind: text("kind").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    data: bytea("data").notNull(),
    uploadedByEmail: text("uploaded_by_email").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    saleIdx: index("sale_documents_sale_idx").on(table.saleId)
  })
).enableRLS();

// Every correction or removal of a sale, its products or its proof, written by the database itself (the
// triggers in migration 0047), so none can be made without leaving a trace. Rows here can't be changed
// or deleted.
export const saleChanges = pgTable(
  "sale_changes",
  {
    id: bigserial("id", {mode: "number"}).primaryKey(),
    saleId: text("sale_id").notNull(),
    // sales, sale_items or sale_documents
    part: text("part").notNull(),
    action: text("action").notNull(),
    // Only the columns that changed; everything for a removal.
    was: jsonb("was").$type<Record<string, unknown>>().notNull(),
    became: jsonb("became").$type<Record<string, unknown>>(),
    changedByEmail: text("changed_by_email"),
    changedAt: timestamp("changed_at").notNull().defaultNow()
  },
  (table) => ({saleIdx: index("sale_changes_sale_idx").on(table.saleId)})
).enableRLS();

// ---------------------------------------------------------------------------
// Stockist portal (/stockist): the hotels and stores that sell Natlovers pieces, what was sent to
// them and came back, what they sold, and the monthly bills. Sales themselves live in the sales
// table above, so every channel adds up in one place. See lib/stockist.
// ---------------------------------------------------------------------------

const idColumn = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

export const stockists = pgTable("stockists", {
  id: idColumn(),
  name: text("name").notNull().unique(),
  // What their own sales report calls them, when that differs: "Thamrin" for Sarinah Thamrin Jakarta.
  reportName: text("report_name").unique(),
  // The company a store belongs to, e.g. every Sarinah branch.
  groupName: text("group_name"),
  // consignment or beli_putus: what a new delivery to them starts as.
  dealType: text("deal_type").notNull().default("consignment"),
  // Natlovers' share of a consignment sale after tax. Null until someone fills it in.
  sharePct: percent("share_pct"),
  taxPct: percent("tax_pct").notNull().default(11),
  address: text("address"),
  contactName: text("contact_name"),
  phone: text("phone"),
  email: text("email"),
  // Not used any more: the list shows the last delivery date instead.
  deliveryDays: integer("delivery_days").notNull().default(0),
  notes: text("notes"),
  // Its place in the list. The Outlets page follows the same order (lib/stockist/places.ts).
  displayOrder: integer("display_order").notNull().default(0),
  // The same place on the public Outlets map, if it is there.
  locationId: text("location_id")
    .unique()
    .references(() => locations.id, {onDelete: "set null"}),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow()
}).enableRLS();

export const stockistProducts = pgTable("stockist_products", {
  id: idColumn(),
  // The stockist's own code (e.g. WNT0403822) or any code used on the nota.
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  variant: text("variant"),
  description: text("description"),
  // The same piece in the website catalogue: sending it out takes it off the website's stock.
  productSlug: text("product_slug").references(() => products.slug, {onDelete: "set null", onUpdate: "cascade"}),
  images: text("images").array().notNull().default([]),
  retailPriceIdr: integer("retail_price_idr").notNull(),
  vendorPriceIdr: integer("vendor_price_idr").notNull(),
  // draft or validated. Only a validated product can be sent or sold.
  status: text("status").notNull().default("draft"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow()
}).enableRLS();

// Goes up by one per delivery, return and bill, inside the transaction that makes it.
export const stockistCounters = pgTable("stockist_counters", {
  id: text("id").primaryKey(),
  last: integer("last").notNull().default(0)
}).enableRLS();

export const stockistDeliveries = pgTable(
  "stockist_deliveries",
  {
    id: idColumn(),
    reference: text("reference").notNull().unique(),
    // delivery (to the stockist) or return (back to Natlovers).
    kind: text("kind").notNull(),
    stockistId: text("stockist_id")
      .notNull()
      .references(() => stockists.id, {onDelete: "restrict"}),
    dealType: text("deal_type").notNull(),
    internalReference: text("internal_reference"),
    deliveredOn: date("delivered_on", {mode: "string"}).notNull(),
    note: text("note"),
    // draft or validated. Stock moves only when it is validated.
    status: text("status").notNull().default("draft"),
    // The sale a received outright purchase made.
    saleId: text("sale_id").references(() => sales.id, {onDelete: "set null"}),
    idempotencyKey: text("idempotency_key").unique(),
    createdByEmail: text("created_by_email").notNull(),
    validatedByEmail: text("validated_by_email"),
    validatedAt: timestamp("validated_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow()
  },
  (table) => ({
    stockistIdx: index("stockist_deliveries_stockist_idx").on(table.stockistId),
    kindIdx: index("stockist_deliveries_kind_idx").on(table.kind, table.status)
  })
).enableRLS();

export const stockistDeliveryItems = pgTable(
  "stockist_delivery_items",
  {
    id: idColumn(),
    deliveryId: text("delivery_id")
      .notNull()
      .references(() => stockistDeliveries.id, {onDelete: "cascade"}),
    productId: text("product_id")
      .notNull()
      .references(() => stockistProducts.id, {onDelete: "restrict"}),
    quantity: integer("quantity").notNull(),
    // Counted on arrival. Null while the delivery is a draft.
    received: integer("received"),
    // What the stockist pays per piece. Only used for outright purchases.
    unitPriceIdr: integer("unit_price_idr").notNull(),
    position: integer("position").notNull().default(0)
  },
  (table) => ({
    deliveryIdx: index("stockist_delivery_items_delivery_idx").on(table.deliveryId),
    productIdx: index("stockist_delivery_items_product_idx").on(table.productId)
  })
).enableRLS();

// Someone counted what is really on the shelf: delta is the difference from what the records said.
export const stockistStockCounts = pgTable(
  "stockist_stock_counts",
  {
    id: idColumn(),
    stockistId: text("stockist_id")
      .notNull()
      .references(() => stockists.id, {onDelete: "restrict"}),
    productId: text("product_id")
      .notNull()
      .references(() => stockistProducts.id, {onDelete: "restrict"}),
    counted: integer("counted").notNull(),
    delta: integer("delta").notNull(),
    note: text("note"),
    createdByEmail: text("created_by_email").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    stockistIdx: index("stockist_stock_counts_stockist_idx").on(table.stockistId, table.productId)
  })
).enableRLS();

export const stockistBills = pgTable(
  "stockist_bills",
  {
    id: idColumn(),
    number: text("number").notNull().unique(),
    stockistId: text("stockist_id")
      .notNull()
      .references(() => stockists.id, {onDelete: "restrict"}),
    // The first day of the month it covers.
    period: date("period", {mode: "string"}).notNull(),
    reference: text("reference").notNull(),
    billDate: date("bill_date", {mode: "string"}).notNull(),
    amountIdr: integer("amount_idr").notNull(),
    // posted or cancelled. It is paid when every sale on it is paid.
    status: text("status").notNull().default("posted"),
    // Not used any more: sales.paid says what is paid.
    paidOn: date("paid_on", {mode: "string"}),
    createdByEmail: text("created_by_email").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow()
  },
  (table) => ({
    stockistIdx: index("stockist_bills_stockist_idx").on(table.stockistId, table.period)
  })
).enableRLS();

// Notes under a product, a delivery or a bill.
export const stockistComments = pgTable(
  "stockist_comments",
  {
    id: idColumn(),
    subject: text("subject").notNull(),
    subjectId: text("subject_id").notNull(),
    body: text("body").notNull(),
    authorEmail: text("author_email").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    subjectIdx: index("stockist_comments_subject_idx").on(table.subject, table.subjectId)
  })
).enableRLS();

// Folders for the documents. Deleting one is refused while anything is still in it.
export const stockistFolders = pgTable(
  "stockist_folders",
  {
    id: idColumn(),
    name: text("name").notNull(),
    // Null: at the top.
    parentId: text("parent_id").references((): AnyPgColumn => stockistFolders.id, {onDelete: "restrict"}),
    // The folder that papers added to this stockist's deliveries and bills land in.
    stockistId: text("stockist_id")
      .unique()
      .references(() => stockists.id, {onDelete: "set null"}),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    parentIdx: index("stockist_folders_parent_idx").on(table.parentId)
  })
).enableRLS();

// Uploaded papers and tables. Private, like sale_documents: only an admin route serves them.
export const stockistFiles = pgTable(
  "stockist_files",
  {
    id: idColumn(),
    stockistId: text("stockist_id").references(() => stockists.id, {onDelete: "set null"}),
    deliveryId: text("delivery_id").references(() => stockistDeliveries.id, {onDelete: "set null"}),
    billId: text("bill_id").references(() => stockistBills.id, {onDelete: "set null"}),
    // Null: at the top.
    folderId: text("folder_id").references(() => stockistFolders.id, {onDelete: "restrict"}),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    data: bytea("data").notNull(),
    uploadedByEmail: text("uploaded_by_email").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow()
  },
  (table) => ({
    createdIdx: index("stockist_files_created_idx").on(table.createdAt),
    folderIdx: index("stockist_files_folder_idx").on(table.folderId)
  })
).enableRLS();

// How many rupiah one US dollar was worth on each working day (the European Central Bank's daily
// figures). A weekend or holiday uses the working day before it: see the idr_per_usd function in
// migration 0046, and lib/rates.ts, which adds each new day.
export const exchangeRates = pgTable("exchange_rates", {
  day: date("day", {mode: "string"}).primaryKey(),
  idrPerUsd: doublePrecision("idr_per_usd").notNull()
}).enableRLS();
