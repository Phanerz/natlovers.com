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

test("colour, handle and note choices are listed next to the custom options, at no extra cost", async () => {
  const {basicChoiceLines} = await import("../lib/product-options");
  const {orderItemLines} = await import("../components/order-item-details");
  const config = {
    kind: "productSelection",
    baseColour: "Natural",
    handleColour: "Brown",
    personalisationNote: " For Ana ",
    custom: {answers: {}, lines: [{label: "Felted friend", value: "Corgi", extraIdr: 150000}]}
  };
  assert.deepEqual(basicChoiceLines(config).map((line) => `${line.label}: ${line.value}`), ["Base colour: Natural", "Handle colour: Brown", "Note: For Ana"]);
  assert.ok(basicChoiceLines(config).every((line) => line.extraIdr === 0));
  assert.deepEqual(orderItemLines(config).map((line) => line.label), ["Base colour", "Handle colour", "Note", "Felted friend"]);
  assert.deepEqual(basicChoiceLines(null), []);
});
