// Target ease ranges (garment − body, cm). Starting heuristics; tune via tests and later style_weights.
// Circumference dimensions compare full-around garment (flat × 2) with the body measurement.
import type { FitPreference } from "@/lib/profile/vocab";
import type { Category } from "@/lib/wardrobe/taxonomy";

export type EaseDim = "chest" | "waist" | "seat" | "shoulder" | "sleeve" | "inseam";
export type Band = readonly [min: number, max: number];
type ByFit = Record<FitPreference, Band>;

const WOVEN_TOP_CHEST: ByFit = { tailored: [8, 12], relaxed: [12, 20], boxy: [20, 32], editorial: [16, 40] };
const KNIT_TOP_CHEST: ByFit = { tailored: [0, 6], relaxed: [6, 14], boxy: [14, 26], editorial: [10, 34] };
const KURTA_CHEST: ByFit = { tailored: [10, 14], relaxed: [14, 22], boxy: [20, 32], editorial: [16, 40] };
const LAYER_CHEST: ByFit = { tailored: [12, 16], relaxed: [16, 24], boxy: [24, 36], editorial: [20, 44] };
const SHOULDER: ByFit = { tailored: [-1, 1.5], relaxed: [0, 3], boxy: [2, 8], editorial: [-1, 8] };
const WOVEN_SEAT: ByFit = { tailored: [4, 8], relaxed: [8, 14], boxy: [12, 20], editorial: [8, 24] };

const KNITS = new Set(["moderate", "high"]);
const LOOSE_ETHNIC = new Set(["pyjama", "palazzo", "dhoti_tapered"]);

export interface BandQuery {
  category: Category;
  subCategory: string | null;
  dim: EaseDim;
  fit: FitPreference;
  stretch: string | null;
  drape: string | null;
}

/** Target band for one dimension, or null when ease isn't meaningful (e.g. drawstring waists). */
export function targetBand(q: BandQuery): Band | null {
  const knit = q.stretch !== null && KNITS.has(q.stretch);
  const slight = q.stretch === "slight";
  let band: Band | null = null;

  switch (q.dim) {
    case "chest": {
      const table =
        q.category === "kurta"
          ? KURTA_CHEST
          : q.category === "outerwear" || q.category === "nehru_jacket"
            ? LAYER_CHEST
            : knit || q.category === "tshirt"
              ? KNIT_TOP_CHEST
              : WOVEN_TOP_CHEST;
      band = table[q.fit];
      if (slight && table !== KNIT_TOP_CHEST) band = [band[0] - 2, band[1] - 2];
      break;
    }
    case "shoulder":
      band = SHOULDER[q.fit];
      break;
    case "sleeve":
      band = [-2, 3];
      break;
    case "waist":
      if (q.category === "ethnic_bottom" && q.subCategory && LOOSE_ETHNIC.has(q.subCategory)) return null;
      band = knit ? [-2, 2] : [1, 4];
      break;
    case "seat":
      if (q.category === "ethnic_bottom" && q.subCategory && LOOSE_ETHNIC.has(q.subCategory)) {
        band = q.subCategory === "dhoti_tapered" ? [15, 60] : [10, 60];
        break;
      }
      band = WOVEN_SEAT[q.fit];
      if (knit) band = [band[0] - 4, band[1] - 4];
      break;
    case "inseam":
      if (q.category === "shorts") return null;
      band = [-6, 2];
      break;
  }
  // Fluid drape tolerates more room; structured cloth needs a little positive ease.
  if (band && q.drape === "fluid" && (q.dim === "chest" || q.dim === "seat")) band = [band[0], band[1] * 1.2];
  if (band && q.drape === "structured" && !knit && (q.dim === "chest" || q.dim === "seat")) {
    band = [Math.max(band[0], 2), band[1]];
  }
  return band;
}
