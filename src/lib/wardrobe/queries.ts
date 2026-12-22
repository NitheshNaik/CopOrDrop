import { and, arrayContains, desc, eq, ilike, inArray, isNull, ne, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { wardrobeItems, type WardrobeItem } from "@/lib/db/schema";
import type { ClosetFilters } from "./filters";

export function filterConditions(f: ClosetFilters): SQL[] {
  const t = wardrobeItems;
  const where: SQL[] = [isNull(t.deletedAt)];
  if (f.categories.length) where.push(inArray(t.category, f.categories));
  if (f.occasion) where.push(arrayContains(t.occasionBands, [f.occasion]));
  if (f.visualWeight) where.push(eq(t.visualWeight, f.visualWeight));
  if (f.fabricWeight) where.push(sql`${t.garmentSpecs} -> 'fabric' ->> 'weight_tier' = ${f.fabricWeight}`);
  if (f.tailoring) where.push(sql`coalesce(btrim(${t.tailoringNote}), '') <> ''`);
  where.push(f.status ? eq(t.wearTestStatus, f.status) : ne(t.wearTestStatus, "archived"));
  if (f.q) where.push(ilike(t.name, `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`));
  return where;
}

/** One query for the whole grid (no per-item lookups). */
export async function listItems(f: ClosetFilters): Promise<WardrobeItem[]> {
  return getDb()
    .select()
    .from(wardrobeItems)
    .where(and(...filterConditions(f)))
    .orderBy(desc(wardrobeItems.createdAt), desc(wardrobeItems.id));
}

export async function getItem(id: string): Promise<WardrobeItem | null> {
  const rows = await getDb()
    .select()
    .from(wardrobeItems)
    .where(and(eq(wardrobeItems.id, id), isNull(wardrobeItems.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function countLiveItems(): Promise<number> {
  const rows = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(wardrobeItems)
    .where(isNull(wardrobeItems.deletedAt));
  return rows[0]?.n ?? 0;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string | null | undefined): v is string => typeof v === "string" && UUID.test(v);
