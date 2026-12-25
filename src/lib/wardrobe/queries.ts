import { and, arrayContains, desc, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { wardrobeItems, type WardrobeItem } from "@/lib/db/schema";
import type { ClosetFilters } from "./filters";
import type { Category } from "./taxonomy";

export function filterConditions(f: ClosetFilters): SQL[] {
  const t = wardrobeItems;
  const where: SQL[] = [isNull(t.deletedAt)];
  // Kinds: any picked whole category, or any picked type ("pants.jeans").
  const kinds: SQL[] = [];
  if (f.categories.length) kinds.push(inArray(t.category, f.categories));
  for (const key of f.types) {
    const [category, sub] = key.split(".") as [Category, string];
    kinds.push(and(eq(t.category, category), eq(t.subCategory, sub))!);
  }
  if (kinds.length) where.push(or(...kinds)!);
  if (f.occasion) where.push(arrayContains(t.occasionBands, [f.occasion]));
  if (f.visualWeight) where.push(eq(t.visualWeight, f.visualWeight));
  if (f.fabricWeight) where.push(sql`${t.garmentSpecs} -> 'fabric' ->> 'weight_tier' = ${f.fabricWeight}`);
  if (f.tailoring) where.push(sql`coalesce(btrim(${t.tailoringNote}), '') <> ''`);
  where.push(f.status ? eq(t.wearTestStatus, f.status) : ne(t.wearTestStatus, "archived"));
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

/**
 * Live, non-archived pieces per category ("pants") and per type ("pants.jeans"): drives the
 * closet's kind chips and the counts in the Filters panel.
 */
export async function kindCounts(): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({ category: wardrobeItems.category, sub: wardrobeItems.subCategory, n: sql<number>`count(*)::int` })
    .from(wardrobeItems)
    .where(and(isNull(wardrobeItems.deletedAt), ne(wardrobeItems.wearTestStatus, "archived")))
    .groupBy(wardrobeItems.category, wardrobeItems.subCategory);
  const counts: Record<string, number> = {};
  for (const r of rows) {
    counts[r.category] = (counts[r.category] ?? 0) + r.n;
    if (r.sub) counts[`${r.category}.${r.sub}`] = (counts[`${r.category}.${r.sub}`] ?? 0) + r.n;
  }
  return counts;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string | null | undefined): v is string => typeof v === "string" && UUID.test(v);
