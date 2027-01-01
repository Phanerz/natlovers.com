"use server";

import {refresh} from "next/cache";
import {getSession, isAdminEmail} from "@/lib/auth";
import {logFailure} from "@/lib/safe-log";
import {SaleInputError} from "@/lib/sales";
import {orderStockists} from "./places";
import * as write from "./write";
import type {ImportResult} from "./write";

export type Result<T> = {data: T; error?: undefined} | {error: string; data?: undefined};

// Every change in the portal goes through here: admins only, and only messages written for them are shown.
async function asAdmin<T>(label: string, work: (adminEmail: string) => Promise<T>, show = true): Promise<Result<T>> {
  const email = (await getSession())?.user?.email;
  if (!email || !isAdminEmail(email)) return {error: "You are signed out. Refresh the page and sign in again."};
  try {
    const data = await work(email);
    // The updated page comes back in the same answer, so what is on screen is always what was saved.
    if (show) refresh();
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

// The three with "false" are saved by controls that already show the change, so they only answer
// "saved" and the page updates itself once afterwards (components/stockist/quick-save.ts).
export const saveStockist = async (body: unknown) => asAdmin("Saving a stockist failed", () => write.saveStockist(body));
export const setTerms = async (id: string, body: unknown) => asAdmin("Saving a stockist's terms failed", () => done(write.setTerms(String(id), body)), false);
export const saveOrder = async (ids: string[]) => asAdmin("Saving the order of stockists failed", () => done(orderStockists(ids.map(String))), false);
export const saveProduct = async (body: unknown) => asAdmin("Saving a stockist product failed", () => write.saveProduct(body));
export const setArchived = async (kind: "stockist" | "product", id: string, archived: boolean) =>
  asAdmin("Archiving failed", () => done(write.setArchived(kind === "product" ? "product" : "stockist", String(id), Boolean(archived))));
export const saveDelivery = async (body: unknown) => asAdmin("Saving a delivery failed", (email) => write.saveDelivery(body, email));
export const deleteDelivery = async (id: string) => asAdmin("Deleting a delivery failed", () => done(write.deleteDelivery(String(id))));
export const validateDelivery = async (id: string, received: unknown) => asAdmin("Validating a delivery failed", (email) => done(write.validateDelivery(String(id), received, email)));
export const countStock = async (body: unknown) => asAdmin("Saving a stock count failed", (email) => done(write.countStock(body, email)));
export const recordSale = async (body: unknown) => asAdmin("Recording a consignment sale failed", (email) => write.recordConsignmentSale(body, email));
export const voidSale = async (id: string) => asAdmin("Voiding a stockist sale failed", (email) => done(write.voidStockistSale(String(id), email)));
export const updateSale = async (id: string, body: unknown) => asAdmin("Updating a stockist sale failed", (email) => done(write.updateStockistSale(String(id), body, email)));
export const createBill = async (stockistId: string, month: string) => asAdmin("Creating a bill failed", (email) => write.createBill({stockistId, month}, email));
export const cancelBill = async (id: string) => asAdmin("Cancelling a bill failed", (email) => done(write.cancelBill(String(id), email)));
export const setPaid = async (body: unknown) => asAdmin("Marking a payment failed", (email) => done(write.setPaid(body, email)), false);
export const addComment = async (body: unknown) => asAdmin("Adding a note failed", (email) => done(write.addComment(body, email)));
export const createFolder = async (name: string, parentId: string | null) => asAdmin("Making a folder failed", () => write.createFolder({name, parentId}));
export const renameItem = async (item: unknown, name: string) => asAdmin("Renaming a document failed", () => done(write.renameItem(item, name)));
export const moveItem = async (item: unknown, folderId: string | null) => asAdmin("Moving a document failed", () => done(write.moveItem(item, folderId)));
export const deleteFolder = async (id: string) => asAdmin("Deleting a folder failed", () => done(write.deleteFolder(String(id))));
export const deleteFile = async (id: string) => asAdmin("Deleting a document failed", () => done(write.deleteFile(String(id))));
export const importTable = async (kind: "products" | "sales", text: string, options: {createStockists: boolean; groupName: string}): Promise<Result<ImportResult>> =>
  asAdmin("Bringing in a table failed", (email) =>
    kind === "products" ? write.importProducts(String(text)) : write.importSales(String(text), {createStockists: Boolean(options?.createStockists), groupName: String(options?.groupName ?? "")}, email)
  );
// Files are saved by their own route (app/api/admin/stockist/files), so the page asks for itself afterwards.
export const showSaved = async () => asAdmin("Refreshing failed", async () => true);
