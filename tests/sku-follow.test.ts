import assert from "node:assert/strict";
import test from "node:test";
import {emptyForm, followAttributes, pickBody, skuForForm, type ProductFormState} from "../components/admin/types";
import {DEFAULT_PRODUCT_DESCRIPTION, SIGNATURE_BAG_DESCRIPTION} from "../lib/default-description";
import {hasCustomisation} from "../lib/product-options";
import {shopShapes} from "../app/catalogue/shop-data";
import {buildSku, findDesignOwner, normalizeDesign, skuProblem, suggestDesignAbbreviation} from "../lib/product-sku";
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
  assert.equal(sku(change(legacy, {materials: ["Agel"]})), "NAT-BG-NDKE-1161-XXXX");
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

test("picking the Eceng body fills in its settings, which can still be changed", () => {
  for (const name of ["Rumah Eceng", "Rumah Enceng"]) {
    const all = [...bodies, {...bodies[0], id: "eceng", name, shapeType: "box", widthCm: 20, heightCm: 25, depthCm: 15} as AdminBodyShape];
    const pick = (form: ProductFormState, id: string) => followAttributes(form, pickBody(form, id, all), all);
    const picked = pick({...bag, handles: ["Sling Bag"]}, "eceng");
    assert.equal(skuForForm(picked, all), "NAT-BG-NDKB-1222-XXXX");
    assert.deepEqual(picked.handles, ["Handbag"]);
    const changed = {...picked, sizeOverride: "Large" as const};
    assert.equal(skuForForm(pick(changed, "eceng"), all), "NAT-BG-NDKB-1223-XXXX");
    assert.equal(pick(changed, "small").sizeOverride, "Large");
    assert.equal(pick(picked, "large").sizeOverride, null);
    assert.equal(pick({...bag, productType: "Dolls"}, "eceng").shape, "Round");
  }
});

test("Eceng and House Shaped bags start with the signature description, never over written text", () => {
  const all = [...bodies, {...bodies[0], id: "eceng", name: "Rumah Eceng"}];
  const go = (form: ProductFormState, patch: Partial<ProductFormState>) => followAttributes(form, {...form, ...patch}, all);
  const house = go(bag, {shape: "House Shaped"});
  assert.equal(house.description, SIGNATURE_BAG_DESCRIPTION);
  assert.equal(followAttributes(bag, pickBody(bag, "eceng", all), all).description, SIGNATURE_BAG_DESCRIPTION);
  assert.equal(go(bag, {bodyShapeId: "eceng"}).description, SIGNATURE_BAG_DESCRIPTION);
  assert.equal(go({...house, description: house.description.replace("<br>", "<br />")}, {shape: "Round"}).description, DEFAULT_PRODUCT_DESCRIPTION);
  assert.equal(go({...bag, description: "<p><br></p>"}, {shape: "House Shaped"}).description, SIGNATURE_BAG_DESCRIPTION);
  assert.equal(go({...bag, description: "<p>My own</p>"}, {shape: "House Shaped"}).description, "<p>My own</p>");
  assert.equal(go({...house, description: "<p>My own</p>"}, {shape: "Round"}).description, "<p>My own</p>");
  assert.equal(go({...house, description: ""}, {materials: ["Agel"]}).description, "");
  assert.equal(go(house, {productType: "Dolls"}).description, DEFAULT_PRODUCT_DESCRIPTION);
});

test("a Rumah Eceng bag carries the signature line in its short description", () => {
  const all = [...bodies, {...bodies[0], id: "eceng", name: "Rumah Eceng"}];
  const pick = (form: ProductFormState, id: string) => followAttributes(form, pickBody(form, id, all), all).shortDescription;
  const line = "Natlovers' Signature Bag";
  assert.equal(pick(bag, "eceng"), line);
  assert.equal(pick({...bag, shortDescription: "A little garden."}, "eceng"), `${line}. A little garden.`);
  assert.equal(pick({...bag, shortDescription: `${line}, in green`}, "eceng"), `${line}, in green`);
  const eceng = {...bag, bodyShapeId: "eceng"};
  assert.equal(pick({...eceng, shortDescription: `${line}. A little garden.`}, "small"), "A little garden.");
  assert.equal(pick({...eceng, shortDescription: line}, "small"), "");
  assert.equal(pick(bag, "large"), "");
});

test("a new product offers customers nothing until it is switched on", () => {
  const form = emptyForm();
  assert.deepEqual([form.hasBaseColour, form.hasHandleColour, form.hasPersonalisation, hasCustomisation(form.customisation)], [false, false, false, false]);
});

test("a design code is exactly four letters and belongs to one product", () => {
  assert.equal(normalizeDesign("nd1k-c9x"), "NDKC");
  const parts = {productType: "Bags", variant: "1", material: "Agel", size: "Small", shape: "Round", registration: ""} as const;
  for (const design of ["", "N", "NDK", "ND1"]) {
    assert.equal(buildSku({...parts, design}), null, design);
    assert.match(skuProblem({...parts, design}) ?? "", /exactly 4 letters/);
  }
  assert.equal(buildSku({...parts, design: "NDKC"}), "NAT-BG-NDKC-1161-XXXX");

  const products = [{slug: "a", name: "A", productCode: "NAT-BG-NDKB-1461-XXXX"}, {slug: "b", name: "B", productCode: null}];
  // The same letters count as taken whatever the other numbers or the category are.
  assert.equal(findDesignOwner("NDKB", products)?.slug, "a");
  assert.equal(findDesignOwner("NDKB", products, "a"), undefined);
  assert.equal(findDesignOwner("NDKC", products), undefined);
});

test("the suggested design code is always free", () => {
  assert.equal(suggestDesignAbbreviation("Nona di Kebun Cafe"), "NDKC");
  assert.equal(suggestDesignAbbreviation("Nona di Kebun"), "NDKE");
  assert.equal(suggestDesignAbbreviation("Daisy"), "DAIS");
  assert.equal(suggestDesignAbbreviation("Bébé 2 Kelinci"), "BKEL");
  assert.equal(suggestDesignAbbreviation("Mia"), "MIA");
  const taken: string[] = [];
  for (let round = 0; round < 30; round += 1) {
    const code = suggestDesignAbbreviation("Nona di Kebun Bunga", taken);
    assert.match(code, /^[A-Z]{4}$/);
    assert.ok(!taken.includes(code), code);
    taken.push(code);
  }
  assert.equal(taken[0], "NDKB");
});
