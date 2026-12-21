import assert from "node:assert/strict";
import test from "node:test";
import {allowedAnimals, EMPTY_PRODUCT_OPTIONS, hasCustomisation} from "../lib/product-options";

test("a bag that only offers felted animals keeps its settings when saved", () => {
  const animalsOnly = {...EMPTY_PRODUCT_OPTIONS, enabled: true, animals: {mode: "all" as const, speciesIds: []}};
  assert.equal(hasCustomisation(animalsOnly), true);
  assert.equal(allowedAnimals(animalsOnly), "all");
});

test("switching custom options on is kept even before anything is added", () => {
  assert.equal(hasCustomisation({...EMPTY_PRODUCT_OPTIONS, enabled: true}), true);
});

test("an untouched product stores nothing", () => {
  assert.equal(hasCustomisation(EMPTY_PRODUCT_OPTIONS), false);
});
