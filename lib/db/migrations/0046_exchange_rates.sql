CREATE TABLE "exchange_rates" (
	"day" date PRIMARY KEY NOT NULL,
	"idr_per_usd" double precision NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exchange_rates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- The dollar rate that counted on a day: that day's own, or the last one before it. A day older
-- than the oldest rate uses the oldest.
CREATE FUNCTION "public"."idr_per_usd"("on_day" date) RETURNS double precision LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(
    (SELECT r.idr_per_usd FROM public.exchange_rates r WHERE r.day <= on_day ORDER BY r.day DESC LIMIT 1),
    (SELECT r.idr_per_usd FROM public.exchange_rates r ORDER BY r.day LIMIT 1)
  )
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."idr_per_usd"(date) FROM PUBLIC, anon, authenticated;
