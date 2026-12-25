import type { Category, OccasionBand } from "@/lib/wardrobe/taxonomy";
import { STYLE_WEIGHT_KEYS, type StyleWeightKey } from "@/lib/wear/vocab";

export type Weights = Record<StyleWeightKey, number>;

export const DEFAULT_WEIGHTS: Weights = {
  color: 0.25,
  weather: 0.2,
  fit: 0.15,
  proof: 0.25,
  freshness: 0.15,
  // Learned taste fades in with swipes (see taste.ts); scaled by its strength.
  taste: 0.15,
  // "Inspired by" a reference: at full (favourite) weight this is about 20% of the score.
  inspiration: 0.25,
};

/** A council rule that changes one weight only inside its scope (see council_rules). */
export interface ScopedRule {
  key: StyleWeightKey;
  delta: number;
  category: Category | null;
  occasion: OccasionBand | null;
}

/**
 * Weights for one look: the base weights plus every scoped rule whose scope matches.
 * A rule with no scope at all matches nothing: rules are never global.
 */
export function weightsFor(base: Weights, rules: readonly ScopedRule[], look: { occasion: OccasionBand; categories: ReadonlySet<Category> }): Weights {
  if (!rules.length) return base;
  const w = { ...base };
  for (const r of rules) {
    if (!r.category && !r.occasion) continue;
    if (r.category && !look.categories.has(r.category)) continue;
    if (r.occasion && r.occasion !== look.occasion) continue;
    w[r.key] = Math.round(Math.min(1, Math.max(0, w[r.key] + r.delta)) * 100) / 100;
  }
  return w;
}

/** Apply saved overrides; ignores unknown keys and values outside 0–1. */
export function resolveWeights(overrides: { key: string; value: number }[]): Weights {
  const w = { ...DEFAULT_WEIGHTS };
  for (const o of overrides) {
    if ((STYLE_WEIGHT_KEYS as readonly string[]).includes(o.key) && Number.isFinite(o.value) && o.value >= 0 && o.value <= 1) {
      w[o.key as StyleWeightKey] = o.value;
    }
  }
  return w;
}
