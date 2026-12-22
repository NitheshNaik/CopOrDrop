import { FABRIC_FIT_CATEGORIES, MEASUREMENT_FIELDS } from "./measurements";
import type { Category, FitConfidence } from "./taxonomy";

export interface FitInputs {
  category: Category;
  measurements_cm: Record<string, number | undefined>;
  stretch?: string | null;
  drape?: string | null;
  /** Shoes only: a labelled size counts as a core fact. */
  hasSize?: boolean;
}

/**
 * Deterministic fit confidence.
 * - null: category has nothing to fit (socks, accessories)
 * - high: every core fact present (+ stretch and drape for garments)
 * - medium: at least half the core facts present
 * - low: otherwise
 */
export function computeFitConfidence(input: FitInputs): FitConfidence | null {
  const coreKeys = MEASUREMENT_FIELDS[input.category].filter((m) => m.core).map((m) => m.key);
  const facts = coreKeys.map((k) => typeof input.measurements_cm[k] === "number");
  if (input.category === "shoes") facts.push(Boolean(input.hasSize));
  if (facts.length === 0) return null;

  const filled = facts.filter(Boolean).length;
  const needsFabric = FABRIC_FIT_CATEGORIES.has(input.category);
  const fabricKnown = Boolean(input.stretch) && Boolean(input.drape);

  if (filled === facts.length && (!needsFabric || fabricKnown)) return "high";
  if (filled * 2 >= facts.length) return "medium";
  return "low";
}
