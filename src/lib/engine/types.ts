// Plain data the engines work on: no database or framework types, so fixtures stay simple.
import type { PaletteColor } from "@/lib/ai/colors";
import type { ContrastLevel, FitPreference, Undertone } from "@/lib/profile/vocab";
import type { Category, OccasionBand, VisualWeight, WearTestStatus } from "@/lib/wardrobe/taxonomy";
import type { FitFeedback, Slot, WearOutcome } from "@/lib/wear/vocab";
import { slotFor } from "./slots";

export interface EngineItem {
  id: string;
  name: string;
  category: Category;
  subCategory: string | null;
  slot: Slot | null;
  occasionBands: OccasionBand[];
  visualWeight: VisualWeight | null;
  craftOrigin: string | null;
  fabricPrimary: string | null;
  weightTier: "light" | "mid" | "heavy" | null;
  stretch: "none" | "slight" | "moderate" | "high" | null;
  drape: "structured" | "medium" | "fluid" | null;
  colors: PaletteColor[];
  measurements: Record<string, number>;
  wearCount: number;
  lastWornAt: string | null;
  wearTestStatus: WearTestStatus;
  tailoringNote: string | null;
  imagePath: string | null;
  /**
   * How complete the garment's measurements and fabric are (wardrobe/fit-confidence.ts).
   * Low confidence pulls the fit judgement toward neutral instead of trusting partial numbers.
   */
  fitConfidence?: "low" | "medium" | "high" | null;
}

export interface BodyMeasurements {
  heightCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipSeatCm: number | null;
  shoulderWidthCm: number | null;
  inseamCm: number | null;
  neckCm: number | null;
  armLengthCm: number | null;
  fitPreference: FitPreference;
  undertone: Undertone;
  contrastLevel: ContrastLevel | null;
}

export interface LoggedWear {
  wornOn: string;
  outcome: WearOutcome;
  /** Occasion the look was worn for, when it was logged. */
  occasion?: OccasionBand | null;
  /** Worn pieces, plus any suggested piece swapped out at the door (rejected: true). */
  items: { itemId: string; slot: Slot; fitFeedback: FitFeedback | null; rejected?: boolean }[];
}

/** Minimal shape needed from a wardrobe row (DB rows and fixtures both satisfy it). */
export interface ItemRowLike {
  id: string;
  name: string;
  category: Category;
  subCategory: string | null;
  occasionBands: OccasionBand[];
  visualWeight: VisualWeight | null;
  craftOrigin: string | null;
  colorsLab: PaletteColor[];
  garmentSpecs: {
    measurements_cm?: Record<string, number>;
    fabric?: { primary?: string | null; weight_tier?: string | null; stretch?: string | null; drape?: string | null };
    fit_confidence?: "low" | "medium" | "high" | null;
  };
  wearCount: number;
  lastWornAt: Date | string | null;
  wearTestStatus: WearTestStatus;
  tailoringNote: string | null;
  cutoutImagePath?: string | null;
  originalImagePath?: string | null;
}

export function toEngineItem(row: ItemRowLike): EngineItem {
  const fabric = row.garmentSpecs.fabric ?? {};
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    subCategory: row.subCategory,
    slot: slotFor(row.category),
    occasionBands: row.occasionBands,
    visualWeight: row.visualWeight,
    craftOrigin: row.craftOrigin,
    fabricPrimary: fabric.primary ?? null,
    weightTier: (fabric.weight_tier as EngineItem["weightTier"]) ?? null,
    stretch: (fabric.stretch as EngineItem["stretch"]) ?? null,
    drape: (fabric.drape as EngineItem["drape"]) ?? null,
    colors: row.colorsLab ?? [],
    measurements: row.garmentSpecs.measurements_cm ?? {},
    wearCount: row.wearCount,
    lastWornAt: row.lastWornAt ? new Date(row.lastWornAt).toISOString() : null,
    wearTestStatus: row.wearTestStatus,
    tailoringNote: row.tailoringNote,
    imagePath: row.cutoutImagePath ?? row.originalImagePath ?? null,
    fitConfidence: row.garmentSpecs.fit_confidence ?? null,
  };
}
