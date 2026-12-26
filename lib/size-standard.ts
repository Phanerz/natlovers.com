// The NATLOVERS customer-facing bag size standard.
//
// 1. A body whose name carries a standalone S, M or L ("Oval gajih M") is that size.
// 2. Otherwise the width and height decide:
//    Large:  35 cm or wider, or 28 cm or taller.
//    Small:  narrower than 25 cm, or shorter than 25 cm.
//    Medium: everything else.
//    Large is checked first, so a long, low bag (40 x 20) is Large.
//
// The admin's Dimensions Override, when set, replaces the body altogether, letter
// included: it says this piece differs from its body.

export type StandardSize = "Small" | "Medium" | "Large";

export const SIZE_STANDARD = {
  smallBelowWidth: 25,
  smallBelowHeight: 25,
  largeFromWidth: 35,
  largeFromHeight: 28
} as const;

export type SizeDimensions =
  | {kind: "box"; widthCm: number; widthBottomCm: number | null; heightCm: number; depthCm: number}
  | {kind: "round"; diameterCm: number; thicknessCm: number; heightCm?: number};

export type SizeClassification = {
  size: StandardSize;
  // What decided it, in words, for the admin form.
  reason: string;
};

const letterSizes: Record<string, StandardSize> = {S: "Small", M: "Medium", L: "Large"};
const standaloneLetter = /(?<![\p{L}\p{N}])[SML](?![\p{L}\p{N}])/u;

// "Oval gajih M" -> Medium. Capitals only, and never part of a longer word or code.
export function sizeFromBodyName(name: string | null | undefined): StandardSize | null {
  const letter = name?.match(standaloneLetter)?.[0];
  return letter ? letterSizes[letter] : null;
}

// The name as the admin reads it in lists: "Oval gajih M" -> "Oval gajih Medium".
export function bodyShapeLabel(name: string): string {
  return name.replace(standaloneLetter, (letter) => letterSizes[letter]);
}

const isPositive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

// The raw columns of a body shape (see lib/body-shapes.ts), reduced to the
// measurements the standard needs. Null when anything required is missing or
// invalid  -  callers show "Size unavailable", they never default to Small.
export function dimensionsFromBody(body: {
  shapeType: string;
  widthCm: number | null;
  widthBottomCm: number | null;
  heightCm: number | null;
  depthCm: number | null;
  diameterCm: number | null;
  thicknessCm: number | null;
}): SizeDimensions | null {
  if (body.shapeType === "round") {
    // A round body is a disc: its face (diameter) and how thick it is.
    if (isPositive(body.diameterCm) && isPositive(body.thicknessCm)) {
      return {
        kind: "round",
        diameterCm: body.diameterCm,
        thicknessCm: body.thicknessCm,
        ...(isPositive(body.heightCm) ? {heightCm: body.heightCm} : {})
      };
    }
    return null;
  }
  if (isPositive(body.widthCm) && isPositive(body.heightCm) && isPositive(body.depthCm)) {
    return {
      kind: "box",
      widthCm: body.widthCm,
      widthBottomCm: isPositive(body.widthBottomCm) ? body.widthBottomCm : null,
      heightCm: body.heightCm,
      depthCm: body.depthCm
    };
  }
  return null;
}

// Free-text override such as "Approx. 30 x 20 x 15 cm" or "Ø24 x 10 cm". Three
// numbers read as width x height x depth; a leading diameter sign (Ø) with two
// numbers reads as diameter x thickness. Anything else is not understood.
export function dimensionsFromText(text: string): SizeDimensions | null {
  const cleaned = text.replace(/,/g, ".");
  const numbers = (cleaned.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  const isRound = /[øØ⌀]|\bdia(?:m|meter)?\b/i.test(cleaned);
  if (isRound && numbers.length === 2 && numbers.every(isPositive)) {
    return {kind: "round", diameterCm: numbers[0], thicknessCm: numbers[1]};
  }
  if (!isRound && numbers.length === 3 && numbers.every(isPositive)) {
    return {kind: "box", widthCm: numbers[0], widthBottomCm: null, heightCm: numbers[1], depthCm: numbers[2]};
  }
  return null;
}

export function classifySize(dimensions: SizeDimensions): SizeClassification {
  // A round bag is as wide as its diameter, and as tall unless it has its own height.
  const width = dimensions.kind === "round" ? dimensions.diameterCm : dimensions.widthCm;
  const height = dimensions.kind === "round" ? (dimensions.heightCm ?? dimensions.diameterCm) : dimensions.heightCm;
  const {smallBelowWidth, smallBelowHeight, largeFromWidth, largeFromHeight} = SIZE_STANDARD;
  if (width >= largeFromWidth) return {size: "Large", reason: `${largeFromWidth} cm or wider`};
  if (height >= largeFromHeight) return {size: "Large", reason: `${largeFromHeight} cm or taller`};
  if (width < smallBelowWidth) return {size: "Small", reason: `narrower than ${smallBelowWidth} cm`};
  if (height < smallBelowHeight) return {size: "Small", reason: `shorter than ${smallBelowHeight} cm`};
  return {size: "Medium", reason: "between Small and Large"};
}

export type ResolvedBagSize = {
  // The size that applies: the manual override when one is set, otherwise the
  // calculated one. Null when neither exists ("Size unavailable").
  size: StandardSize | null;
  source: "calculated" | "manual" | "unavailable";
  // Always kept, even when overridden, so the original calculation stays visible.
  calculated: SizeClassification | null;
  // Where the numbers came from.
  basis: "override" | "body" | "none";
  dimensions: SizeDimensions | null;
};

export function resolveBagSize(input: {
  body: (Parameters<typeof dimensionsFromBody>[0] & {name?: string | null}) | null;
  dimensionsOverride: string;
  manualSize: StandardSize | null;
}): ResolvedBagSize {
  const overrideText = input.dimensionsOverride.trim();
  // An active Dimensions Override replaces the body's own dimensions entirely.
  const basis: ResolvedBagSize["basis"] = overrideText ? "override" : input.body ? "body" : "none";
  const dimensions =
    basis === "override" ? dimensionsFromText(overrideText) : basis === "body" && input.body ? dimensionsFromBody(input.body) : null;
  const named = basis === "body" ? sizeFromBodyName(input.body?.name) : null;
  const calculated: SizeClassification | null = named
    ? {size: named, reason: "set by the letter in the body's name"}
    : dimensions
      ? classifySize(dimensions)
      : null;

  if (input.manualSize) return {size: input.manualSize, source: "manual", calculated, basis, dimensions};
  if (calculated) return {size: calculated.size, source: "calculated", calculated, basis, dimensions};
  return {size: null, source: "unavailable", calculated: null, basis, dimensions};
}

export function describeDimensions(dimensions: SizeDimensions): string {
  if (dimensions.kind === "round") return `Ø${dimensions.diameterCm} × ${dimensions.thicknessCm} cm`;
  const width = dimensions.widthBottomCm != null ? `${dimensions.widthCm}/${dimensions.widthBottomCm}` : `${dimensions.widthCm}`;
  return `${width} × ${dimensions.heightCm} × ${dimensions.depthCm} cm`;
}
