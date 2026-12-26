import type {ShopMaterial, ShopProductType, ShopShape, ShopSize} from "@/app/catalogue/shop-data";
import {buildSku, suggestDesignAbbreviation} from "@/lib/product-sku";
import {isHotelChannel, jakartaDate, saleSku, type ManualSaleChannel, type SaleDocumentKind, type SaleProductOption, type SaleView} from "@/lib/sale-shared";

// A line's product is a catalogue slug, or CUSTOM for a piece typed in by hand.
export const CUSTOM = "__custom__";

export type SaleLine = {
  key: string;
  product: string;
  quantity: string;
  // Digits only.
  price: string;
  productType: ShopProductType;
  name: string;
  // Null = follow the name.
  design: string | null;
  variant: string;
  material: ShopMaterial | null;
  shape: ShopShape | null;
  size: ShopSize | null;
};

export type PendingFile = {key: string; file: File; kind: SaleDocumentKind};

export type SaleFormState = {
  idempotencyKey: string;
  channel: ManualSaleChannel;
  soldOn: string;
  locationId: string;
  buyerName: string;
  buyerPhone: string;
  address: string;
  referenceNumber: string;
  note: string;
  lines: SaleLine[];
  files: PendingFile[];
};

export function emptyLine(): SaleLine {
  return {key: crypto.randomUUID(), product: "", quantity: "1", price: "", productType: "Bags", name: "", design: null, variant: "1", material: null, shape: null, size: null};
}

export function emptySaleForm(): SaleFormState {
  return {
    idempotencyKey: crypto.randomUUID(),
    channel: "direct",
    soldOn: jakartaDate(),
    locationId: "",
    buyerName: "",
    buyerPhone: "",
    address: "",
    referenceNumber: "",
    note: "",
    lines: [emptyLine()],
    files: []
  };
}

export function formFromSale(sale: SaleView): SaleFormState {
  return {
    ...emptySaleForm(),
    channel: sale.channel as ManualSaleChannel,
    soldOn: sale.soldOn,
    locationId: sale.locationId ?? "",
    buyerName: sale.buyerName ?? "",
    buyerPhone: sale.buyerPhone ?? "",
    address: isHotelChannel(sale.channel) ? "" : (sale.address ?? ""),
    referenceNumber: sale.referenceNumber ?? "",
    note: sale.note ?? "",
    lines: []
  };
}

export const designOf = (line: SaleLine): string => line.design ?? suggestDesignAbbreviation(line.name);

function customParts(line: SaleLine) {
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
  if (line.product === CUSTOM) return saleSku(buildSku({...customParts(line), registration: ""}), serial);
  return saleSku(products.find((product) => product.slug === line.product)?.productCode, serial);
}

export const lineTotal = (line: SaleLine): number => Number(line.price || 0) * Number(line.quantity || 0);

export function detailsPayload(form: SaleFormState) {
  const hotel = isHotelChannel(form.channel);
  return {
    channel: form.channel,
    soldOn: form.soldOn,
    locationId: hotel ? form.locationId : null,
    buyerName: form.buyerName,
    buyerPhone: form.buyerPhone,
    address: hotel ? null : form.address,
    referenceNumber: form.referenceNumber,
    note: form.note
  };
}

export function createPayload(form: SaleFormState) {
  return {
    ...detailsPayload(form),
    idempotencyKey: form.idempotencyKey,
    items: form.lines.map((line) => {
      const shared = {quantity: line.quantity ? Number(line.quantity) : null, priceIdr: line.price ? Number(line.price) : null};
      return line.product === CUSTOM ? {...shared, custom: {...customParts(line), name: line.name}} : {...shared, productSlug: line.product};
    })
  };
}

// What still needs filling in, in the order it appears on the form. The server checks it all again.
export function saleFormProblem(form: SaleFormState, savedHotelName: string | null): string | null {
  if (!form.soldOn) return "Pick the date of the sale.";
  if (isHotelChannel(form.channel) && !form.locationId && !savedHotelName) return "Choose the hotel it was sent to.";
  if (!isHotelChannel(form.channel) && !form.buyerName.trim()) return "Enter who it was sold to.";
  for (const [index, line] of form.lines.entries()) {
    const label = form.lines.length > 1 ? `Product ${index + 1}: ` : "";
    if (!line.product) return `${label}Choose a product.`;
    if (line.product === CUSTOM && !line.name.trim()) return `${label}Enter the product's name.`;
    if (!Number(line.quantity)) return `${label}Enter a quantity.`;
    if (!line.price) return `${label}Enter the price.`;
  }
  return null;
}

const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;
const LONGEST_SIDE = 2400;

// Phone photos are often larger than one upload may be. They are made smaller here, still sharp
// enough to read a nota. PDFs and small pictures are sent as they are.
export async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= SHRINK_ABOVE_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", {type: "image/jpeg"}) : file;
  } catch {
    return file;
  }
}
