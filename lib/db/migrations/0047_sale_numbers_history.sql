CREATE TABLE "sale_changes" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"sale_id" text NOT NULL,
	"part" text NOT NULL,
	"action" text NOT NULL,
	"was" jsonb NOT NULL,
	"became" jsonb,
	"changed_by_email" text,
	"changed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sale_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "list_price_idr" integer;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "number" text;--> statement-breakpoint
-- In two steps, so an account made before today stays without a date instead of getting today's.
ALTER TABLE "user" ADD COLUMN "created_at" timestamp;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
CREATE INDEX "sale_changes_sale_idx" ON "sale_changes" USING btree ("sale_id");--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_number_unique" UNIQUE("number");--> statement-breakpoint
-- The number people read: year and month of the sale, then its serial. 2701-0038.
CREATE FUNCTION "public"."set_sale_number"() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.number IS NOT NULL THEN
    NEW.number := OLD.number;
  ELSIF NEW.serial IS NOT NULL AND NEW.number IS NULL THEN
    NEW.number := to_char(NEW.sold_on, 'YYMM') || '-' || lpad(NEW.serial::text, greatest(4, length(NEW.serial::text)), '0');
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "sales_number" BEFORE INSERT OR UPDATE ON "sales" FOR EACH ROW EXECUTE FUNCTION "public"."set_sale_number"();--> statement-breakpoint
UPDATE "sales" SET "serial" = "serial" WHERE "serial" IS NOT NULL;--> statement-breakpoint
-- Keeps what a sale, its products and its proof were before each correction or removal. Proof files are
-- remembered by name and size, not by content.
CREATE FUNCTION "public"."log_sale_change"() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  before_row jsonb;
  after_row jsonb;
  sale text;
BEGIN
  IF TG_TABLE_NAME = 'sale_documents' THEN
    before_row := jsonb_build_object('id', OLD.id, 'sale_id', OLD.sale_id, 'kind', OLD.kind, 'file_name', OLD.file_name, 'size_bytes', OLD.size_bytes, 'uploaded_by_email', OLD.uploaded_by_email, 'created_at', OLD.created_at);
    IF TG_OP = 'UPDATE' THEN
      after_row := jsonb_build_object('id', NEW.id, 'sale_id', NEW.sale_id, 'kind', NEW.kind, 'file_name', NEW.file_name, 'size_bytes', NEW.size_bytes, 'uploaded_by_email', NEW.uploaded_by_email, 'created_at', NEW.created_at);
    END IF;
  ELSE
    before_row := to_jsonb(OLD) - 'updated_at';
    IF TG_OP = 'UPDATE' THEN
      after_row := to_jsonb(NEW) - 'updated_at';
    END IF;
  END IF;
  sale := CASE WHEN TG_TABLE_NAME = 'sales' THEN before_row ->> 'id' ELSE before_row ->> 'sale_id' END;
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(b.key, b.value), jsonb_object_agg(b.key, after_row -> b.key) INTO before_row, after_row
      FROM jsonb_each(before_row) b WHERE b.value IS DISTINCT FROM after_row -> b.key;
    IF before_row IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;
  INSERT INTO public.sale_changes (sale_id, part, action, was, became, changed_by_email)
    VALUES (sale, TG_TABLE_NAME, lower(TG_OP), before_row, after_row, nullif(current_setting('natlovers.admin', true), ''));
  RETURN NULL;
END
$$;--> statement-breakpoint
CREATE TRIGGER "sales_history" AFTER UPDATE OR DELETE ON "sales" FOR EACH ROW EXECUTE FUNCTION "public"."log_sale_change"();--> statement-breakpoint
CREATE TRIGGER "sale_items_history" AFTER UPDATE OR DELETE ON "sale_items" FOR EACH ROW EXECUTE FUNCTION "public"."log_sale_change"();--> statement-breakpoint
CREATE TRIGGER "sale_documents_history" AFTER UPDATE OR DELETE ON "sale_documents" FOR EACH ROW EXECUTE FUNCTION "public"."log_sale_change"();--> statement-breakpoint
CREATE FUNCTION "public"."keep_sale_changes"() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'The history of sales cannot be changed or deleted.';
END
$$;--> statement-breakpoint
CREATE TRIGGER "sale_changes_kept" BEFORE UPDATE OR DELETE OR TRUNCATE ON "sale_changes" FOR EACH STATEMENT EXECUTE FUNCTION "public"."keep_sale_changes"();--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."set_sale_number"(), "public"."log_sale_change"(), "public"."keep_sale_changes"() FROM PUBLIC, anon, authenticated;
