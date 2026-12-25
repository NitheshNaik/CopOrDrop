import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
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
import type { AiSuggestions } from "../ai/suggestions";
import type { PaletteColor } from "../ai/colors";
import { CONTRAST_LEVELS, FACIAL_HAIR, FIT_PREFERENCES, UNDERTONES } from "../profile/vocab";
import { FIT_FEEDBACK, SLOTS, STYLE_WEIGHT_SOURCES, WEAR_OUTCOMES } from "../wear/vocab";
import { DISMISS_REASONS } from "../invest/vocab";
import type { ForecastSnapshot } from "../weather/types";
import type { StyleSignature } from "../engine/signature";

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
    colorsLab: jsonb("colors_lab").$type<PaletteColor[]>().notNull().default([]),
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
    /** Latest AI tag pass: what it filled and what it only proposed. */
    aiSuggestions: jsonb("ai_suggestions").$type<AiSuggestions>(),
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

export const AI_JOB_KINDS = ["cutout", "tag", "size_chart", "reference_tag"] as const;
export const AI_JOB_STATUSES = ["queued", "running", "succeeded", "failed"] as const;
export type AiJobKind = (typeof AI_JOB_KINDS)[number];
export type AiJobStatus = (typeof AI_JOB_STATUSES)[number];

export const aiJobKindEnum = pgEnum("ai_job_kind", AI_JOB_KINDS);
export const aiJobStatusEnum = pgEnum("ai_job_status", AI_JOB_STATUSES);

/** Durable job queue; the worker claims one row at a time (concurrency = 1). */
export const aiJobs = pgTable(
  "ai_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: aiJobKindEnum("kind").notNull(),
    status: aiJobStatusEnum("status").notNull().default("queued"),
    itemId: uuid("item_id").references(() => wardrobeItems.id, { onDelete: "cascade" }),
    /** Set for reference-board jobs (cut-out + signature) instead of itemId. */
    referenceId: uuid("reference_id").references(() => styleReferences.id, { onDelete: "cascade" }),
    imageSha256: text("image_sha256"),
    /** Model identifier; part of the memoization key. */
    model: text("model").notNull(),
    input: jsonb("input").$type<Record<string, unknown>>().notNull().default({}),
    result: jsonb("result").$type<Record<string, unknown>>(),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** When the app copied this result onto the item (null = not yet). */
    appliedAt: timestamp("applied_at", { withTimezone: true }),
  },
  (t) => [
    index("ai_jobs_queue_idx").on(t.status, t.createdAt),
    index("ai_jobs_item_idx").on(t.itemId, t.kind, t.createdAt),
    index("ai_jobs_reference_idx").on(t.referenceId, t.kind, t.createdAt),
    index("ai_jobs_memo_idx").on(t.kind, t.imageSha256, t.model, t.status),
  ],
);

export type AiJob = typeof aiJobs.$inferSelect;

// ── Slice 3: body profile, door logs, scoring weights, weather cache ─────────

export const fitPreferenceEnum = pgEnum("fit_preference", FIT_PREFERENCES);
export const undertoneEnum = pgEnum("skin_undertone", UNDERTONES);
export const contrastLevelEnum = pgEnum("contrast_level", CONTRAST_LEVELS);
export const facialHairEnum = pgEnum("facial_hair", FACIAL_HAIR);
export const wearOutcomeEnum = pgEnum("wear_outcome", WEAR_OUTCOMES);
export const fitFeedbackEnum = pgEnum("fit_feedback", FIT_FEEDBACK);
export const outfitSlotEnum = pgEnum("outfit_slot", SLOTS);
export const styleWeightSourceEnum = pgEnum("style_weight_source", STYLE_WEIGHT_SOURCES);
export const dismissReasonEnum = pgEnum("dismiss_reason", DISMISS_REASONS);

