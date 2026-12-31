import {asc, eq, inArray, sql} from "drizzle-orm";
import {db, locations, stockists} from "@/lib/db";
import {distanceKm} from "@/lib/distance";
import type {Tx} from "@/lib/limits";
import {SaleInputError} from "@/lib/sales";

// Stockists and the public Outlets page are one list seen twice. A stockist that is on the map has a
// row in locations with the same name and address, and both lists always run in the same order,
// whichever side a change is made on.

// One change of order at a time, so two people dragging at once can't mix their lists.
export const lockOrder = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('stockist-order'))`);

// Puts `wanted` into the places its members already hold in `all`. Everything else stays where it is.
export function reorder(all: string[], wanted: string[]): string[] {
  const moving = new Set(wanted);
  const next = wanted.values();
  return all.map((id) => (moving.has(id) ? next.next().value! : id));
}

const listed = async (tx: Tx) => tx.select({id: stockists.id, locationId: stockists.locationId}).from(stockists).orderBy(asc(stockists.displayOrder), asc(stockists.name));
const mapped = async (tx: Tx) => tx.select().from(locations).orderBy(sql`(${locations.type} = 'main_studio') desc`, asc(locations.displayOrder), asc(locations.name));

async function number(tx: Tx, table: typeof stockists | typeof locations, ids: string[]) {
  if (!ids.length) return;
  const rows = sql.join(ids.map((id, index) => sql`(${id}, ${index + 1}::int)`), sql`, `);
  await tx.execute(sql`update ${table} set display_order = v.position from (values ${rows}) as v(id, position) where ${table}.id = v.id and ${table}.display_order <> v.position`);
}

// The map takes over the order of the list.
export async function mapFollowsList(tx: Tx) {
  const places = (await mapped(tx)).map((row) => row.id);
  const linked = (await listed(tx)).flatMap((row) => (row.locationId ? [row.locationId] : []));
  await number(tx, locations, reorder(places, linked));
}

// The list takes over the order of the map.
export async function listFollowsMap(tx: Tx) {
  const list = await listed(tx);
  const byPlace = new Map(list.flatMap((row) => (row.locationId ? [[row.locationId, row.id] as const] : [])));
  await number(tx, stockists, reorder(list.map((row) => row.id), (await mapped(tx)).flatMap((row) => byPlace.get(row.id) ?? [])));
}

// A new stockist goes before the first one that is farther from the studio, or last when it is not on the map.
export async function placeNewStockist(tx: Tx, id: string) {
  const [list, places] = [await listed(tx), new Map((await mapped(tx)).map((row) => [row.id, row]))];
  const studio = [...places.values()].find((row) => row.type === "main_studio");
  const away = (locationId: string | null) => {
    const place = locationId ? places.get(locationId) : null;
    return studio && place ? distanceKm(studio.latitude, studio.longitude, place.latitude, place.longitude) : null;
  };
  const own = away(list.find((row) => row.id === id)?.locationId ?? null);
  const others = list.filter((row) => row.id !== id);
  const at = own === null ? -1 : others.findIndex((row) => (away(row.locationId) ?? -1) > own);
  others.splice(at < 0 ? others.length : at, 0, {id, locationId: null});
  await number(tx, stockists, others.map((row) => row.id));
  await mapFollowsList(tx);
}

// The rows on screen, in the order they were dragged into. Rows that were not on screen keep their place.
export async function orderStockists(ids: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    await lockOrder(tx);
    const all = (await listed(tx)).map((row) => row.id);
    if (new Set(ids).size !== ids.length || ids.some((id) => !all.includes(id))) throw new SaleInputError("The list was just changed. Refresh the page and try again.");
    await number(tx, stockists, reorder(all, ids));
    await mapFollowsList(tx);
  });
}

type Pin = {onMap: boolean; latitude: number | null; longitude: number | null};
type Stockist = typeof stockists.$inferSelect;

// Shows, moves, renames or hides a stockist's place on the Outlets page, to match what was just saved.
export async function putOnMap(tx: Tx, stockist: Stockist, before: Stockist | null, pin: Pin) {
  if (!stockist.locationId) {
    if (!pin.onMap) return;
    if (!stockist.address) throw new SaleInputError("Add the address, so visitors can find it.");
    if (pin.latitude === null || pin.longitude === null) throw new SaleInputError("Set its place on the map first.");
    const [place] = await tx
      .insert(locations)
      .values({name: stockist.name, type: "stockist", addressLine1: stockist.address, latitude: pin.latitude, longitude: pin.longitude, displayOrder: 100_000})
      .returning({id: locations.id});
    await tx.update(stockists).set({locationId: place.id}).where(eq(stockists.id, stockist.id));
    return;
  }
  if (pin.onMap && !stockist.address) throw new SaleInputError("Add the address, so visitors can find it.");
  await tx
    .update(locations)
    .set({
      name: stockist.name,
      isActive: pin.onMap,
      updatedAt: new Date(),
      ...(pin.latitude !== null && pin.longitude !== null ? {latitude: pin.latitude, longitude: pin.longitude} : {}),
      // The map's own two address lines stay as they are unless the address was really changed.
      ...(stockist.address && stockist.address !== before?.address ? {addressLine1: stockist.address, addressLine2: null} : {})
    })
    .where(eq(locations.id, stockist.locationId));
}

// The same from the other side: a place saved on the admin's Outlets page.
export async function stockistFollowsPlace(tx: Tx, place: typeof locations.$inferSelect) {
  if (place.type !== "stockist") return;
  const address = [place.addressLine1, place.addressLine2].filter(Boolean).join(", ");
  const [linked] = await tx.select().from(stockists).where(eq(stockists.locationId, place.id));
  const [named] = await tx.select().from(stockists).where(eq(stockists.name, place.name));
  if (named && named.id !== linked?.id && (linked || named.locationId)) throw new SaleInputError(`There is already a stockist called ${place.name}.`);
  if (linked) {
    await tx.update(stockists).set({name: place.name, address, updatedAt: new Date()}).where(eq(stockists.id, linked.id));
  } else if (named) {
    await tx.update(stockists).set({locationId: place.id, address, updatedAt: new Date()}).where(eq(stockists.id, named.id));
    await placeNewStockist(tx, named.id);
  } else {
    const [made] = await tx.insert(stockists).values({name: place.name, address, locationId: place.id, displayOrder: 100_000}).returning({id: stockists.id});
    await placeNewStockist(tx, made.id);
  }
}

// Places whose stockist is archived: they are not shown to visitors.
export async function archivedPlaces(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await db.select({id: stockists.locationId, isActive: stockists.isActive}).from(stockists).where(inArray(stockists.locationId, ids));
  return new Set(rows.flatMap((row) => (row.id && !row.isActive ? [row.id] : [])));
}
