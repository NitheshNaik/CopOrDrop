import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  CATEGORIES,
  OCCASION_BANDS,
  VISUAL_WEIGHTS,
  WEAR_TEST_STATUSES,
} from "../wardrobe/taxonomy";
import type { GarmentSpecs } from "../wardrobe/validation";

export const categoryEnum = pgEnum("garment_category", CATEGORIES);
export const occasionBandEnum = pgEnum("occasion_band", OCCASION_BANDS);
export const visualWeightEnum = pgEnum("visual_weight", VISUAL_WEIGHTS);
export const wearTestStatusEnum = pgEnum("wear_test_status", WEAR_TEST_STATUSES);

export const wardrobeItems = pgTable(
  "wardrobe_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    category: categoryEnum("category").notNull(),
    subCategory: text("sub_category"),
    occasionBands: occasionBandEnum("occasion_bands").array().notNull().default(sql`'{}'`),
    visualWeight: visualWeightEnum("visual_weight"),
    craftOrigin: text("craft_origin"),
    /** CIELAB swatches; filled by the Slice 2 vision pipeline. */
    colorsLab: jsonb("colors_lab").$type<unknown[]>().notNull().default([]),
    /** Paths are relative to the media root, e.g. "originals/<sha256>.jpg". */
    originalImagePath: text("original_image_path").notNull(),
    cutoutImagePath: text("cutout_image_path"),
    imageSha256: text("image_sha256").notNull(),
    wearCount: integer("wear_count").notNull().default(0),
    lastWornAt: timestamp("last_worn_at", { withTimezone: true }),
    tailoringNote: text("tailoring_note"),
    wearTestStatus: wearTestStatusEnum("wear_test_status").notNull().default("core_staple"),
    userConfirmedTags: boolean("user_confirmed_tags").notNull().default(false),
    /** Field paths the user has set; AI pipelines must never overwrite these. */
    userConfirmedFields: text("user_confirmed_fields").array().notNull().default(sql`'{}'`),
    garmentSpecs: jsonb("garment_specs").$type<GarmentSpecs>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    // One live item per photo; a deleted item's photo may be reused.
    uniqueIndex("wardrobe_items_live_sha_idx").on(t.imageSha256).where(sql`${t.deletedAt} is null`),
    index("wardrobe_items_category_idx").on(t.category),
    index("wardrobe_items_created_idx").on(t.createdAt),
  ],
);

export type WardrobeItem = typeof wardrobeItems.$inferSelect;
export type NewWardrobeItem = typeof wardrobeItems.$inferInsert;
