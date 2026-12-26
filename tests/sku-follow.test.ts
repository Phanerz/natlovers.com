import assert from "node:assert/strict";
import test from "node:test";
import {emptyForm, followAttributes, LEGACY_SIZE_REASON, skuForForm, type ProductFormState} from "../components/admin/types";
import type {AdminBodyShape} from "../components/admin/body-shape-types";

const round = (id: string, diameterCm: number, thicknessCm: number) =>
  ({id, name: id, shapeType: "round", isArchived: false, inStock: true, widthCm: null, widthBottomCm: null, heightCm: null, depthCm: null, diameterCm, thicknessCm}) as unknown as AdminBodyShape;
const bodies = [round("small", 24, 10), round("large", 60, 30)];
const bag: ProductFormState = {...emptyForm(), name: "Nona di Kebun", productType: "Bags", bodyShapeId: "small", materials: ["Mendong"], shape: "Round", skuDesign: "NDKB"};
const sku = (form: ProductFormState) => skuForForm(form, bodies);
const change = (form: ProductFormState, patch: Partial<ProductFormState>) => followAttributes(form, {...form, ...patch}, bodies);

test("each attribute moves its own SKU number straight away", () => {
  assert.equal(sku(bag), "NAT-BG-NDKB-1431-XXXX");
  assert.equal(sku(change(bag, {materials: ["Agel"]})), "NAT-BG-NDKB-1131-XXXX");
  assert.equal(sku(change(bag, {shape: "Rectangle"})), "NAT-BG-NDKB-1421-XXXX");
  assert.equal(sku(change(bag, {bodyShapeId: "large"})), "NAT-BG-NDKB-1433-XXXX");
});

test("a size set by hand does not hold the size number still when the body changes", () => {
  const manual: ProductFormState = {...bag, sizeOverride: "Medium", sizeOverrideReason: "Long handles"};
  assert.equal(sku(manual), "NAT-BG-NDKB-1432-XXXX");
  assert.equal(sku(change(manual, {bodyShapeId: "large"})), "NAT-BG-NDKB-1433-XXXX");
  assert.equal(change(manual, {materials: ["Agel"]}).sizeOverride, "Medium");
});

test("new dimensions replace a carried-over size, but keep one the admin gave a reason for", () => {
  const carried: ProductFormState = {...bag, sizeOverride: "Medium", sizeOverrideReason: LEGACY_SIZE_REASON};
  assert.equal(change(carried, {dimensions: "Ø60 x 30 cm"}).sizeOverride, null);
  assert.equal(change({...carried, sizeOverrideReason: "Long handles"}, {dimensions: "Ø60 x 30 cm"}).sizeOverride, "Medium");
});

test("a kept older code is rebuilt once an attribute changes, and only then", () => {
  const legacy: ProductFormState = {...bag, skuDesign: "", skuLegacyCode: "OLD-001"};
  assert.equal(sku(change(legacy, {handles: []})), "OLD-001");
  assert.equal(sku(change(legacy, {materials: ["Agel"]})), "NAT-BG-NDK-1131-XXXX");
});

test("materials are numbered alphabetically by their studio names", () => {
  const order = ["Agel", "Water Hyacinth", "Gajih", "Mendong", "Patchwork", "Woven Fabric"] as const;
  assert.deepEqual(order.map((material) => sku(change(bag, {materials: [material]}))?.split("-")[3][1]), ["1", "2", "3", "4", "5", "6"]);
});
