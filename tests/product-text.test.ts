// Clearing a text field on an existing product must save as empty, not keep the old text.
// Runs updateProduct against a stand-in database client, so nothing real is touched.
import assert from "node:assert/strict";
import {test} from "node:test";
import {getTableColumns} from "drizzle-orm";
import {sanitizeDescriptionHtml} from "../lib/sanitize-html";
import {DEFAULT_PRODUCT_DESCRIPTION, SIGNATURE_BAG_DESCRIPTION} from "../lib/default-description";

const now = "2026-01-01 00:00:00";
const stored: Record<string, unknown> = {
  id: "1", slug: "bag", name: "Bag", priceIdr: 1000, description: "Full", shortDescription: "Old short", vendor: "Old vendor",
  metaTitle: "Old title", metaDescription: "Old meta", subcategory: "Old sub", productType: "Apparels", materials: [], tags: [],
  collections: ["Spring"], images: ["/a.png"], imageZoomEnabled: true, isActive: true, status: "active", allowBackorders: "no",
  publishedAt: now, createdAt: now, updatedAt: now, hasBaseColour: false, hasHandleColour: false, hasPersonalisation: false
};

async function runUpdate(fields: Record<string, string>) {
  const {products} = await import("../lib/db/schema");
  const row = Object.keys(getTableColumns(products)).map((key) => stored[key] ?? null);
  let update: {sql: string; params: unknown[]} | null = null;
  const client = {
    options: {parsers: {}, serializers: {}},
    unsafe(sql: string, params: unknown[]) {
      if (/^update/i.test(sql)) update = {sql, params};
      return Object.assign(Promise.resolve([row]), {values: async () => [row]});
    }
  };
  const {drizzle} = await import("drizzle-orm/postgres-js");
  const {db} = await import("../lib/db");
  const fake = drizzle(client as never);
  Object.assign(db, {select: fake.select.bind(fake), update: fake.update.bind(fake)});
  const {updateProduct} = await import("../lib/admin-products");
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  await updateProduct("bag", form);
  const {sql, params} = update! as {sql: string; params: unknown[]};
  return (column: string) => {
    const match = sql.match(new RegExp(`"${column}" = \\$(\\d+)`));
    return match ? params[Number(match[1]) - 1] : undefined;
  };
}

test("an emptied text field is saved as empty", async () => {
  const saved = await runUpdate({shortDescription: "", vendor: "", metaTitle: "", metaDescription: "", subcategory: "", collections: ""});
  for (const column of ["short_description", "vendor", "meta_title", "meta_description", "subcategory"]) {
    assert.equal(saved(column), null, column);
  }
  assert.ok(["{}", "[]"].includes(typeof saved("collections") === "string" ? String(saved("collections")) : JSON.stringify(saved("collections"))));
});

test("a field that was not sent is left alone, and new text is saved", async () => {
  const saved = await runUpdate({shortDescription: "New short"});
  assert.equal(saved("short_description"), "New short");
  assert.equal(saved("vendor"), undefined);
  assert.equal(saved("collections"), undefined);
});

test("the default descriptions pass through the sanitiser unchanged", () => {
  assert.equal(sanitizeDescriptionHtml(SIGNATURE_BAG_DESCRIPTION), SIGNATURE_BAG_DESCRIPTION.replace("<br>", "<br />"));
  assert.equal(sanitizeDescriptionHtml(DEFAULT_PRODUCT_DESCRIPTION), DEFAULT_PRODUCT_DESCRIPTION);
});
