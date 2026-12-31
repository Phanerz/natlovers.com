import {and, eq, inArray, isNull} from "drizzle-orm";
import {db, products, stockistProducts} from "@/lib/db";
import {suggestedVendorPrice} from "./shared";

// Every piece in the website catalogue is also a product here, joined by its slug, so it can be sent
// to a stockist and tracked. It only goes this way: a product added in the stockist portal lives in a
// table the website never reads, so it can't show up in the public catalogue.
export async function addCatalogueProducts(slugs?: string[]): Promise<number> {
  const missing = await db
    .select({slug: products.slug, name: products.name, code: products.productCode, priceIdr: products.priceIdr})
    .from(products)
    .leftJoin(stockistProducts, eq(stockistProducts.productSlug, products.slug))
    .where(and(isNull(stockistProducts.id), slugs ? inArray(products.slug, slugs) : undefined));
  if (!missing.length) return 0;
  const added = await db
    .insert(stockistProducts)
    .values(
      missing.map((row) => ({
        // The website's code ends in XXXX until a sale gives it a number.
        code: (row.code ?? row.slug).replace(/-X+$/i, "").slice(0, 60), name: row.name.slice(0, 200), productSlug: row.slug,
        retailPriceIdr: row.priceIdr, vendorPriceIdr: suggestedVendorPrice(row.priceIdr), status: "validated"
      }))
    )
    .onConflictDoNothing({target: stockistProducts.code})
    .returning({id: stockistProducts.id});
  return added.length;
}
