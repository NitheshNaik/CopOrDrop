import {
  FABRIC_OPTION_LABELS,
  OCCASION_LABELS,
  subCategoryLabel,
  VISUAL_WEIGHT_LABELS,
  type OccasionBand,
} from "@/lib/wardrobe/taxonomy";
import type { SuggestionValue } from "./suggestions";

export const SUGGESTION_LABELS: Record<string, string> = {
  sub_category: "Type",
  visual_weight: "Pattern",
  craft_origin: "Craft or weave",
  occasion_bands: "Occasions",
  "garment_specs.fabric.primary": "Main fabric",
  "garment_specs.fabric.weight_tier": "Fabric weight",
  "garment_specs.fabric.stretch": "Stretch",
  "garment_specs.fabric.drape": "Drape",
};

export function formatSuggestion(path: string, value: SuggestionValue | null | undefined): string {
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length)) return "Not set";
  if (Array.isArray(value)) return value.map((v) => OCCASION_LABELS[v as OccasionBand] ?? v).join(", ");
  switch (path) {
    case "sub_category":
      return subCategoryLabel(value);
    case "visual_weight":
      return VISUAL_WEIGHT_LABELS[value as keyof typeof VISUAL_WEIGHT_LABELS] ?? value;
    case "garment_specs.fabric.weight_tier":
      return FABRIC_OPTION_LABELS.weight_tier[value as keyof typeof FABRIC_OPTION_LABELS.weight_tier] ?? value;
    case "garment_specs.fabric.stretch":
      return FABRIC_OPTION_LABELS.stretch[value as keyof typeof FABRIC_OPTION_LABELS.stretch] ?? value;
    case "garment_specs.fabric.drape":
      return FABRIC_OPTION_LABELS.drape[value as keyof typeof FABRIC_OPTION_LABELS.drape] ?? value;
    default:
      return value;
  }
}

export const JOB_LABELS = {
  cutout: { busy: "Removing background…", failed: "Background removal failed" },
  tag: { busy: "Reading tags…", failed: "AI tagging failed" },
} as const;
