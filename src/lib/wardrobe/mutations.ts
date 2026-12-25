import type { PhotoMode } from "./taxonomy";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getDb } from "@/lib/db/client";
import { wardrobeItems, type NewWardrobeItem, type WardrobeItem } from "@/lib/db/schema";
import { resolveMediaPath } from "@/lib/media/paths";
import type { ImageKind } from "@/lib/media/upload";
import { originalPathFor } from "@/lib/media/upload";
import { getPath, sameValue, untouchedAiPaths, type AiSuggestions } from "@/lib/ai/suggestions";
import type { ExportItem } from "./export";
import { confirmedFieldPaths, mergeConfirmed, withFitConfidence, type ItemFields } from "./validation";

function fieldColumns(fields: ItemFields) {
  return {
    name: fields.name,
    category: fields.category,
    subCategory: fields.sub_category,
    occasionBands: fields.occasion_bands,
    visualWeight: fields.visual_weight,
    craftOrigin: fields.craft_origin,
    tailoringNote: fields.tailoring_note,
    wearTestStatus: fields.wear_test_status,
    garmentSpecs: withFitConfidence(fields.category, fields.garment_specs),
  } satisfies Partial<NewWardrobeItem>;
}

export const isUniqueViolation = (e: unknown) =>
  typeof e === "object" && e !== null && "code" in e && (e as { code: unknown }).code === "23505";

export async function findLiveBySha(sha: string): Promise<string | null> {
  const rows = await getDb()
    .select({ id: wardrobeItems.id })
    .from(wardrobeItems)
    .where(and(eq(wardrobeItems.imageSha256, sha), isNull(wardrobeItems.deletedAt)))
    .limit(1);
  return rows[0]?.id ?? null;
}

/** Write the original photo once; identical bytes always map to the same file. */
export async function storeOriginal(bytes: Uint8Array, sha: string, kind: ImageKind): Promise<string> {
  const relative = originalPathFor(sha, kind);
  const absolute = resolveMediaPath(relative);
  if (!absolute) throw new Error("Invalid media path");
  await mkdir(path.dirname(absolute), { recursive: true });
  try {
    await writeFile(absolute, bytes, { flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return relative;
}

export async function createItem(fields: ItemFields, photo: { relativePath: string; sha: string; mode?: PhotoMode }): Promise<WardrobeItem> {
  const confirmed = confirmedFieldPaths(fields);
  const [row] = await getDb()
    .insert(wardrobeItems)
    .values({
      ...fieldColumns(fields),
      originalImagePath: photo.relativePath,
      imageSha256: photo.sha,
      photoMode: photo.mode ?? "cutout",
      userConfirmedFields: confirmed,
      userConfirmedTags: true,
    })
    .returning();
  if (!row) throw new Error("Insert returned no row");
  return row;
}

export async function updateItem(id: string, fields: ItemFields): Promise<WardrobeItem | null> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ confirmed: wardrobeItems.userConfirmedFields, aiSuggestions: wardrobeItems.aiSuggestions })
      .from(wardrobeItems)
      .where(and(eq(wardrobeItems.id, id), isNull(wardrobeItems.deletedAt)))
      .for("update");
    if (!current) return null;
    const columns = fieldColumns(fields);
    // AI-filled values the user left as they were stay suggestions, not confirmations.
    const untouched = new Set(untouchedAiPaths(current, columns));
    const newlyConfirmed = confirmedFieldPaths(fields).filter((p) => !untouched.has(p));
    const [row] = await tx
      .update(wardrobeItems)
      .set({
        ...columns,
        aiSuggestions: pruneSuggestions(current.aiSuggestions, untouched, columns),
        userConfirmedFields: mergeConfirmed(current.confirmed, newlyConfirmed),
        userConfirmedTags: true,
        updatedAt: new Date(),
      })
      .where(eq(wardrobeItems.id, id))
      .returning();
    return row ?? null;
  });
}

function pruneSuggestions(
  s: AiSuggestions | null,
  untouched: Set<string>,
  after: Parameters<typeof getPath>[0],
): AiSuggestions | null {
  if (!s) return null;
  const filled = Object.fromEntries(Object.entries(s.filled).filter(([p]) => untouched.has(p)));
  const proposals = Object.fromEntries(Object.entries(s.proposals).filter(([p, v]) => !sameValue(getPath(after, p), v)));
  return { ...s, filled, proposals };
}

export async function softDeleteItem(id: string): Promise<boolean> {
  const rows = await getDb()
    .update(wardrobeItems)
    .set({ deletedAt: new Date() })
    .where(and(eq(wardrobeItems.id, id), isNull(wardrobeItems.deletedAt)))
    .returning({ id: wardrobeItems.id });
  return rows.length > 0;
}

export async function restoreItem(id: string): Promise<boolean> {
  const rows = await getDb()
    .update(wardrobeItems)
    .set({ deletedAt: null })
    .where(and(eq(wardrobeItems.id, id), isNotNull(wardrobeItems.deletedAt)))
    .returning({ id: wardrobeItems.id });
  return rows.length > 0;
}

export async function existingIdsAndLiveShas(ids: string[], shas: string[]) {
  const db = getDb();
  const [idRows, shaRows] = await Promise.all([
    ids.length ? db.select({ id: wardrobeItems.id }).from(wardrobeItems).where(inArray(wardrobeItems.id, ids)) : [],
    shas.length
      ? db
          .select({ sha: wardrobeItems.imageSha256 })
          .from(wardrobeItems)
          .where(and(inArray(wardrobeItems.imageSha256, shas), isNull(wardrobeItems.deletedAt)))
      : [],
  ]);
  return { ids: new Set(idRows.map((r) => r.id)), shas: new Set(shaRows.map((r) => r.sha)) };
}

export async function insertImported(items: ExportItem[]): Promise<number> {
  if (!items.length) return 0;
  const values: NewWardrobeItem[] = items.map((i) => ({
    id: i.id,
    name: i.name.trim(),
    category: i.category as NewWardrobeItem["category"],
    subCategory: i.sub_category,
    occasionBands: i.occasion_bands as NewWardrobeItem["occasionBands"],
    visualWeight: i.visual_weight as NewWardrobeItem["visualWeight"],
    craftOrigin: i.craft_origin,
    tailoringNote: i.tailoring_note,
    wearTestStatus: i.wear_test_status as NonNullable<NewWardrobeItem["wearTestStatus"]>,
    garmentSpecs: withFitConfidence(i.category as WardrobeItem["category"], i.garment_specs),
    colorsLab: i.colors_lab,
    originalImagePath: i.original_image_path,
    cutoutImagePath: i.cutout_image_path,
    photoMode: i.photo_mode,
    imageSha256: i.image_sha256,
    wearCount: i.wear_count,
    lastWornAt: i.last_worn_at ? new Date(i.last_worn_at) : null,
    userConfirmedTags: i.user_confirmed_tags,
    userConfirmedFields: i.user_confirmed_fields,
    createdAt: new Date(i.created_at),
    updatedAt: new Date(i.updated_at),
  }));
  await getDb().transaction(async (tx) => {
    for (let i = 0; i < values.length; i += 500) {
      await tx.insert(wardrobeItems).values(values.slice(i, i + 500));
    }
  });
  return values.length;
}
