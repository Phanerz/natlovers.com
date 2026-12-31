import {asc, eq} from "drizzle-orm";
import {z} from "zod";
import {db, locations} from "@/lib/db";
import {distanceKm} from "@/lib/distance";
import type {LocationType} from "@/lib/location-constants";
import {archivedPlaces, listFollowsMap, lockOrder, stockistFollowsPlace} from "@/lib/stockist/places";

export type AdminLocation = {
  id: string;
  name: string;
  type: LocationType;
  addressLine1: string;
  addressLine2: string | null;
  latitude: number;
  longitude: number;
  hoursDisplay: string | null;
  contact: string | null;
  displayOrder: number;
  isActive: boolean;
  // Its stockist is archived in the stockist portal, so visitors don't see it.
  archived: boolean;
  createdAt: string;
  updatedAt: string;
};

const locationInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required."),
  type: z.enum(["main_studio", "stockist"]),
  addressLine1: z.string().trim().min(1, "Address is required."),
  addressLine2: z.string().trim().max(200).optional(),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  hoursDisplay: z.string().trim().max(120).optional(),
  contact: z.string().trim().max(60).optional(),
  // The form sends the words "true" and "false".
  isActive: z.enum(["true", "false"]).transform((value) => value === "true").optional()
});

const locationUpdateSchema = locationInputSchema.partial();

