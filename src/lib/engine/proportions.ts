// Body ratios, garment-to-body ease and vertical balance. Styling heuristics only, never body judgement.
import type { BodyMeasurements, EngineItem } from "./types";
import { targetBand, type Band, type EaseDim } from "./ease-bands";

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface Ratios {
  chestToWaistDelta: number | null;
  /** Shoulder width ÷ approximate hip width (hip circumference ÷ 3). */
  shoulderToHipRatio: number | null;
  /** Inseam ÷ height. Typical range is about 0.43–0.47. */
  legToHeightRatio: number | null;
}

export function computeRatios(b: BodyMeasurements): Ratios {
  return {
    chestToWaistDelta: b.chestCm !== null && b.waistCm !== null ? round1(b.chestCm - b.waistCm) : null,
    shoulderToHipRatio:
      b.shoulderWidthCm !== null && b.hipSeatCm ? Math.round((b.shoulderWidthCm / (b.hipSeatCm / 3)) * 100) / 100 : null,
    legToHeightRatio: b.inseamCm !== null && b.heightCm ? Math.round((b.inseamCm / b.heightCm) * 1000) / 1000 : null,
  };
}

export interface StyleTip {
  topic: "neckline" | "rise" | "length" | "cut";
  text: string;
}

/** Neckline, rise, length and cut suggestions from the ratios. */
export function styleTips(r: Ratios): StyleTip[] {
  const tips: StyleTip[] = [];
  if (r.shoulderToHipRatio !== null) {
    if (r.shoulderToHipRatio >= 1.05) {
      tips.push({ topic: "neckline", text: "Your shoulder line reads wider than your hips. V-necks, open collars and band collars balance it; skip heavy shoulder detailing." });
      tips.push({ topic: "cut", text: "Straight or slightly wider trousers and pyjamas carry the line down; very skinny legs exaggerate the shoulder." });
    } else if (r.shoulderToHipRatio <= 0.95) {
      tips.push({ topic: "neckline", text: "Your hips read wider than your shoulder line. Structure up top balances it: overshirts, light jackets, crew and spread collars." });
      tips.push({ topic: "cut", text: "Straight or gently tapered trousers sit cleanly; avoid very tight seats." });
    } else {
      tips.push({ topic: "neckline", text: "Your shoulders and hips are balanced, so most necklines work. Pick by occasion." });
    }
  }
  if (r.legToHeightRatio !== null) {
    if (r.legToHeightRatio <= 0.43) {
      tips.push({ topic: "rise", text: "Mid-to-high rises lengthen the leg line." });
      tips.push({ topic: "length", text: "Tops ending at the hip keep proportions, so short kurtas are your easy pick; a long kurta works best ending just above the knee. Tonal shoes extend the leg." });
    } else if (r.legToHeightRatio >= 0.47) {
      tips.push({ topic: "rise", text: "Low-to-mid rises work well with your leg length." });
      tips.push({ topic: "length", text: "Long kurtas and longer tops suit you, and a short kurta needs a contrasting bottom to break the leg line." });
    } else {
      tips.push({ topic: "rise", text: "Mid rises are the easy default." });
      tips.push({ topic: "length", text: "Short and long kurtas both work; pick short for everyday looks and long for festive ones." });
    }
  }
  if (r.chestToWaistDelta !== null) {
    if (r.chestToWaistDelta < 8) {
      tips.push({ topic: "cut", text: "Straight-cut shirts and kurtas sit cleanly; strong waist suppression will pull." });
    } else if (r.chestToWaistDelta > 15) {
      tips.push({ topic: "cut", text: "Darted or tapered shirts follow your shape; very boxy cuts may billow at the waist." });
    }
  }
  return tips;
}

export type EaseStatus = "tight" | "ok" | "loose";

export interface EaseCheck {
  dim: EaseDim;
  garmentCm: number;
  bodyCm: number;
  ease: number;
  band: Band;
  status: EaseStatus;
}

const DIM_SOURCES: { dim: EaseDim; key: string; flat: boolean; body: keyof BodyMeasurements }[] = [
  { dim: "chest", key: "chest_flat", flat: true, body: "chestCm" },
  { dim: "waist", key: "waist_flat", flat: true, body: "waistCm" },
  { dim: "seat", key: "seat_flat", flat: true, body: "hipSeatCm" },
  { dim: "shoulder", key: "shoulder", flat: false, body: "shoulderWidthCm" },
  { dim: "sleeve", key: "sleeve", flat: false, body: "armLengthCm" },
  { dim: "inseam", key: "inseam", flat: false, body: "inseamCm" },
];

