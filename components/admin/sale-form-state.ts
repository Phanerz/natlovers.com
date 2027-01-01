import type {ShopMaterial, ShopProductType, ShopShape, ShopSize} from "@/app/catalogue/shop-data";
import {buildSku, suggestDesignAbbreviation} from "@/lib/product-sku";
import {discountedPrice, jakartaDate, saleSku, type Discount, type SaleProductOption, type SaleView} from "@/lib/sale-shared";
import type {PendingFile} from "./proof-files";

// A line's product is a catalogue slug, or CUSTOM for a piece typed in by hand.
export const CUSTOM = "__custom__";

export type SaleLine = {
  key: string;
  product: string;
  quantity: string;
  // Digits only, for one piece, before any discount.
  price: string;
  discount: string;
  discountKind: Discount["kind"];
  productType: ShopProductType;
  name: string;
  // For a piece that is not in the catalogue: whether it gets an SKU, and the choices that make it up.
  withSku: boolean;
  // Null = follow the name.
  design: string | null;
  variant: string;
  material: ShopMaterial | null;
  shape: ShopShape | null;
  size: ShopSize | null;
};

export type SaleFormState = {
  idempotencyKey: string;
  soldOn: string;
  buyerName: string;
  buyerPhone: string;
  address: string;
  // Null = the suggested number of that day, which the server gives out when the sale is saved.
  nota: string | null;
  note: string;
  lines: SaleLine[];
  files: PendingFile[];
};

export function emptyLine(): SaleLine {
  return {key: crypto.randomUUID(), product: "", quantity: "1", price: "", discount: "", discountKind: "percent", productType: "Bags", name: "", withSku: false, design: null, variant: "1", material: null, shape: null, size: null};
}

export function emptySaleForm(soldOn = jakartaDate()): SaleFormState {
  return {idempotencyKey: crypto.randomUUID(), soldOn, buyerName: "", buyerPhone: "", address: "", nota: null, note: "", lines: [emptyLine()], files: []};
}

export function formFromSale(sale: SaleView): SaleFormState {
  return {
    ...emptySaleForm(sale.soldOn),
    buyerName: sale.buyerName ?? "",
    buyerPhone: sale.buyerPhone ?? "",
    address: sale.address ?? "",
    nota: sale.referenceNumber ?? "",
    note: sale.note ?? "",
    lines: []
  };
}

export const designOf = (line: SaleLine): string => line.design ?? suggestDesignAbbreviation(line.name);

function customParts(line: SaleLine) {
  if (!line.withSku) return {productType: line.productType, design: "", variant: "1", material: null, shape: null, size: null};
  const bag = line.productType === "Bags";
  return {
    productType: line.productType,
    design: designOf(line),
    variant: line.variant,
    material: bag ? line.material : null,
    shape: bag ? line.shape : null,
    size: bag || line.productType === "Dolls" ? line.size : null
  };
}

// The SKU this line will carry, or null while it can't be built (or the product has no code).
export function lineSku(line: SaleLine, products: SaleProductOption[], serial: number): string | null {
  if (line.product === CUSTOM) return line.withSku ? saleSku(buildSku({...customParts(line), registration: ""}), serial) : null;
  return saleSku(products.find((product) => product.slug === line.product)?.productCode, serial);
}

export function lineDiscount(line: SaleLine): Discount | null {
  const value = Number(line.discount);
  return line.discount && value > 0 ? {kind: line.discountKind, value} : null;
}
// What one piece, and the whole line, comes to. The server works it out with the same function.
export const finalPrice = (line: SaleLine): number => discountedPrice(Number(line.price || 0), lineDiscount(line));
export const lineTotal = (line: SaleLine): number => finalPrice(line) * Number(line.quantity || 0);

export function detailsPayload(form: SaleFormState) {
  return {channel: "direct", soldOn: form.soldOn, buyerName: form.buyerName, buyerPhone: form.buyerPhone, address: form.address, referenceNumber: form.nota, note: form.note};
}

export function createPayload(form: SaleFormState) {
  return {
    ...detailsPayload(form),
    idempotencyKey: form.idempotencyKey,
    autoNota: form.nota === null,
    items: form.lines.map((line) => {
      const shared = {quantity: line.quantity ? Number(line.quantity) : null, priceIdr: line.price ? Number(line.price) : null, discount: lineDiscount(line)};
      return line.product === CUSTOM ? {...shared, custom: {...customParts(line), name: line.name}} : {...shared, productSlug: line.product};
    })
  };
}

// What still needs filling in, in the order it appears on the form. The server checks it all again.
export function saleFormProblem(form: SaleFormState): string | null {
  if (!form.soldOn) return "Pick the date of the sale.";
  if (!form.buyerName.trim()) return "Enter the customer's name.";
  for (const [index, line] of form.lines.entries()) {
    const label = form.lines.length > 1 ? `Product ${index + 1}: ` : "";
    if (!line.product) return `${label}Choose a product.`;
    if (line.product === CUSTOM && !line.name.trim()) return `${label}Enter the product's name.`;
    if (!Number(line.quantity)) return `${label}Enter a quantity.`;
    if (!line.price) return `${label}Enter the price.`;
    if (line.discountKind === "percent" && Number(line.discount) > 100) return `${label}A discount can't be over 100%.`;
    if (finalPrice(line) < 0) return `${label}The discount is larger than the price.`;
  }
  return null;
}