/** Single-user app: exactly one row, id = 1. All lengths in cm. */
export const bodyProfiles = pgTable("body_profiles", {
  id: integer("id").primaryKey().default(1),
  heightCm: real("height_cm"),
  chestCm: real("chest_cm"),
  waistCm: real("waist_cm"),
  hipSeatCm: real("hip_seat_cm"),
  shoulderWidthCm: real("shoulder_width_cm"),
  inseamCm: real("inseam_cm"),
  neckCm: real("neck_cm"),
  armLengthCm: real("arm_length_cm"),
  hairstyle: text("hairstyle"),
  facialHair: facialHairEnum("facial_hair"),
  skinUndertone: undertoneEnum("skin_undertone").notNull().default("not_sure"),
  contrastLevel: contrastLevelEnum("contrast_level"),
  fitPreference: fitPreferenceEnum("fit_preference").notNull().default("relaxed"),
  homeCity: text("home_city"),
  /** Rounded to 2 decimals (~1 km) before storing or sending anywhere. */
  homeLat: doublePrecision("home_lat"),
  homeLon: doublePrecision("home_lon"),
  measuredAt: timestamp("measured_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("body_profiles_single_row", sql`${t.id} = 1`)]);

export type BodyProfile = typeof bodyProfiles.$inferSelect;

/** One door check: what was actually worn and how it went. */
export const wearLogs = pgTable(
  "wear_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wornOn: timestamp("worn_on", { withTimezone: true }).notNull().defaultNow(),
    occasion: occasionBandEnum("occasion"),
    outcome: wearOutcomeEnum("outcome").notNull(),
    weatherIgnored: boolean("weather_ignored").notNull().default(false),
    /** Relative to the media root, e.g. "wear/<sha256>.jpg"; EXIF stripped. */
    mirrorPhotoPath: text("mirror_photo_path"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("wear_logs_worn_on_idx").on(t.wornOn)],
);

export const wearLogItems = pgTable(
  "wear_log_items",
  {
    wearLogId: uuid("wear_log_id")
      .notNull()
      .references(() => wearLogs.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => wardrobeItems.id, { onDelete: "cascade" }),
    slot: outfitSlotEnum("slot").notNull(),
    /** The suggested piece that was swapped out at the door (not worn). */
    rejected: boolean("rejected").notNull().default(false),
    fitFeedback: fitFeedbackEnum("fit_feedback"),
  },
  (t) => [primaryKey({ columns: [t.wearLogId, t.itemId] }), index("wear_log_items_item_idx").on(t.itemId)],
);

export type WearLog = typeof wearLogs.$inferSelect;
export type WearLogItem = typeof wearLogItems.$inferSelect;

/** Scoring weights. Rows exist only for overrides; code holds the defaults. */
export const styleWeights = pgTable("style_weights", {
  key: text("key").primaryKey(),
  value: real("value").notNull(),
  source: styleWeightSourceEnum("source").notNull().default("user"),
  note: text("note"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Last good forecast per rounded location: 30-minute cache and offline fallback. */
export const weatherSnapshots = pgTable("weather_snapshots", {
  locationKey: text("location_key").primaryKey(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
  forecast: jsonb("forecast").$type<ForecastSnapshot>().notNull(),
});

/**
 * Invest Next suggestions the user has hidden: a staple ("staple:white_sneakers") or an
 * alteration ("dye:<itemId>", "tailor:<itemId>"). Never touches wardrobe items.
 */
export const gapDismissals = pgTable("gap_dismissals", {
  key: text("key").primaryKey(),
  reason: dismissReasonEnum("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type GapDismissal = typeof gapDismissals.$inferSelect;

/**
 * Reference board: inspiration outfit photos. Originals are re-encoded without EXIF.
 * The signature is AI-suggested until the user edits it (signature_confirmed), after
 * which re-runs never overwrite it.
 */
export const styleReferences = pgTable(
  "style_references",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    imagePath: text("image_path").notNull(),
    cutoutPath: text("cutout_path"),
    sha256: text("sha256").notNull(),
    label: text("label").notNull(),
    occasionTag: occasionBandEnum("occasion_tag"),
    /** 0 muted, 1 normal, 1.5 favourite. */
    weight: real("weight").notNull().default(1),
    signature: jsonb("signature_json").$type<StyleSignature>(),
    palette: jsonb("palette").$type<PaletteColor[]>().notNull().default([]),
    signatureConfirmed: boolean("signature_confirmed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("style_references_sha_idx").on(t.sha256),
    check("style_references_weight", sql`${t.weight} in (0, 1, 1.5)`),
  ],
);

export type StyleReference = typeof styleReferences.$inferSelect;

/**
 * A/B taste swipes. Refs are "look:<top>|<bottom>|<shoes>" or "ref:<uuid>"; features are
 * stored as computed at swipe time (feature_version) so later feature changes can't corrupt them.
 */
export const tasteSwipes = pgTable(
  "taste_swipes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    winnerRef: text("winner_ref").notNull(),
    loserRef: text("loser_ref").notNull(),
    winnerFeatures: real("winner_features").array().notNull(),
    loserFeatures: real("loser_features").array().notNull(),
    featureVersion: integer("feature_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("taste_swipes_created_idx").on(t.createdAt)],
);

export type TasteSwipe = typeof tasteSwipes.$inferSelect;
