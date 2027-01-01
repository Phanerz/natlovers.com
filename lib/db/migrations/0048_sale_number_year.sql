-- The number of a sale starts with its full year: 2027-0038. "2701-0038" could be read as 27 January. No sale
-- had been given a number yet when this was changed.
CREATE OR REPLACE FUNCTION "public"."set_sale_number"() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.number IS NOT NULL THEN
    NEW.number := OLD.number;
  ELSIF NEW.serial IS NOT NULL AND NEW.number IS NULL THEN
    NEW.number := to_char(NEW.sold_on, 'YYYY') || '-' || lpad(NEW.serial::text, greatest(4, length(NEW.serial::text)), '0');
  END IF;
  RETURN NEW;
END
$$;
