import assert from "node:assert/strict";
import test from "node:test";
import {emptyForm, followAttributes, skuForForm, type ProductFormState} from "../components/admin/types";
import {shopShapes} from "../app/catalogue/shop-data";
import type {AdminBodyShape} from "../components/admin/body-shape-types";

const round = (id: string, diameterCm: number, thicknessCm: number) =>
  ({id, name: id, shapeType: "round", isArchived: false, inStock: true, widthCm: null, widthBottomCm: null, heightCm: null, depthCm: null, diameterCm, thicknessCm}) as unknown as AdminBodyShape;
const bodies = [round("small", 24, 10), round("large", 60, 30)];
const bag: ProductFormState = {...emptyForm(), name: "Nona di Kebun", productType: "Bags", bodyShapeId: "small", materials: ["Mendong"], shape: "Round", skuDesign: "NDKB"};
const sku = (form: ProductFormState) => skuForForm(form, bodies);
const change = (form: ProductFormState, patch: Partial<ProductFormState>) => followAttributes(form, {...form, ...patch}, bodies);

test("each attribute moves its own SKU number straight away", () => {
  assert.equal(sku(bag), "NAT-BG-NDKB-1461-XXXX");
  assert.equal(sku(change(bag, {materials: ["Agel"]})), "NAT-BG-NDKB-1161-XXXX");
  assert.equal(sku(change(bag, {shape: "Rectangle"})), "NAT-BG-NDKB-1471-XXXX");
  assert.equal(sku(change(bag, {bodyShapeId: "large"})), "NAT-BG-NDKB-1463-XXXX");
});

test("a size picked by hand sets its number and stays when the body changes", () => {
  const picked = change(bag, {sizeOverride: "Medium"});
  assert.equal(sku(picked), "NAT-BG-NDKB-1462-XXXX");
  assert.equal(sku(change(picked, {bodyShapeId: "large"})), "NAT-BG-NDKB-1462-XXXX");
});

test("a kept older code is rebuilt once an attribute changes, and only then", () => {
  const legacy: ProductFormState = {...bag, skuDesign: "", skuLegacyCode: "OLD-001"};
  assert.equal(sku(change(legacy, {handles: []})), "OLD-001");
  assert.equal(sku(change(legacy, {materials: ["Agel"]})), "NAT-BG-NDK-1161-XXXX");
});

test("materials are numbered alphabetically by their studio names", () => {
  const order = ["Agel", "Water Hyacinth", "Gajih", "Mendong", "Patchwork", "Woven Fabric"] as const;
  assert.deepEqual(order.map((material) => sku(change(bag, {materials: [material]}))?.split("-")[3][1]), ["1", "2", "3", "4", "5", "6"]);
});

test("shapes are numbered alphabetically (Round is Rebana), buckets together and Others last", () => {
  const order = ["Floppy", "House Shaped", "Oval Bucket", "Round Bucket", "Postman", "Round", "Rectangle", "Other"] as const;
  assert.deepEqual([...shopShapes], [...order]);
  assert.deepEqual(order.map((shape) => sku(change(bag, {shape}))?.split("-")[3][2]), ["1", "2", "3", "4", "5", "6", "7", "8"]);
});
