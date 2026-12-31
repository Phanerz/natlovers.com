// The parts of the sales record that both the server and the admin screens use. No database here.

export type SaleChannel = "website" | "direct" | "beli_putus" | "consignment";
export type ManualSaleChannel = Exclude<SaleChannel, "website">;

export const manualSaleChannels: ManualSaleChannel[] = ["direct", "beli_putus", "consignment"];

export const saleChannelLabels: Record<SaleChannel, string> = {
  website: "Website",
  direct: "Direct sale",
  beli_putus: "Outright purchase",
  consignment: "Consignment"
};

export const isHotelChannel = (channel: string): boolean => channel === "beli_putus" || channel === "consignment";

export type SaleDocumentKind = "nota" | "kwitansi" | "email" | "other";
export const saleDocumentKinds: SaleDocumentKind[] = ["nota", "kwitansi", "email", "other"];
export const saleDocumentKindLabels: Record<SaleDocumentKind, string> = {nota: "Nota", kwitansi: "Kwitansi", email: "Email", other: "Other proof"};

// The hosting refuses a request over 4.5 MB, so this is the most one file can be.
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const MAX_DOCUMENTS_PER_SALE = 10;

// 1 -> "0001". Past 9999 it simply grows a digit.
export function formatSerial(serial: number): string {
  return String(serial).padStart(4, "0");
}

const STRUCTURED_SKU = /^(NAT-[A-Z]{2}-[A-Z0-9]{1,4}-\d{4})-[A-Z0-9]{4}$/;

// The product's code with its last section ("XXXX") replaced by the sale's number. An older
// free-text code has no such section, so the number is added to the end of it.
export function saleSku(productCode: string | null | undefined, serial: number): string | null {
  const code = productCode?.trim();
  if (!code) return null;
  const structured = STRUCTURED_SKU.exec(code);
  return `${structured ? structured[1] : code}-${formatSerial(serial)}`;
}

// Today in Jakarta, as YYYY-MM-DD.
export function jakartaDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit"}).format(now);
}

// What the file really is, read from its first bytes rather than from its name. Null = not accepted.
export function documentType(bytes: Uint8Array): string | null {
  const starts = (signature: number[], at = 0) => signature.every((byte, index) => bytes[at + index] === byte);
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

export type SaleItemView = {
  id: string;
  productSlug: string | null;
  productName: string;
  productType: string | null;
  sku: string | null;
  quantity: number;
  priceIdr: number;
  priceUsdCents: number | null;
};

export type SaleDocumentView = {id: string; kind: SaleDocumentKind; fileName: string; contentType: string; sizeBytes: number; createdAt: string};

export type SaleView = {
  id: string;
  serial: number;
  channel: SaleChannel;
  status: "confirmed" | "void";
  orderRef: string | null;
  soldOn: string;
  // Set when the sale was recorded in the stockist portal (/stockist).
  stockistId: string | null;
  locationId: string | null;
  locationName: string | null;
  buyerName: string | null;
  buyerPhone: string | null;
  buyerEmail: string | null;
  address: string | null;
  referenceNumber: string | null;
  note: string | null;
  currency: string;
  totalIdr: number;
  totalUsdCents: number | null;
  // Rupiah for one dollar on the day of the sale.
  rate: number | null;
  recordedByEmail: string;
  voidedAt: string | null;
  voidedByEmail: string | null;
  createdAt: string;
  items: SaleItemView[];
  documents: SaleDocumentView[];
};

export type SaleProductOption = {slug: string; name: string; productType: string; productCode: string | null; priceIdr: number; stock: number | null; isActive: boolean};
export type SaleHotelOption = {id: string; name: string; address: string; isActive: boolean};
export type SalesPageData = {sales: SaleView[]; products: SaleProductOption[]; hotels: SaleHotelOption[]; nextSerial: number};
