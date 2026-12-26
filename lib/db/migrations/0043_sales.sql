CREATE TABLE "sale_counter" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"last_serial" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sale_counter" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sale_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"sale_id" text NOT NULL,
	"kind" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"uploaded_by_email" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sale_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sale_items" (
	"id" text PRIMARY KEY NOT NULL,
	"sale_id" text NOT NULL,
	"order_item_id" text,
	"product_slug" text,
	"product_name" text NOT NULL,
	"product_type" text,
	"sku" text,
	"quantity" integer NOT NULL,
	"price_idr" integer NOT NULL,
	"price_usd_cents" integer,
	"image_url" text,
	"stock_taken" integer DEFAULT 0 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sale_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sales" (
	"id" text PRIMARY KEY NOT NULL,
	"serial" integer NOT NULL,
	"channel" text NOT NULL,
	"status" text DEFAULT 'confirmed' NOT NULL,
	"order_id" text,
	"order_ref" text,
	"sold_on" date NOT NULL,
	"location_id" text,
	"location_name" text,
	"buyer_name" text,
	"buyer_phone" text,
	"buyer_email" text,
	"address" text,
	"reference_number" text,
	"note" text,
	"currency" text DEFAULT 'IDR' NOT NULL,
	"total_idr" integer NOT NULL,
	"total_usd_cents" integer,
	"recorded_by_email" text NOT NULL,
	"voided_at" timestamp,
	"voided_by_email" text,
	"idempotency_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "sales_serial_unique" UNIQUE("serial"),
	CONSTRAINT "sales_order_id_unique" UNIQUE("order_id"),
	CONSTRAINT "sales_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "sales" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sale_documents" ADD CONSTRAINT "sale_documents_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sale_documents_sale_idx" ON "sale_documents" USING btree ("sale_id");--> statement-breakpoint
CREATE INDEX "sale_items_sale_idx" ON "sale_items" USING btree ("sale_id");--> statement-breakpoint
CREATE INDEX "sales_location_idx" ON "sales" USING btree ("location_id");