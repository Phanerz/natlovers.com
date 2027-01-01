// The parts of the stockist portal that both the server and the screens use. No database here.

export type DealType = "consignment" | "beli_putus";
// What came over from Sarinah's own system is sold at Sarinah only. Every other outlet sells what is in
// the website's catalogue, which is every product with a slug.
export const isSarinah = (groupName: string | null | undefined): boolean => /^sarinah\b/i.test(groupName?.trim() ?? "");
export const soldAt = (groupName: string | null | undefined, product: {productSlug: string | null}): boolean => isSarinah(groupName) || Boolean(product.productSlug);

export const dealTypes: DealType[] = ["consignment", "beli_putus"];
export const dealTypeLabels: Record<DealType, string> = {consignment: "Consignment", beli_putus: "Outright purchase"};

export type DeliveryKind = "delivery" | "return";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// How many rows a list shows on one page: the first unless another is chosen, which is then remembered.
export const PAGE_SIZES = [25, 50, 100, 200];
export const PAGE_SIZE_COOKIE = "stockist-page-size";
export const pageSize = (value: unknown): number => PAGE_SIZES.find((size) => String(size) === value) ?? PAGE_SIZES[0];
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

export const rupiah = (value: number): string => `${value < 0 ? "-" : ""}Rp${Math.abs(Math.round(value)).toLocaleString("en-GB")}`;

export const formatDay = (value: string): string =>
  new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"});

export const formatMonth = (period: string): string =>
  new Date(`${period.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString("en-GB", {month: "long", year: "numeric", timeZone: "UTC"});

export type LineInput = {quantity: number; priceIdr: number; discPct: number; fixDiscIdr: number; taxPct: number; sharePct: number; partnerDiscPct: number};
export type LineAmounts = {grossIdr: number; discountIdr: number; netIdr: number; shareIdr: number; partnerDiscIdr: number; payoutIdr: number};

// One line of a consignment sale, worked out the way Sarinah's sales report does:
//   A gross = price x pieces        B discount %      C fixed discount
//   D net   = A - (A x B% + C)
//   G share = A / (1 + tax) x F%    F = Natlovers' share
//   H the part of the discount Natlovers carries = (A x B% + C) / (1 + tax) x E%
//   I what Natlovers receives = G - H
// Every line is rounded to whole rupiah before it is added up: that is what makes a month's lines
// come to exactly the amount on its bill.
export function lineAmounts(line: LineInput): LineAmounts {
  const grossIdr = line.priceIdr * line.quantity;
  const discount = (grossIdr * line.discPct) / 100 + line.fixDiscIdr;
  const beforeTax = 1 + line.taxPct / 100;
  const discountIdr = Math.round(discount);
  const shareIdr = Math.round((grossIdr / beforeTax) * (line.sharePct / 100));
  const partnerDiscIdr = Math.round((discount / beforeTax) * (line.partnerDiscPct / 100));
  return {grossIdr, discountIdr, netIdr: grossIdr - discountIdr, shareIdr, partnerDiscIdr, payoutIdr: shareIdr - partnerDiscIdr};
}

// The usual vendor price for a retail price, at the 60% share and 11% tax Sarinah uses. A starting point to edit.
export const suggestedVendorPrice = (retail: number): number => Math.round((retail / 1.11) * 0.6);

// "Rp. 2,450,000", "2.450.000", "3,040,541.0" and "2450000" all read as a number of rupiah.
export function parseRupiah(text: string): number | null {
  const value = text.replace(/rp\.?/i, "").replace(/\s/g, "");
  if (!value || value === "-") return null;
  let plain: string;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(value)) plain = value.replace(/,/g, "");
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(value)) plain = value.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+([.,]\d+)?$/.test(value)) plain = value.replace(",", ".");
  else return null;
  return Math.round(Number(plain));
}

export const parsePercent = (text: string): number | null => {
  const value = text.replace(/[%\s]/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(value) ? Number(value) : null;
};

// 2026-01-31, 31/01/2026 and 31-01-2026, with or without a time after it.
export function parseDay(text: string): string | null {
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T]|$)/.exec(text.trim());
  const local = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T]|$)/.exec(text.trim());
  const parts = iso ? [iso[1], iso[2], iso[3]] : local ? [local[3], local[2], local[1]] : null;
  if (!parts) return null;
  const day = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(day) ? day : null;
}

// Cells copied from Excel arrive separated by tabs; a CSV file by commas or semicolons, with quotes.
export function parseTable(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const firstLine = source.split("\n").find((line) => line.trim()) ?? "";
  const separator = firstLine.includes("\t") ? "\t" : firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && !cell) quoted = true;
    else if (char === separator || char === "\n") {
      row.push(cell.trim());
      cell = "";
      if (char === "\n") {
        rows.push(row);
        row = [];
      }
    } else cell += char;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((cells) => cells.some(Boolean));
}

// A cell that starts with one of these would run as a formula when Excel opens the file.
const csvCell = (value: string | number | null): string => {
  const text = value === null ? "" : typeof value === "string" && /^[=+\-@\t]/.test(value) ? `'${value}` : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
export const toCsv = (rows: (string | number | null)[][]): string => `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