function toAdminLocation(row: typeof locations.$inferSelect, archived = false): AdminLocation {
  return {
    id: row.id,
    name: row.name,
    type: row.type as LocationType,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    latitude: row.latitude,
    longitude: row.longitude,
    hoursDisplay: row.hoursDisplay,
    contact: row.contact,
    displayOrder: row.displayOrder,
    isActive: row.isActive,
    archived,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export async function getAllLocationsForAdmin(): Promise<AdminLocation[]> {
  const rows = await db.select().from(locations).orderBy(asc(locations.displayOrder));
  const archived = await archivedPlaces(rows.map((row) => row.id));
  return rows.map((row) => toAdminLocation(row, archived.has(row.id)));
}

export async function createLocation(formData: FormData): Promise<AdminLocation> {
  const parsed = locationInputSchema.parse({
    name: formData.get("name"),
    type: formData.get("type"),
    addressLine1: formData.get("addressLine1"),
    addressLine2: formData.get("addressLine2") || undefined,
    latitude: formData.get("latitude"),
    longitude: formData.get("longitude"),
    hoursDisplay: formData.get("hoursDisplay") || undefined,
    contact: formData.get("contact") || undefined,
    isActive: formData.get("isActive") ?? undefined
  });

  return db.transaction(async (tx) => {
    await lockOrder(tx);
    const [row] = await tx
      .insert(locations)
      .values({
        name: parsed.name,
        type: parsed.type,
        addressLine1: parsed.addressLine1,
        addressLine2: parsed.addressLine2 ?? null,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        hoursDisplay: parsed.hoursDisplay ?? null,
        contact: parsed.contact ?? null,
        displayOrder: 100_000,
        isActive: parsed.isActive ?? true
      })
      .returning();
    // It joins the stockist portal's list too, and takes its spot by distance from the studio.
    await stockistFollowsPlace(tx, row);
    const [placed] = await tx.select().from(locations).where(eq(locations.id, row.id));
    return toAdminLocation(placed);
  });
}

export async function updateLocation(id: string, formData: FormData): Promise<AdminLocation> {
  const [existing] = await db.select().from(locations).where(eq(locations.id, id));
  if (!existing) {
    throw new Error("Location not found.");
  }

  const raw: Record<string, unknown> = {};
  if (formData.has("name")) raw.name = formData.get("name");
  if (formData.has("type")) raw.type = formData.get("type");
  if (formData.has("addressLine1")) raw.addressLine1 = formData.get("addressLine1");
  if (formData.has("addressLine2")) raw.addressLine2 = formData.get("addressLine2") || undefined;
  if (formData.has("latitude")) raw.latitude = formData.get("latitude");
  if (formData.has("longitude")) raw.longitude = formData.get("longitude");
  if (formData.has("hoursDisplay")) raw.hoursDisplay = formData.get("hoursDisplay") || undefined;
  if (formData.has("contact")) raw.contact = formData.get("contact") || undefined;
  if (formData.has("isActive")) raw.isActive = formData.get("isActive");

  const parsed = locationUpdateSchema.parse(raw);

  return db.transaction(async (tx) => {
    await lockOrder(tx);
    const [row] = await tx
      .update(locations)
      .set({
        ...(parsed.name !== undefined ? {name: parsed.name} : {}),
        ...(parsed.type !== undefined ? {type: parsed.type} : {}),
        ...(parsed.addressLine1 !== undefined ? {addressLine1: parsed.addressLine1} : {}),
        ...(formData.has("addressLine2") ? {addressLine2: parsed.addressLine2 ?? null} : {}),
        ...(parsed.latitude !== undefined ? {latitude: parsed.latitude} : {}),
        ...(parsed.longitude !== undefined ? {longitude: parsed.longitude} : {}),
        ...(formData.has("hoursDisplay") ? {hoursDisplay: parsed.hoursDisplay ?? null} : {}),
        ...(formData.has("contact") ? {contact: parsed.contact ?? null} : {}),
        ...(parsed.isActive !== undefined ? {isActive: parsed.isActive} : {}),
        updatedAt: new Date()
      })
      .where(eq(locations.id, id))
      .returning();
    await stockistFollowsPlace(tx, row);
    return toAdminLocation(row);
  });
}

export async function setLocationActive(id: string, isActive: boolean): Promise<AdminLocation> {
  const [row] = await db.update(locations).set({isActive, updatedAt: new Date()}).where(eq(locations.id, id)).returning();
  if (!row) {
    throw new Error("Location not found.");
  }
  return toAdminLocation(row);
}

// Swaps this location's displayOrder with its neighbor in the given
// direction, and the stockist portal's list follows. Two locations can never
// share a displayOrder afterward because this only ever swaps two existing values.
export async function moveLocation(id: string, direction: "up" | "down"): Promise<AdminLocation[]> {
  const rows = await db.select().from(locations).orderBy(asc(locations.displayOrder));
  const index = rows.findIndex((row) => row.id === id);
  if (index === -1) {
    throw new Error("Location not found.");
  }
  const swapIndex = direction === "up" ? index - 1 : index + 1;
  if (swapIndex < 0 || swapIndex >= rows.length) {
    return getAllLocationsForAdmin();
  }

  const current = rows[index];
  const swapWith = rows[swapIndex];

  await db.transaction(async (tx) => {
    await lockOrder(tx);
    await tx.update(locations).set({displayOrder: swapWith.displayOrder, updatedAt: new Date()}).where(eq(locations.id, current.id));
    await tx.update(locations).set({displayOrder: current.displayOrder, updatedAt: new Date()}).where(eq(locations.id, swapWith.id));
    await listFollowsMap(tx);
  });

  return getAllLocationsForAdmin();
}

// Puts every location in order of how near it is to the main studio, nearest first (the studio
// itself first of all). Written into displayOrder, so the public Outlets page follows it.
export async function sortLocationsByDistance(): Promise<AdminLocation[]> {
  const rows = await db.select().from(locations).orderBy(asc(locations.displayOrder));
  const studio = rows.find((row) => row.type === "main_studio");
  if (studio) {
    const ranked = [...rows].sort((a, b) => {
      if (a.id === studio.id) return -1;
      if (b.id === studio.id) return 1;
      return (
        distanceKm(studio.latitude, studio.longitude, a.latitude, a.longitude) -
        distanceKm(studio.latitude, studio.longitude, b.latitude, b.longitude)
      );
    });
    await db.transaction(async (tx) => {
    await lockOrder(tx);
      for (let index = 0; index < ranked.length; index += 1) {
        await tx.update(locations).set({displayOrder: index + 1, updatedAt: new Date()}).where(eq(locations.id, ranked[index].id));
      }
      await listFollowsMap(tx);
    });
  }
  return getAllLocationsForAdmin();
}
