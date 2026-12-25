import type { EngineItem } from "@/lib/engine/types";
import type { BriefInput } from "./brief";

/** A candidate row shape for brief tests, built from an engine fixture. */
export function candidateSchemaSafe(i: EngineItem, priceInr: number | null): BriefInput["candidate"] {
  return {
    name: i.name,
    category: i.category,
    subCategory: i.subCategory,
    occasionBands: i.occasionBands,
    visualWeight: i.visualWeight,
    craftOrigin: i.craftOrigin,
    colorsLab: i.colors,
    garmentSpecs: {
      measurements_cm: i.measurements,
      size: null,
      fabric: { primary: i.fabricPrimary, blend_notes: null, weight_tier: i.weightTier, stretch: i.stretch, drape: i.drape, shrinkage_risk: null },
      fit_confidence: null,
    },
    priceInr,
  };
}
