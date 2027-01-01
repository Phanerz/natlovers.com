import type {saleChanges} from "@/lib/db";
import type {SaleChangeView} from "@/lib/sale-shared";

// Turns the history the database keeps of a sale into sentences.

const names: Record<string, string> = {
  sold_on: "Date", buyer_name: "Buyer", buyer_phone: "Phone", buyer_email: "Email", address: "Address", reference_number: "Nota or receipt number", note: "Note", channel: "Kind of sale",
  location_name: "Outlet", total_idr: "Total", payout_idr: "Natlovers revenue", status: "Status", paid: "Paid by the store", paid_on: "Paid on",
  quantity: "Quantity", price_idr: "Price", product_name: "Product", kind: "Kind of proof", file_name: "File name"
};
const words: Record<string, string> = {true: "yes", false: "no", confirmed: "confirmed", void: "void", beli_putus: "outright purchase"};
const say = (value: unknown): string => {
  if (value === null || value === undefined || value === "") return "empty";
  const text = String(value);
  return words[text] ?? (typeof value === "number" ? value.toLocaleString("en-GB") : `"${text}"`);
};

export function describeChanges(rows: (typeof saleChanges.$inferSelect)[]): SaleChangeView[] {
  return rows.flatMap((row) => {
    let text = "";
    if (row.action === "delete") {
      text = row.part === "sale_documents" ? `Proof removed: ${say(row.was.file_name)}` : row.part === "sale_items" ? `Product removed: ${say(row.was.product_name)}` : "Sale removed";
    } else if (row.became?.status === "void") {
      text = "Sale voided";
    } else {
      // Links kept for the system itself, such as the bill a sale is on, are left out.
      text = Object.keys(row.was).filter((key) => key in names).map((key) => `${names[key]} changed from ${say(row.was[key])} to ${say(row.became?.[key])}`).join(". ");
    }
    return text ? [{id: row.id, at: row.changedAt.toISOString(), by: row.changedByEmail, text}] : [];
  });
}
