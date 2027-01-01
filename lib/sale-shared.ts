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

export type SaleDocumentKind = "nota" | "transfer" | "chat" | "resi" | "kwitansi" | "report" | "email" | "other";
export const saleDocumentKinds: SaleDocumentKind[] = ["nota", "transfer", "chat", "resi", "kwitansi", "report", "email", "other"];
export const saleDocumentKindLabels: Record<SaleDocumentKind, string> = {
  nota: "Nota", transfer: "Transfer receipt", chat: "WhatsApp chat", resi: "Resi (courier receipt)", kwitansi: "Kwitansi", report: "Sales report", email: "Email", other: "Other"
};
export const PROOF_TYPES = "image/jpeg,image/png,image/webp,application/pdf,.xlsx,.xls,.csv";

// A first guess from the file's name, which can be changed before saving.
export function guessDocumentKind(fileName: string): SaleDocumentKind {
  const name = fileName.toLowerCase();
  if (/transfer|bukti|m-?banking|payment/.test(name)) return "transfer";
  if (/whatsapp|chat/.test(name)) return "chat";
  if (/resi|jne|j&t|sicepat|shipping/.test(name)) return "resi";
  if (/kwitansi/.test(name)) return "kwitansi";
  if (/\.(xlsx?|csv)$|report|laporan/.test(name)) return "report";
  return "nota";
}

// The hosting refuses a request over 4.5 MB, so this is the most one file can be.
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const MAX_DOCUMENTS_PER_SALE = 10;

// 1 -> "0001". Past 9999 it simply grows a digit.
export function formatSerial(serial: number): string {
  return String(serial).padStart(4, "0");
}

// The one number of a sale, which its nota carries too: the year of the sale, then the serial. The serial
// never starts again, so its digits alone already say which sale it is, and they are also the last digits
// of the SKU on the bag. The database writes the same one when the sale is saved (migration 0048); this is
// for showing it beforehand.
export const saleNumber = (soldOn: string, serial: number): string => `${soldOn.slice(0, 4)}-${formatSerial(serial)}`;
// Written like a sale number, so it may only be used by the sale it belongs to.
export const looksLikeSaleNumber = (text: string): boolean => /^20\d\d-\d{4,}$/.test(text);

// The price of one piece after its discount, in whole rupiah. The form shows what this gives, and the
// server saves what this gives, so they can't differ.
export type Discount = {kind: "percent" | "rupiah"; value: number};
export function discountedPrice(listIdr: number, discount: Discount | null): number {
  if (!discount || !(discount.value > 0)) return listIdr;
  return listIdr - (discount.kind === "percent" ? Math.round((listIdr * Math.round(discount.value * 100)) / 10_000) : discount.value);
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

// The same, and also Excel and CSV tables, which are told apart by their name as well.
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export function fileType(name: string, bytes: Uint8Array): string | null {
  const known = documentType(bytes);
  if (known) return known;
  const starts = (signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (/\.xlsx$/i.test(name) && starts([0x50, 0x4b, 0x03, 0x04])) return XLSX;
  if (/\.xls$/i.test(name) && starts([0xd0, 0xcf, 0x11, 0xe0])) return "application/vnd.ms-excel";
  if (/\.csv$/i.test(name) && !bytes.includes(0)) return "text/csv";
  return null;
}

export type SaleItemView = {
  id: string;
  productSlug: string | null;
  productName: string;
  productType: string | null;
  sku: string | null;
  quantity: number;
  // After any discount; listPriceIdr is the price before it, null when there was none.
  priceIdr: number;
  priceUsdCents: number | null;
  listPriceIdr: number | null;
  discPct: number | null;
  imageUrl: string | null;
};

export type SaleDocumentView = {id: string; kind: SaleDocumentKind; fileName: string; contentType: string; sizeBytes: number; createdAt: string};

export type SaleChangeView = {id: number; at: string; by: string | null; text: string};

export type SaleView = {
  id: string;
  serial: number | null;
  // "2027-0038". Null only for a past sale brought in from a report.
  number: string | null;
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
  // Every correction since it was saved, newest first.
  changes: SaleChangeView[];
};
// The number on a store's own receipt. Sarinah writes "Order" in front of it, which says nothing here.
export const storeReceipt = (reference: string | null): string => reference?.replace(/^order\s+/i, "") ?? "";
// What a sale is called on screen.
export const saleName = (sale: {number: string | null; referenceNumber: string | null}): string => sale.number ?? (storeReceipt(sale.referenceNumber) || "Past sale");

export type SaleProductOption = {slug: string; name: string; productType: string; productCode: string | null; priceIdr: number; stock: number | null; isActive: boolean; image: string | null};
// The list, one page at a time, with the count and worth of everything that matches the filters.
export type SalesListData = {sales: SaleView[]; total: number; confirmed: number; revenue: {idr: number; usd: number | null}; page: number; firstYear: number | null; places: string[]};
export type SaleFormData = {products: SaleProductOption[]; nextSerial: number};
