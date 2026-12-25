// Readable style features shared by closet outfits and reference photos, so one taste
// model can learn from swipes on either. Every feature is roughly in [0, 1] and has a name.
import type { Category, VisualWeight } from "@/lib/wardrobe/taxonomy";
import type { Slot } from "@/lib/wear/vocab";
import { chroma, hue, isNeutral, type Lab } from "./color";
import { formality, STATEMENT_WEIGHTS } from "./slots";

/** Bump when features change: swipes recorded under another version are ignored. */
export const FEATURE_VERSION = 1;

export interface StylePiece {
  slot: Slot;
  category: Category;
  subCategory: string | null;
  lab: Lab | null;
  visualWeight: VisualWeight | null;
  craftOrigin?: string | null;
  name?: string;
}

export const FEATURES = [
  { key: "neutral_share", more: "mostly neutral palettes", less: "more colour" },
  { key: "contrast", more: "strong light–dark contrast", less: "soft, low contrast" },
  { key: "lightness", more: "light, bright looks", less: "darker looks" },
  { key: "colour_strength", more: "saturated colour", less: "muted colour" },
  { key: "tonal", more: "tonal colour stories", less: "mixed colour families" },
  { key: "complementary", more: "complementary contrasts", less: "avoiding opposite colours" },
  { key: "warm", more: "warm colours", less: "cool colours" },
  { key: "statement", more: "prints and embroidery", less: "plain pieces" },
  { key: "indian", more: "Indian silhouettes", less: "fewer Indian silhouettes" },
  { key: "western", more: "Western basics", less: "fewer Western basics" },
  { key: "fusion", more: "Indo-Western mixing", less: "keeping Indian and Western separate" },
  { key: "layered", more: "layering", less: "single-layer looks" },
  { key: "formality", more: "dressier looks", less: "casual looks" },
  { key: "drape", more: "a dupatta or stole", less: "no dupatta" },
  { key: "dark_bottom", more: "dark bottoms", less: "light bottoms" },
  { key: "monochrome", more: "head-to-toe single colour", less: "varied colours" },
] as const;

export type FeatureKey = (typeof FEATURES)[number]["key"];
export const FEATURE_COUNT = FEATURES.length;

const MAIN: ReadonlySet<Slot> = new Set(["top", "layer", "drape", "bottom"]);
const INDIAN_CATS: ReadonlySet<Category> = new Set(["kurta", "ethnic_bottom", "dupatta", "nehru_jacket"]);
const WESTERN_CATS: ReadonlySet<Category> = new Set(["shirt", "tshirt", "pants", "shorts", "outerwear"]);

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};
const dist = (a: Lab, b: Lab) => Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function styleFeatures(pieces: StylePiece[]): number[] {
  const main = pieces.filter((p) => MAIN.has(p.slot) && p.lab);
  const labs = main.map((p) => p.lab!);
  const chromatic = labs.filter((l) => !isNeutral(l));
  const top = main.find((p) => p.slot === "top")?.lab ?? main.find((p) => p.slot === "layer")?.lab ?? null;
  const bottom = main.find((p) => p.slot === "bottom")?.lab ?? null;

  let maxGap = 0;
  for (let i = 0; i < chromatic.length; i++) {
    for (let j = i + 1; j < chromatic.length; j++) maxGap = Math.max(maxGap, hueGap(hue(chromatic[i]!), hue(chromatic[j]!)));
  }
  let maxDist = 0;
  for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) maxDist = Math.max(maxDist, dist(labs[i]!, labs[j]!));

  const clothes = pieces.filter((p) => p.slot !== "shoes" && p.slot !== "socks" && p.slot !== "hat");
  const shoes = pieces.find((p) => p.slot === "shoes");
  const indianShoe = shoes ? /\b(jutti|mojari|kolhapuri)\b/i.test(`${shoes.craftOrigin ?? ""} ${shoes.name ?? ""}`) : false;
  const indianCount = clothes.filter((p) => INDIAN_CATS.has(p.category)).length + (indianShoe ? 1 : 0);
  const westernCount = clothes.filter((p) => WESTERN_CATS.has(p.category)).length;
  const counted = clothes.length + (shoes ? 1 : 0);
  const formal = pieces
    .map((p) => formality({ category: p.category, subCategory: p.subCategory, craftOrigin: p.craftOrigin ?? null, name: p.name }))
    .filter((f): f is number => f !== null);

  const values: Record<FeatureKey, number> = {
    neutral_share: labs.length ? (labs.length - chromatic.length) / labs.length : 0.5,
    contrast: top && bottom ? clamp01(Math.abs(top.l - bottom.l) / 80) : 0,
    lightness: labs.length ? clamp01(labs.reduce((s, l) => s + l.l, 0) / labs.length / 100) : 0.5,
    colour_strength: labs.length ? clamp01(labs.reduce((s, l) => s + chroma(l), 0) / labs.length / 60) : 0,
    tonal: chromatic.length >= 2 && maxGap <= 30 ? 1 : 0,
    complementary: maxGap >= 150 ? 1 : 0,
    warm: chromatic.length ? chromatic.filter((l) => hue(l) >= 20 && hue(l) <= 110).length / chromatic.length : 0.5,
    statement: clamp01(pieces.filter((p) => p.visualWeight && STATEMENT_WEIGHTS.has(p.visualWeight)).length / 2),
    indian: counted ? indianCount / counted : 0,
    western: counted ? westernCount / counted : 0,
    fusion: indianCount > 0 && westernCount > 0 ? 1 : 0,
    layered: pieces.some((p) => p.slot === "layer") ? 1 : 0,
    formality: formal.length ? clamp01(formal.reduce((a, b) => a + b, 0) / formal.length / 3) : 0.5,
    drape: pieces.some((p) => p.slot === "drape") ? 1 : 0,
    dark_bottom: bottom ? (bottom.l < 35 ? 1 : 0) : 0,
    monochrome: labs.length >= 2 && maxDist < 20 ? 1 : 0,
  };
  return FEATURES.map((f) => round3(values[f.key]));
}

/** Closet pieces → StylePieces (dominant colour). */
export function piecesFromItems(
  items: { slot: Slot | null; category: Category; subCategory: string | null; colors: { role: string; lab: Lab }[]; visualWeight: VisualWeight | null; craftOrigin: string | null; name: string }[],
): StylePiece[] {
  return items
    .filter((i) => i.slot)
    .map((i) => ({
      slot: i.slot!,
      category: i.category,
      subCategory: i.subCategory,
      lab: i.colors.find((c) => c.role === "dominant")?.lab ?? i.colors[0]?.lab ?? null,
      visualWeight: i.visualWeight,
      craftOrigin: i.craftOrigin,
      name: i.name,
    }));
}
