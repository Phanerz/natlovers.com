import assert from "node:assert/strict";
import test from "node:test";
import {bodyShapeLabel, resolveBagSize, sizeFromBodyName} from "../lib/size-standard";

const none = {widthCm: null, widthBottomCm: null, heightCm: null, depthCm: null, diameterCm: null, thicknessCm: null};
const box = (name: string, widthCm: number, heightCm: number, depthCm = 12) => ({...none, name, shapeType: "box", widthCm, heightCm, depthCm});
const round = (name: string, diameterCm: number, thicknessCm: number, heightCm: number | null = null) => ({...none, name, shapeType: "round", diameterCm, thicknessCm, heightCm});
const size = (body: Parameters<typeof resolveBagSize>[0]["body"]) => resolveBagSize({body, manualSize: null}).size;

test("a size needs both its width and its height limit, on both sides of each edge", () => {
  assert.equal(size(box("a", 24.9, 24.9)), "Small");
  assert.equal(size(box("a", 25, 24.9)), "Medium");
  assert.equal(size(box("a", 24.9, 25)), "Medium");
  assert.equal(size(box("a", 35, 28)), "Large");
  assert.equal(size(box("a", 34.9, 28)), "Medium");
  assert.equal(size(box("a", 35, 27.9)), "Medium");
  assert.equal(size(box("a", 40, 20)), "Medium");
  assert.equal(size(box("a", 20, 30)), "Medium");
});

test("a standalone S, M or L in the body's name is the size", () => {
  assert.equal(size(box("Oval gajih M", 38, 26)), "Medium");
  assert.equal(size(box("Oval gajih S", 35, 25)), "Small");
  assert.equal(size(box("Cowak L", 35, 26)), "Large");
  for (const name of ["Palit kotak (K)", "Oval Mdg INBB", "Bumbung (BBG)", "Oval sakura B", "Palit lodong/bucket"]) assert.equal(sizeFromBodyName(name), null, name);
  assert.equal(bodyShapeLabel("Oval gajih M"), "Oval gajih Medium");
  assert.equal(bodyShapeLabel("Oval sakura B"), "Oval sakura B");
});

test("the real catalogue", () => {
  assert.equal(size(round("Rebana S", 24, 10)), "Small");
  assert.equal(size(round("Bumbung (BBG)", 24, 13, 26)), "Medium");
  assert.equal(size(box("Kotak panjang/soping", 29, 16)), "Medium");
  assert.equal(size(box("Palit kotak (K)", 24, 22)), "Small");
  assert.equal(size({...box("Oval Mdg INBB", 40, 30), widthBottomCm: 27}), "Large");
  assert.equal(size(box("Palit kotak", 30, 25)), "Medium");
  assert.equal(size(box("Rumah Enceng", 20, 25)), "Medium");
  assert.equal(size({...box("Oval Mdg INB", 35, 27), widthBottomCm: 25}), "Medium");
  assert.equal(size({...none, name: "Palit lodong/bucket", shapeType: "round"}), null);
});
