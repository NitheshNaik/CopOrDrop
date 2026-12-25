import { z } from "zod";
import type { WardrobeItem } from "@/lib/db/schema";
import { PHOTO_MODES, SUB_CATEGORIES } from "./taxonomy";
import { garmentSpecsSchema, itemFieldsSchema } from "./validation";

export const EXPORT_FORMAT = "copordrop.wardrobe";
export const EXPORT_VERSION = 1;

const SHA = /^[0-9a-f]{64}$/;

const paletteColorSchema = z
  .object({
    role: z.enum(["dominant", "accent"]),
    hex: z.string().regex(/^#[0-9a-f]{6}$/i),
    lab: z.object({ l: z.number(), a: z.number(), b: z.number() }).strict(),
    share: z.number().min(0).max(1),
  })
  .strict();
const isoDate = z.iso.datetime({ offset: true });

export const exportItemSchema = z
      .object({
        id: z.uuid(),
        name: z.string(),
        category: z.string(),
        sub_category: z.string().nullable(),
        occasion_bands: z.array(z.string()),
        visual_weight: z.string().nullable(),
        craft_origin: z.string().nullable(),
        tailoring_note: z.string().nullable(),
        wear_test_status: z.string(),
        garment_specs: garmentSpecsSchema,
        colors_lab: z.array(paletteColorSchema).max(8).default([]),
        original_image_path: z.string().regex(/^originals\/[0-9a-f]{64}\.(jpg|png|webp)$/),
        cutout_image_path: z.string().regex(/^cutouts\/[A-Za-z0-9._-]+$/).nullable(),
        // Older exports have no photo mode: they were all cut-outs.
        photo_mode: z.enum(PHOTO_MODES).default("cutout"),
        image_sha256: z.string().regex(SHA),
        wear_count: z.number().int().min(0),
        last_worn_at: isoDate.nullable(),
        user_confirmed_tags: z.boolean(),
        user_confirmed_fields: z.array(z.string().max(120)),
        created_at: isoDate,
        updated_at: isoDate,
      })
      .strict();

export type ExportItem = z.infer<typeof exportItemSchema>;

export const exportFileSchema = z
  .object({
    format: z.literal(EXPORT_FORMAT),
    version: z.literal(EXPORT_VERSION),
    exported_at: isoDate,
    items: z.array(exportItemSchema),
  })
  .strict();

export type ExportFile = z.infer<typeof exportFileSchema>;

export function toExportItem(row: WardrobeItem): ExportItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    sub_category: row.subCategory,
    occasion_bands: row.occasionBands,
    visual_weight: row.visualWeight,
    craft_origin: row.craftOrigin,
    tailoring_note: row.tailoringNote,
    wear_test_status: row.wearTestStatus,
    garment_specs: row.garmentSpecs,
    colors_lab: row.colorsLab,
    original_image_path: row.originalImagePath,
    cutout_image_path: row.cutoutImagePath,
    photo_mode: row.photoMode,
    image_sha256: row.imageSha256,
    wear_count: row.wearCount,
    last_worn_at: row.lastWornAt?.toISOString() ?? null,
    user_confirmed_tags: row.userConfirmedTags,
    user_confirmed_fields: row.userConfirmedFields,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

export function buildExport(rows: WardrobeItem[], now = new Date()): ExportFile {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exported_at: now.toISOString(),
    items: rows.map(toExportItem),
  };
}

export interface ImportPlan {
  toInsert: ExportItem[];
  skippedExisting: string[];
  skippedDuplicatePhoto: string[];
  invalid: { index: number; message: string }[];
}

/**
 * Exports made before Nehru jacket was dropped and kurtas got a long/short list still import:
 * a Nehru jacket becomes outerwear (the same layer slot, as migration 0007 does), and an old
 * free-text kurta type is cleared so the owner can pick long or short.
 */
export function upgradeLegacyCategory(category: string, subCategory: string | null): { category: string; subCategory: string | null } {
  if (category === "nehru_jacket") return { category: "outerwear", subCategory };
  if (category === "kurta" && subCategory !== null && !SUB_CATEGORIES.kurta!.includes(subCategory)) return { category, subCategory: null };
  return { category, subCategory };
}

/**
 * Decide what an import will do without touching the database.
 * Existing ids are never overwritten; photos already used by a live item are skipped.
 */
export function planImport(
  file: ExportFile,
  existingIds: ReadonlySet<string>,
  liveShas: ReadonlySet<string>,
): ImportPlan {
  const plan: ImportPlan = { toInsert: [], skippedExisting: [], skippedDuplicatePhoto: [], invalid: [] };
  const seenShas = new Set(liveShas);
  const seenIds = new Set(existingIds);
  file.items.forEach((item, index) => {
    // Re-validate the editable fields with the same rules as the UI.
    const legacy = upgradeLegacyCategory(item.category, item.sub_category);
    const fields = itemFieldsSchema.safeParse({
      name: item.name,
      category: legacy.category,
      sub_category: legacy.subCategory,
      occasion_bands: item.occasion_bands,
      visual_weight: item.visual_weight,
      craft_origin: item.craft_origin,
      tailoring_note: item.tailoring_note,
      wear_test_status: item.wear_test_status,
      garment_specs: item.garment_specs,
    });
    if (!fields.success) {
      plan.invalid.push({ index, message: fields.error.issues[0]?.message ?? "Invalid item" });
      return;
    }
    if (!item.original_image_path.includes(item.image_sha256)) {
      plan.invalid.push({ index, message: "Photo path does not match its hash" });
      return;
    }
    if (seenIds.has(item.id)) {
      plan.skippedExisting.push(item.id);
      return;
    }
    if (seenShas.has(item.image_sha256)) {
      plan.skippedDuplicatePhoto.push(item.id);
      return;
    }
    seenIds.add(item.id);
    seenShas.add(item.image_sha256);
    plan.toInsert.push({ ...item, category: legacy.category, sub_category: legacy.subCategory });
  });
  return plan;
}
