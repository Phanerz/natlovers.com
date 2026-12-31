CREATE TABLE "stockist_bills" (
	"id" text PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"stockist_id" text NOT NULL,
	"period" date NOT NULL,
	"reference" text NOT NULL,
	"bill_date" date NOT NULL,
	"amount_idr" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"paid_on" date,
	"created_by_email" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "stockist_bills_number_unique" UNIQUE("number")
);
--> statement-breakpoint
ALTER TABLE "stockist_bills" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stockist_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"subject" text NOT NULL,
	"subject_id" text NOT NULL,
	"body" text NOT NULL,
	"author_email" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stockist_comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stockist_counters" (
	"id" text PRIMARY KEY NOT NULL,
	"last" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stockist_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stockist_deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"reference" text NOT NULL,
	"kind" text NOT NULL,
	"stockist_id" text NOT NULL,
	"deal_type" text NOT NULL,
	"internal_reference" text,
	"delivered_on" date NOT NULL,
	"note" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"sale_id" text,
	"idempotency_key" text,
	"created_by_email" text NOT NULL,
	"validated_by_email" text,
	"validated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "stockist_deliveries_reference_unique" UNIQUE("reference"),
	CONSTRAINT "stockist_deliveries_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "stockist_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stockist_delivery_items" (
	"id" text PRIMARY KEY NOT NULL,
	"delivery_id" text NOT NULL,
	"product_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"received" integer,
	"unit_price_idr" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stockist_delivery_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stockist_files" (
	"id" text PRIMARY KEY NOT NULL,
	"stockist_id" text,
	"delivery_id" text,
	"bill_id" text,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"uploaded_by_email" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stockist_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stockist_products" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"variant" text,
	"description" text,
	"product_slug" text,
	"images" text[] DEFAULT '{}' NOT NULL,
	"retail_price_idr" integer NOT NULL,
	"vendor_price_idr" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "stockist_products_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "stockist_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stockist_stock_counts" (
	"id" text PRIMARY KEY NOT NULL,
	"stockist_id" text NOT NULL,
	"product_id" text NOT NULL,
	"counted" integer NOT NULL,
	"delta" integer NOT NULL,
	"note" text,
	"created_by_email" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stockist_stock_counts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stockists" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"group_name" text,
	"deal_type" text DEFAULT 'consignment' NOT NULL,
	"share_pct" numeric(5, 2),
	"tax_pct" numeric(5, 2) DEFAULT 11 NOT NULL,
	"address" text,
	"contact_name" text,
	"phone" text,
	"email" text,
	"delivery_days" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"location_id" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "stockists_name_unique" UNIQUE("name"),
	CONSTRAINT "stockists_location_id_unique" UNIQUE("location_id")
);
--> statement-breakpoint
ALTER TABLE "stockists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales" ALTER COLUMN "serial" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "stockist_product_id" text;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "tax_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "disc_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "fix_disc_idr" integer;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "partner_disc_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "share_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "net_idr" integer;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "share_idr" integer;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "partner_disc_idr" integer;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "payout_idr" integer;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "stockist_id" text;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "payout_idr" integer;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "bill_id" text;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "import_key" text;--> statement-breakpoint
ALTER TABLE "stockist_bills" ADD CONSTRAINT "stockist_bills_stockist_id_stockists_id_fk" FOREIGN KEY ("stockist_id") REFERENCES "public"."stockists"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_deliveries" ADD CONSTRAINT "stockist_deliveries_stockist_id_stockists_id_fk" FOREIGN KEY ("stockist_id") REFERENCES "public"."stockists"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_deliveries" ADD CONSTRAINT "stockist_deliveries_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_delivery_items" ADD CONSTRAINT "stockist_delivery_items_delivery_id_stockist_deliveries_id_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."stockist_deliveries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_delivery_items" ADD CONSTRAINT "stockist_delivery_items_product_id_stockist_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."stockist_products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_files" ADD CONSTRAINT "stockist_files_stockist_id_stockists_id_fk" FOREIGN KEY ("stockist_id") REFERENCES "public"."stockists"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_files" ADD CONSTRAINT "stockist_files_delivery_id_stockist_deliveries_id_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."stockist_deliveries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_files" ADD CONSTRAINT "stockist_files_bill_id_stockist_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."stockist_bills"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_products" ADD CONSTRAINT "stockist_products_product_slug_products_slug_fk" FOREIGN KEY ("product_slug") REFERENCES "public"."products"("slug") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "stockist_stock_counts" ADD CONSTRAINT "stockist_stock_counts_stockist_id_stockists_id_fk" FOREIGN KEY ("stockist_id") REFERENCES "public"."stockists"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_stock_counts" ADD CONSTRAINT "stockist_stock_counts_product_id_stockist_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."stockist_products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockists" ADD CONSTRAINT "stockists_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stockist_bills_stockist_idx" ON "stockist_bills" USING btree ("stockist_id","period");--> statement-breakpoint
CREATE INDEX "stockist_comments_subject_idx" ON "stockist_comments" USING btree ("subject","subject_id");--> statement-breakpoint
CREATE INDEX "stockist_deliveries_stockist_idx" ON "stockist_deliveries" USING btree ("stockist_id");--> statement-breakpoint
CREATE INDEX "stockist_deliveries_kind_idx" ON "stockist_deliveries" USING btree ("kind","status");--> statement-breakpoint
CREATE INDEX "stockist_delivery_items_delivery_idx" ON "stockist_delivery_items" USING btree ("delivery_id");--> statement-breakpoint
CREATE INDEX "stockist_delivery_items_product_idx" ON "stockist_delivery_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "stockist_files_created_idx" ON "stockist_files" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "stockist_stock_counts_stockist_idx" ON "stockist_stock_counts" USING btree ("stockist_id","product_id");--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_stockist_product_id_stockist_products_id_fk" FOREIGN KEY ("stockist_product_id") REFERENCES "public"."stockist_products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_stockist_id_stockists_id_fk" FOREIGN KEY ("stockist_id") REFERENCES "public"."stockists"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_bill_id_stockist_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."stockist_bills"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sale_items_stockist_product_idx" ON "sale_items" USING btree ("stockist_product_id");--> statement-breakpoint
CREATE INDEX "sales_sold_on_idx" ON "sales" USING btree ("sold_on");--> statement-breakpoint
CREATE INDEX "sales_stockist_idx" ON "sales" USING btree ("stockist_id","sold_on");--> statement-breakpoint
CREATE INDEX "sales_bill_idx" ON "sales" USING btree ("bill_id");--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_import_key_unique" UNIQUE("import_key");--> statement-breakpoint
-- The hotels and stores already on the Outlets map are the first stockists. Their share is left empty to be filled in.
INSERT INTO "stockists" ("id", "name", "address", "phone", "location_id")
SELECT DISTINCT ON ("name") gen_random_uuid()::text, "name", concat_ws(', ', "address_line_1", nullif("address_line_2", '')), nullif("contact", ''), "id"
FROM "locations" WHERE "type" = 'stockist' ORDER BY "name", "created_at";
