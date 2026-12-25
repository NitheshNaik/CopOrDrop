import { z } from "zod";
import { OCCASION_BANDS, VISUAL_WEIGHTS, type Category } from "@/lib/wardrobe/taxonomy";
import { slotFor } from "@/lib/engine/slots";
import { REFERENCE_CATEGORIES, MAX_GARMENTS } from "./tag-schema";
import { COLOR_NAME_LIST, VIBES, type ColorName } from "./vocab";

const weight = z.union([z.literal(0), z.literal(1), z.literal(1.5)], { error: "Choose muted, normal or favourite" });
const label = z.string().trim().min(1, "Give it a short name").max(80, "Keep the name under 80 characters");
const occasion = z.enum(OCCASION_BANDS).nullable();

/** Sent alongside the photo on upload. */
export const referenceMetaSchema = z.strictObject({
  label,
  occasion_tag: occasion.default(null),
  weight: weight.default(1),
});
export type ReferenceMeta = z.infer<typeof referenceMetaSchema>;

const garment = z.strictObject({
  category: z.enum(REFERENCE_CATEGORIES as [Category, ...Category[]]),
  sub_category: z.string().trim().max(40).nullable(),
  color: z.enum(COLOR_NAME_LIST as [ColorName, ...ColorName[]]),
  visual_weight: z.enum(VISUAL_WEIGHTS),
});

export const signatureEditSchema = z
  .strictObject({
    garments: z.array(garment).min(1, "Keep at least one garment").max(MAX_GARMENTS),
    vibes: z.array(z.enum(VIBES)).max(4, "Pick up to 4 vibes"),
  })
  .refine((s) => new Set(s.garments.map((g) => slotFor(g.category))).size === s.garments.length, {
    message: "One garment per slot: e.g. a single top and a single bottom",
    path: ["garments"],
  });

export const referencePatchSchema = z
  .strictObject({
    label: label.optional(),
    occasion_tag: occasion.optional(),
    weight: weight.optional(),
    signature: signatureEditSchema.optional(),
  })
  .refine((p) => Object.keys(p).length > 0, "Nothing to change");
export type ReferencePatch = z.infer<typeof referencePatchSchema>;
