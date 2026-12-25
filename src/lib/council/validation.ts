import { z } from "zod";
import { CATEGORIES, OCCASION_BANDS } from "@/lib/wardrobe/taxonomy";
import { STYLE_WEIGHT_KEYS } from "@/lib/wear/vocab";
import { COUNCIL_PROVIDERS, COUNCIL_VERDICTS, MAX_REPLY_CHARS } from "./vocab";

const uuid = z.uuid({ error: "Unknown check" });

export const exportSchema = z.strictObject({ candidate_id: uuid, include_measurements: z.boolean().default(false) });

export const reviewSchema = z.strictObject({
  candidate_id: uuid,
  provider: z.enum(COUNCIL_PROVIDERS, { error: "Choose Claude, Gemini or ChatGPT" }),
  text: z.string().trim().min(20, "Paste the whole reply").max(MAX_REPLY_CHARS, "That reply is too long (20,000 characters max)"),
});

export const confirmSchema = z.strictObject({ verdict: z.enum(COUNCIL_VERDICTS, { error: "Choose buy, skip or tailor instead" }) });

export const choiceSchema = z
  .strictObject({ candidate_id: uuid, mode: z.enum(["consensus", "best_of", "pick"]), review_id: z.uuid().nullable().default(null) })
  .refine((c) => c.mode !== "pick" || c.review_id, { message: "Choose which reply to follow", path: ["review_id"] });

/** Small, reviewable nudges only. */
export const RULE_DELTAS = [-0.1, -0.05, 0.05, 0.1] as const;

export const ruleSchema = z.strictObject({
  candidate_id: uuid.nullable().default(null),
  insight: z.string().trim().min(3, "Say what the insight is").max(300),
  weight_key: z.enum(STYLE_WEIGHT_KEYS, { error: "Choose what it should change" }),
  delta: z.number().refine((d) => (RULE_DELTAS as readonly number[]).includes(d), "Choose a small change: ±0.05 or ±0.1"),
  scope_category: z.enum(CATEGORIES).nullable().default(null),
  scope_occasion: z.enum(OCCASION_BANDS).nullable().default(null),
}).refine((r) => r.scope_category || r.scope_occasion, {
  message: "Choose which looks it applies to: a kind of garment, an occasion, or both",
  path: ["scope_category"],
});
