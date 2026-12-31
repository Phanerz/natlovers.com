CREATE TABLE "stockist_folders" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"parent_id" text,
	"stockist_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "stockist_folders_stockist_id_unique" UNIQUE("stockist_id")
);
--> statement-breakpoint
ALTER TABLE "stockist_folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stockist_bills" ALTER COLUMN "status" SET DEFAULT 'posted';--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "paid" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "paid_on" date;--> statement-breakpoint
ALTER TABLE "stockist_files" ADD COLUMN "folder_id" text;--> statement-breakpoint
ALTER TABLE "stockists" ADD COLUMN "report_name" text;--> statement-breakpoint
ALTER TABLE "stockists" ADD COLUMN "display_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "stockist_folders" ADD CONSTRAINT "stockist_folders_parent_id_stockist_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."stockist_folders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockist_folders" ADD CONSTRAINT "stockist_folders_stockist_id_stockists_id_fk" FOREIGN KEY ("stockist_id") REFERENCES "public"."stockists"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stockist_folders_parent_idx" ON "stockist_folders" USING btree ("parent_id");--> statement-breakpoint
ALTER TABLE "stockist_files" ADD CONSTRAINT "stockist_files_folder_id_stockist_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."stockist_folders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stockist_files_folder_idx" ON "stockist_files" USING btree ("folder_id");--> statement-breakpoint
ALTER TABLE "stockists" ADD CONSTRAINT "stockists_report_name_unique" UNIQUE("report_name");--> statement-breakpoint
-- The list starts in the order the Outlets page already has.
UPDATE "stockists" SET "display_order" = placed.position FROM (
  SELECT s.id, row_number() OVER (ORDER BY l.display_order NULLS LAST, s.name) AS position
  FROM "stockists" s LEFT JOIN "locations" l ON l.id = s.location_id
) placed WHERE placed.id = "stockists".id;
