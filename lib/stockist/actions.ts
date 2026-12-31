"use server";

import {refresh} from "next/cache";
import {getSession, isAdminEmail} from "@/lib/auth";
import {logFailure} from "@/lib/safe-log";
import {SaleInputError} from "@/lib/sales";
import * as write from "./write";
import type {ImportResult} from "./write";

export type Result<T> = {data: T; error?: undefined} | {error: string; data?: undefined};

// Every change in the portal goes through here: admins only, and only messages written for them are shown.
async function asAdmin<T>(label: string, work: (adminEmail: string) => Promise<T>): Promise<Result<T>> {
  const email = (await getSession())?.user?.email;
  if (!email || !isAdminEmail(email)) return {error: "You are signed out. Refresh the page and sign in again."};
  try {
    const data = await work(email);
    // The updated page comes back in the same answer, so what is on screen is always what was saved.
    refresh();
    return {data};
  } catch (error) {
    if (error instanceof SaleInputError) return {error: error.message};
    logFailure(label, error);
    return {error: "Something went wrong and nothing was saved. Please try again."};
  }
}
const done = async (work: Promise<void>): Promise<true> => {
  await work;
  return true;
};

export const saveStockist = async (body: unknown) => asAdmin("Saving a stockist failed", () => write.saveStockist(body));
export const saveProduct = async (body: unknown) => asAdmin("Saving a stockist product failed", () => write.saveProduct(body));
export const setArchived = async (kind: "stockist" | "product", id: string, archived: boolean) =>
  asAdmin("Archiving failed", () => done(write.setArchived(kind === "product" ? "product" : "stockist", String(id), Boolean(archived))));
export const saveDelivery = async (body: unknown) => asAdmin("Saving a delivery failed", (email) => write.saveDelivery(body, email));
export const deleteDelivery = async (id: string) => asAdmin("Deleting a delivery failed", () => done(write.deleteDelivery(String(id))));
export const validateDelivery = async (id: string, received: unknown) => asAdmin("Validating a delivery failed", (email) => done(write.validateDelivery(String(id), received, email)));
export const countStock = async (body: unknown) => asAdmin("Saving a stock count failed", (email) => done(write.countStock(body, email)));
export const recordSale = async (body: unknown) => asAdmin("Recording a consignment sale failed", (email) => write.recordConsignmentSale(body, email));
export const voidSale = async (id: string) => asAdmin("Voiding a stockist sale failed", (email) => done(write.voidStockistSale(String(id), email)));
export const createBill = async (stockistId: string, month: string) => asAdmin("Creating a bill failed", (email) => write.createBill({stockistId, month}, email));
export const changeBill = async (id: string, action: string, paidOn?: string) => asAdmin("Changing a bill failed", () => done(write.changeBill(String(id), action, paidOn)));
export const addComment = async (body: unknown) => asAdmin("Adding a note failed", (email) => done(write.addComment(body, email)));
export const deleteFile = async (id: string) => asAdmin("Deleting a document failed", () => done(write.deleteFile(String(id))));
export const importTable = async (kind: "products" | "sales", text: string, options: {createStockists: boolean; groupName: string}): Promise<Result<ImportResult>> =>
  asAdmin("Bringing in a table failed", (email) =>
    kind === "products" ? write.importProducts(String(text)) : write.importSales(String(text), {createStockists: Boolean(options?.createStockists), groupName: String(options?.groupName ?? "")}, email)
  );
// Files are saved by their own route (app/api/admin/stockist/files), so the page asks for itself afterwards.
export const showSaved = async () => asAdmin("Refreshing failed", async () => true);
