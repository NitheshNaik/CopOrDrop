import { z } from "zod";
import { computeFitConfidence } from "./fit-confidence";
import { measurementKeys } from "./measurements";
import {
  CATEGORIES,
  DRAPES,
  FIT_CONFIDENCES,
  OCCASION_BANDS,
  SHRINKAGE_RISKS,
  SIZE_SYSTEMS,
  STRETCH_LEVELS,
  SUB_CATEGORIES,
  VISUAL_WEIGHTS,
  WEAR_TEST_STATUSES,
  WEIGHT_TIERS,
  type Category,
} from "./taxonomy";
import { MAX_LENGTH_CM } from "./units";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const fabricSchema = z
  .object({
    primary: optionalText(60),
    blend_notes: optionalText(200),
    weight_tier: z.enum(WEIGHT_TIERS).nullish().transform((v) => v ?? null),
    stretch: z.enum(STRETCH_LEVELS).nullish().transform((v) => v ?? null),
    drape: z.enum(DRAPES).nullish().transform((v) => v ?? null),
    shrinkage_risk: z.enum(SHRINKAGE_RISKS).nullish().transform((v) => v ?? null),
  })
  .strict();

export const sizeSchema = z
  .object({
    system: z.enum(SIZE_SYSTEMS),
    value: z.number().positive().max(60),
  })
  .strict();

export const garmentSpecsSchema = z
  .object({
    measurements_cm: z.record(z.string(), z.number().positive().max(MAX_LENGTH_CM)).default({}),
    size: sizeSchema.nullish().transform((v) => v ?? null),
    fabric: fabricSchema.default({
      primary: null,
      blend_notes: null,
      weight_tier: null,
      stretch: null,
      drape: null,
      shrinkage_risk: null,
    }),
    fit_confidence: z.enum(FIT_CONFIDENCES).nullish().transform((v) => v ?? null),
  })
  .strict();

export type GarmentSpecs = z.infer<typeof garmentSpecsSchema>;
export type Fabric = z.infer<typeof fabricSchema>;

/** Fields a user can set on an item (photo handled separately). */
export const itemFieldsSchema = z
  .object({
    name: z.string().trim().min(1, "Give it a name").max(120, "Keep the name under 120 characters"),
    category: z.enum(CATEGORIES, { error: "Choose a category" }),
    sub_category: optionalText(60),
    occasion_bands: z
      .array(z.enum(OCCASION_BANDS))
      .default([])
      .transform((v) => [...new Set(v)]),
    visual_weight: z.enum(VISUAL_WEIGHTS).nullish().transform((v) => v ?? null),
    craft_origin: optionalText(60),
    tailoring_note: optionalText(1000),
    wear_test_status: z.enum(WEAR_TEST_STATUSES).default("core_staple"),
    garment_specs: garmentSpecsSchema.default({
      measurements_cm: {},
      size: null,
      fabric: { primary: null, blend_notes: null, weight_tier: null, stretch: null, drape: null, shrinkage_risk: null },
      fit_confidence: null,
    }),
  })
  .strict()
  .superRefine((item, ctx) => checkCategoryRules(item.category, item.sub_category, item.garment_specs, ctx));

export type ItemFields = z.infer<typeof itemFieldsSchema>;

function checkCategoryRules(
  category: Category,
  subCategory: string | null,
  specs: GarmentSpecs,
  ctx: z.RefinementCtx,
) {
  const allowedSubs = SUB_CATEGORIES[category];
  if (subCategory && allowedSubs && !allowedSubs.includes(subCategory)) {
    ctx.addIssue({ code: "custom", path: ["sub_category"], message: "Not a valid type for this category" });
  }
  const allowedKeys = new Set(measurementKeys(category));
  for (const key of Object.keys(specs.measurements_cm)) {
    if (!allowedKeys.has(key)) {
      ctx.addIssue({
        code: "custom",
        path: ["garment_specs", "measurements_cm", key],
        message: `“${key}” is not a measurement for this category`,
      });
    }
  }
  if (specs.size && category !== "shoes") {
    ctx.addIssue({ code: "custom", path: ["garment_specs", "size"], message: "Only shoes have a size" });
  }
}

/** Overwrite any client-sent fit_confidence with the deterministic value. */
export function withFitConfidence(category: Category, specs: GarmentSpecs): GarmentSpecs {
  return {
    ...specs,
    fit_confidence: computeFitConfidence({
      category,
      measurements_cm: specs.measurements_cm,
      stretch: specs.fabric.stretch,
      drape: specs.fabric.drape,
      hasSize: Boolean(specs.size),
    }),
  };
}

/**
 * Field paths the user has explicitly set (non-empty). These are recorded in
 * user_confirmed_fields so later AI passes can only suggest, never overwrite.
 */
export function confirmedFieldPaths(fields: ItemFields): string[] {
  const paths: string[] = ["name", "category"];
  if (fields.sub_category) paths.push("sub_category");
  if (fields.occasion_bands.length) paths.push("occasion_bands");
  if (fields.visual_weight) paths.push("visual_weight");
  if (fields.craft_origin) paths.push("craft_origin");
  if (fields.tailoring_note) paths.push("tailoring_note");
  paths.push("wear_test_status");
  for (const key of Object.keys(fields.garment_specs.measurements_cm)) {
    paths.push(`garment_specs.measurements_cm.${key}`);
  }
  if (fields.garment_specs.size) paths.push("garment_specs.size");
  for (const [key, value] of Object.entries(fields.garment_specs.fabric)) {
    if (value) paths.push(`garment_specs.fabric.${key}`);
  }
  return paths.sort();
}

/** Merge previously confirmed paths with newly confirmed ones (confirmation is never revoked by an edit). */
export function mergeConfirmed(previous: readonly string[], next: readonly string[]): string[] {
  return [...new Set([...previous, ...next])].sort();
}

/** Turn a ZodError into { "field.path": "message" } for inline form errors. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    out[key] ??= issue.message;
  }
  return out;
}
