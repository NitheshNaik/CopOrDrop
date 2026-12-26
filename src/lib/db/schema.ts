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
  PHOTO_MODES,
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
import type { CandidateEvaluation } from "../engine/candidate";
import { COUNCIL_PROVIDERS, COUNCIL_VERDICTS } from "../council/vocab";

export const categoryEnum = pgEnum("garment_category", CATEGORIES);
export const occasionBandEnum = pgEnum("occasion_band", OCCASION_BANDS);
export const visualWeightEnum = pgEnum("visual_weight", VISUAL_WEIGHTS);
export const wearTestStatusEnum = pgEnum("wear_test_status", WEAR_TEST_STATUSES);
export const photoModeEnum = pgEnum("photo_mode", PHOTO_MODES);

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
    /** "original": the photo was already cropped, so no cut-out is made and colours come from it. */
    photoMode: photoModeEnum("photo_mode").notNull().default("cutout"),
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
    /** Set for pre-purchase checks: the garment isn't in the closet yet. */
    candidateId: uuid("candidate_id").references(() => candidateChecks.id, { onDelete: "cascade" }),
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
    index("ai_jobs_candidate_idx").on(t.candidateId, t.kind, t.createdAt),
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

/* ----------------------- Slice 6: pre-purchase check ----------------------- */

export const CANDIDATE_STATUSES = ["evaluating", "promoted", "passed"] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];
export const candidateStatusEnum = pgEnum("candidate_status", CANDIDATE_STATUSES);
export const councilProviderEnum = pgEnum("council_provider", COUNCIL_PROVIDERS);
export const councilVerdictEnum = pgEnum("council_verdict", COUNCIL_VERDICTS);

export interface CouncilChoice {
  /** "consensus" follows the merged verdict; "pick" follows one reply. */
  mode: "consensus" | "best_of" | "pick";
  reviewId: string | null;
  verdict: (typeof COUNCIL_VERDICTS)[number] | null;
  chosenAt: string;
}

/**
 * A garment being considered for purchase. Mirrors the wardrobe item fields so the same
 * tagging rules apply, but it lives apart: evaluating it never touches wardrobe_items or wear_logs.
 */
export const candidateChecks = pgTable(
  "candidate_checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    category: categoryEnum("category").notNull(),
    subCategory: text("sub_category"),
    occasionBands: occasionBandEnum("occasion_bands").array().notNull().default(sql`'{}'`),
    visualWeight: visualWeightEnum("visual_weight"),
    craftOrigin: text("craft_origin"),
    colorsLab: jsonb("colors_lab").$type<PaletteColor[]>().notNull().default([]),
    /** Re-encoded without EXIF: candidates/<sha>.jpg, or .png when the upload is transparent. */
    imagePath: text("image_path").notNull(),
    cutoutPath: text("cutout_path"),
    /** "original": the photo is shown and read as uploaded, so there is no cut-out. */
    photoMode: photoModeEnum("photo_mode").notNull().default("cutout"),
    imageSha256: text("image_sha256").notNull(),
    garmentSpecs: jsonb("garment_specs").$type<GarmentSpecs>().notNull(),
    userConfirmedFields: text("user_confirmed_fields").array().notNull().default(sql`'{}'`),
    aiSuggestions: jsonb("ai_suggestions").$type<AiSuggestions>(),
    priceInr: integer("price_inr"),
    /** Shop page, http(s) only. Never part of a council packet. */
    productUrl: text("product_url"),
    status: candidateStatusEnum("status").notNull().default("evaluating"),
    /** Evaluation as it stood when the decision was made. */
    result: jsonb("result").$type<CandidateEvaluation>(),
    councilChoice: jsonb("council_choice").$type<CouncilChoice>(),
    promotedItemId: uuid("promoted_item_id").references(() => wardrobeItems.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One open check per photo; a passed photo can be checked again later.
    uniqueIndex("candidate_checks_open_sha_idx").on(t.imageSha256).where(sql`${t.status} = 'evaluating'`),
    index("candidate_checks_created_idx").on(t.createdAt),
    check("candidate_checks_price", sql`${t.priceInr} is null or ${t.priceInr} between 0 and 10000000`),
  ],
);

export type CandidateCheck = typeof candidateChecks.$inferSelect;

/** One pasted reply per provider per check; pasting again replaces it. */
export const councilReviews = pgTable(
  "council_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    candidateCheckId: uuid("candidate_check_id")
      .notNull()
      .references(() => candidateChecks.id, { onDelete: "cascade" }),
    provider: councilProviderEnum("provider").notNull(),
    rawText: text("raw_text").notNull(),
    /** json | keywords | none: how the verdict was read; "user" once confirmed by hand. */
    parseMethod: text("parse_method").notNull(),
    verdict: councilVerdictEnum("verdict"),
    verdictConfirmed: boolean("verdict_confirmed").notNull().default(false),
    confidence: integer("confidence"),
    pros: text("pros").array().notNull().default(sql`'{}'`),
    risks: text("risks").array().notNull().default(sql`'{}'`),
    swapSuggestion: text("swap_suggestion"),
    notes: jsonb("notes").$type<{ drape?: string | null; fabric?: string | null; cultural_fit?: string | null }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("council_reviews_check_provider_idx").on(t.candidateCheckId, t.provider)],
);

export type CouncilReview = typeof councilReviews.$inferSelect;

/**
 * Council insights promoted into scoring after review; never applied without the user confirming.
 *
 * Scoped rules (the only kind created now) change one weight by (after − before) only for looks
 * that contain the scope category and/or are for the scope occasion: one garment's critique
 * never rewrites scoring for the whole closet. Undo just marks them reverted.
 * Older unscoped rules changed the global style_weights row; undoing one restores it.
 */
export const councilRules = pgTable("council_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  candidateCheckId: uuid("candidate_check_id").references(() => candidateChecks.id, { onDelete: "set null" }),
  insight: text("insight").notNull(),
  weightKey: text("weight_key").notNull(),
  before: real("before").notNull(),
  after: real("after").notNull(),
  scoped: boolean("scoped").notNull().default(false),
  scopeCategory: categoryEnum("scope_category"),
  scopeOccasion: occasionBandEnum("scope_occasion"),
  /** The style_weights row as it was (null = no override, the default applied). */
  previousSource: styleWeightSourceEnum("previous_source"),
  previousNote: text("previous_note"),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
  revertedAt: timestamp("reverted_at", { withTimezone: true }),
});

export type CouncilRule = typeof councilRules.$inferSelect;
