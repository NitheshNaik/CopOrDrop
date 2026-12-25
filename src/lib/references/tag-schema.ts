// Vision contract for reference photos: the model names garments, colours and vibes from fixed
// lists; code turns colour names into CIELAB (snapped to the photo's real palette).
import { converter } from "culori";
import { z } from "zod";
import type { PaletteColor } from "@/lib/ai/colors";
import type { SignaturePiece, StyleSignature } from "@/lib/engine/signature";
import { slotFor } from "@/lib/engine/slots";
import { CATEGORIES, KURTA_LENGTH_HINT, OCCASION_BANDS, SUB_CATEGORIES, VISUAL_WEIGHTS, type Category } from "@/lib/wardrobe/taxonomy";
import { COLOR_NAME_LIST, COLOR_NAMES, VIBES, type ColorName } from "./vocab";

const toLab = converter("lab65");

/** Garments a reference can contain: everything with an outfit slot. */
export const REFERENCE_CATEGORIES = CATEGORIES.filter((c) => slotFor(c) !== null) as Category[];
const SUBS = [...new Set(Object.values(SUB_CATEGORIES).flat())] as string[];

export const MAX_GARMENTS = 7;

export function referenceJsonSchema() {
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      garments: {
        type: "array",
        minItems: 1,
        maxItems: MAX_GARMENTS,
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            category: { enum: REFERENCE_CATEGORIES },
            sub_category: { enum: [...SUBS, null] },
            color: { enum: COLOR_NAME_LIST },
            visual_weight: { enum: [...VISUAL_WEIGHTS] },
          },
          required: ["category", "sub_category", "color", "visual_weight"],
        },
      },
      vibes: { type: "array", minItems: 2, maxItems: 4, uniqueItems: true, items: { enum: [...VIBES] } },
      occasion: { enum: [...OCCASION_BANDS, null] },
    },
    required: ["garments", "vibes", "occasion"],
  } as const;
}

export function referencePrompt(): string {
  return [
    "This is an inspiration photo of an outfit someone is wearing, for a personal wardrobe app (Indian, Western and Indo-Western clothing).",
    "Reply with JSON only, matching the schema.",
    "garments: every garment the person is wearing that you can clearly see. Ignore the background, jewellery, bags and watches.",
    `  category: one of ${REFERENCE_CATEGORIES.join(", ")}. A kurta is a tunic; a sleeveless band-collar vest or any jacket counts as outerwear; dupatta covers stoles worn with a kurta; ethnic_bottom covers pyjama, palazzo and dhoti.`,
    `  sub_category: only for pants (${SUB_CATEGORIES.pants!.join(", ")}; denim is jeans), kurta (${KURTA_LENGTH_HINT}), shoes (${SUB_CATEGORIES.shoes!.join(", ")}) or ethnic_bottom (${SUB_CATEGORIES.ethnic_bottom!.join(", ")}); otherwise null.`,
    "  color: the closest name from the list for the garment's main colour.",
    "  visual_weight: plain (solid), subtle_weave (texture or tone-on-tone), block_print (printed motifs), embroidery, or metallic_border (zari or metallic trim).",
    "vibes: 2 to 4 words from the list that describe the overall look.",
    "occasion: the one occasion it suits best (daily_errand, work_smart, casual_hangout, festive_day, wedding_evening), or null if unclear.",
  ].join("\n");
}

export const referenceResultSchema = z.object({
  garments: z
    .array(
      z.object({
        category: z.enum(REFERENCE_CATEGORIES as [Category, ...Category[]]),
        sub_category: z.string().nullable(),
        color: z.enum(COLOR_NAME_LIST as [ColorName, ...ColorName[]]),
        visual_weight: z.enum(VISUAL_WEIGHTS),
      }),
    )
    .min(1)
    .max(MAX_GARMENTS),
  vibes: z.array(z.enum(VIBES)).min(1).max(4),
  occasion: z.enum(OCCASION_BANDS).nullable(),
});
export type ReferenceResult = z.infer<typeof referenceResultSchema>;

/** Garment colours within this CIE76 distance of a photo colour take the photo's real shade. */
export const SNAP_DELTA_E = 22;
const r1 = (n: number) => Math.round(n * 10) / 10;
const dist = (a: { l: number; a: number; b: number }, b: { l: number; a: number; b: number }) => Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);

export function namedLab(name: ColorName) {
  const lab = toLab(COLOR_NAMES[name])!;
  return { l: r1(lab.l), a: r1(lab.a), b: r1(lab.b) };
}

/** Model answer (or the user's edit) → signature. One piece per slot: the first one named wins. */
export function buildSignature(result: ReferenceResult, palette: PaletteColor[]): StyleSignature {
  const pieces: SignaturePiece[] = [];
  const used = new Set<string>();
  for (const g of result.garments) {
    const slot = slotFor(g.category);
    if (!slot || used.has(slot)) continue;
    used.add(slot);
    const named = namedLab(g.color);
    const near = palette
      .map((p) => ({ p, d: dist(p.lab, named) }))
      .filter((x) => x.d <= SNAP_DELTA_E)
      .sort((a, b) => a.d - b.d)[0];
    const subs = SUB_CATEGORIES[g.category];
    pieces.push({
      slot,
      category: g.category,
      subCategory: subs && g.sub_category && subs.includes(g.sub_category) ? g.sub_category : null,
      colorName: g.color,
      lab: near ? near.p.lab : named,
      hex: near ? near.p.hex : COLOR_NAMES[g.color],
      visualWeight: g.visual_weight,
    });
  }
  return { pieces, vibes: [...new Set(result.vibes)], occasion: result.occasion };
}