/** ease = garment − body (flat widths × 2), compared with the target band. Missing data is skipped, never penalised. */
export function easeChecks(item: EngineItem, body: BodyMeasurements): EaseCheck[] {
  const out: EaseCheck[] = [];
  for (const s of DIM_SOURCES) {
    const g = item.measurements[s.key];
    const b = body[s.body];
    if (g === undefined || typeof b !== "number") continue;
    const band = targetBand({
      category: item.category,
      subCategory: item.subCategory,
      dim: s.dim,
      fit: body.fitPreference,
      stretch: item.stretch,
      drape: item.drape,
    });
    if (!band) continue;
    const garmentCm = s.flat ? g * 2 : g;
    const ease = round1(garmentCm - b);
    out.push({
      dim: s.dim,
      garmentCm: round1(garmentCm),
      bodyCm: b,
      ease,
      band,
      status: ease < band[0] ? "tight" : ease > band[1] ? "loose" : "ok",
    });
  }
  return out;
}

/** 0–1 fit score from ease checks; null when nothing could be checked. */
export function fitScore(checks: EaseCheck[]): number | null {
  if (!checks.length) return null;
  const per = checks.map((c) => {
    if (c.status === "ok") return 1;
    const width = Math.max(2, c.band[1] - c.band[0]);
    const miss = c.status === "tight" ? c.band[0] - c.ease : c.ease - c.band[1];
    // Too tight hurts more than too loose (can't be let out much; loose can be tailored).
    const slope = c.status === "tight" ? 1.5 : 1;
    return Math.max(0, 1 - (slope * miss) / width);
  });
  // One badly-off dimension makes a garment hard to wear, so the worst one dominates.
  const mean = per.reduce((a, b) => a + b, 0) / per.length;
  return Math.round((0.6 * Math.min(...per) + 0.4 * mean) * 100) / 100;
}

/** Fit score assumed when nothing is known: wearable, not proven. */
export const NEUTRAL_FIT = 0.7;
/** How much a fit score is trusted, by measurement confidence (null = not computed: trust it). */
export const FIT_TRUST = { high: 1, medium: 0.75, low: 0.5 } as const;

/** Blend a fit score toward neutral by how complete the garment's measurements are. */
export function trustedFit(score: number | null, confidence: "low" | "medium" | "high" | null | undefined): number | null {
  if (score === null) return null;
  const t = confidence ? FIT_TRUST[confidence] : 1;
  return Math.round((t * score + (1 - t) * NEUTRAL_FIT) * 100) / 100;
}

export interface TailoringSuggestion {
  itemId: string;
  dim: EaseDim;
  action: "take_in" | "shorten" | "let_out" | "lengthen" | "not_fixable";
  text: string;
}

/** What a tailor could fix. Too tight is rarely fixable; loose and long usually are. */
export function tailoringSuggestions(item: EngineItem, checks: EaseCheck[]): TailoringSuggestion[] {
  const out: TailoringSuggestion[] = [];
  for (const c of checks) {
    if (c.status === "ok") continue;
    const over = round1(c.status === "loose" ? c.ease - c.band[1] : c.band[0] - c.ease);
    if (c.status === "loose") {
      if (c.dim === "sleeve" || c.dim === "inseam") {
        out.push({ itemId: item.id, dim: c.dim, action: "shorten", text: `Shorten ${c.dim === "sleeve" ? "sleeves" : "the hem"} by about ${over} cm` });
      } else if (c.dim === "shoulder") {
        out.push({ itemId: item.id, dim: c.dim, action: "not_fixable", text: `Shoulders are ${over} cm wider than your preference; this is costly to alter` });
      } else {
        out.push({ itemId: item.id, dim: c.dim, action: "take_in", text: `Take in the ${c.dim} by about ${over} cm` });
      }
    } else if (c.dim === "sleeve" || c.dim === "inseam") {
      out.push({ itemId: item.id, dim: c.dim, action: "lengthen", text: `${c.dim === "sleeve" ? "Sleeves" : "Hem"} ${over} cm short; let down only if there's spare fabric` });
    } else if (c.dim === "waist" && over <= 2) {
      out.push({ itemId: item.id, dim: c.dim, action: "let_out", text: `Let out the waist by about ${over} cm if the seam allows` });
    } else {
      out.push({ itemId: item.id, dim: c.dim, action: "not_fixable", text: `${cap(c.dim)} is ${over} cm tighter than your preference` });
    }
  }
  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Vertical rule-of-thirds balance for a top of a given length (0–1).
 * The figure from shoulder line (~0.82 × height) to floor is split by the top's hem;
 * splits near 1/3 or ~0.62 (long kurta) read balanced, a half-and-half split reads static.
 */
export function verticalBalance(heightCm: number, topLengthCm: number): number {
  const figure = 0.82 * heightCm;
  const f = topLengthCm / figure;
  const near = (target: number, spread: number) => Math.exp(-((f - target) ** 2) / (2 * spread ** 2));
  return Math.round(Math.max(near(1 / 3, 0.06), near(0.62, 0.06)) * 100) / 100;
}
