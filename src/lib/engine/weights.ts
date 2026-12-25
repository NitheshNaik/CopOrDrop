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
