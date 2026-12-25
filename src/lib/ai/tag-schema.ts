// Single source of truth for the vision tagging contract. The app sends the
// JSON schema and prompt with each job; the worker stays model-agnostic.
import { z } from "zod";
import {
  CATEGORY_LABELS,
  DRAPES,
  OCCASION_BANDS,
  STRETCH_LEVELS,
  KURTA_LENGTH_HINT,
  SUB_CATEGORIES,
  VISUAL_WEIGHTS,
  WEIGHT_TIERS,
  type Category,
} from "@/lib/wardrobe/taxonomy";

export const CONFIDENCES = ["low", "medium", "high"] as const;

const nullableEnum = (values: readonly string[]) => ({ enum: [...values, null] });
const shortText = { type: ["string", "null"], maxLength: 40 };

export function tagJsonSchema(category: Category) {
  const subs = SUB_CATEGORIES[category];
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      sub_category: subs ? nullableEnum(subs) : shortText,
      visual_weight: nullableEnum(VISUAL_WEIGHTS),
      craft_origin: shortText,
      fabric_primary: shortText,
      weight_tier: nullableEnum(WEIGHT_TIERS),
      stretch: nullableEnum(STRETCH_LEVELS),
      drape: nullableEnum(DRAPES),
      occasion_bands: { type: "array", items: { enum: [...OCCASION_BANDS] }, maxItems: 3 },
      confidence: { enum: [...CONFIDENCES] },
    },
    required: [
      "sub_category",
      "visual_weight",
      "craft_origin",
      "fabric_primary",
      "weight_tier",
      "stretch",
      "drape",
      "occasion_bands",
      "confidence",
    ],
  } as const;
}

export function tagPrompt(category: Category, name: string): string {
  const subs = SUB_CATEGORIES[category];
  return [
    `You are tagging one garment photo for a personal wardrobe catalogue (Indian, Western and Indo-Western clothing).`,
    `The owner says this is a ${CATEGORY_LABELS[category].toLowerCase()} called "${name}".`,
    `Reply with JSON only, matching the schema. Use null for anything you cannot see clearly. Never guess hidden details.`,
    subs
      ? `sub_category: one of ${subs.join(", ")}, or null.${category === "kurta" ? ` ${KURTA_LENGTH_HINT[0]!.toUpperCase()}${KURTA_LENGTH_HINT.slice(1)}.` : ""}`
      : `sub_category: a short common style name in plain lower-case words (e.g. "oxford", "angrakha", "button down"), or null.`,
    `visual_weight: plain (solid colour), subtle_weave (texture or tone-on-tone), block_print (printed motifs), embroidery, or metallic_border (zari or metallic trim).`,
    `craft_origin: a recognisable textile or craft such as khadi, ikat, chanderi, bandhani, kalamkari, denim, linen, or null.`,
    `fabric_primary: the main fabric as one or two lowercase words, e.g. "cotton", "linen", "silk", "wool", "leather".`,
    `weight_tier, stretch and drape: judge only from what is visible (thick knit = heavy; crisp shirting = structured; flowing silk = fluid).`,
    `occasion_bands: up to 3 that genuinely suit it: daily_errand, work_smart, casual_hangout, festive_day, wedding_evening.`,
    `confidence: how sure you are overall.`,
  ].join("\n");
}

/** Small models sometimes write "null", "none" or "unknown" as text instead of a real null. */
const PLACEHOLDERS = new Set(["", "null", "none", "n/a", "na", "unknown", "not visible", "not applicable", "-"]);
const toNull = (s: string | null) => (s === null || PLACEHOLDERS.has(s.toLowerCase()) ? null : s);

const lowerText = z
  .string()
  .trim()
  .max(40)
  .nullable()
  .transform((s) => toNull(s)?.toLowerCase() ?? null);

export const tagResultSchema = z.object({
  sub_category: z.string().trim().max(60).nullable().transform(toNull),
  visual_weight: z.enum(VISUAL_WEIGHTS).nullable(),
  craft_origin: lowerText,
  fabric_primary: lowerText,
  weight_tier: z.enum(WEIGHT_TIERS).nullable(),
  stretch: z.enum(STRETCH_LEVELS).nullable(),
  drape: z.enum(DRAPES).nullable(),
  occasion_bands: z.array(z.enum(OCCASION_BANDS)).max(5).transform((v) => [...new Set(v)]),
  confidence: z.enum(CONFIDENCES),
});

export type TagResult = z.infer<typeof tagResultSchema>;
