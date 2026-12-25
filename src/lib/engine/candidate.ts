// Pre-purchase check: deterministic verdict and Before/After capsule diff for a garment you
// haven't bought. Pure: it never changes the closet, it only compares "closet" with "closet + this".
import type { ContrastLevel, Undertone } from "@/lib/profile/vocab";
import { OCCASION_BANDS, type OccasionBand } from "@/lib/wardrobe/taxonomy";
import { buyOptions, dyeOptions, optionValue, rankOptions, tailorOptions, type InvestOption } from "./alterations";
import { colorHarmony } from "./color";
import { gapContext, looksWith, similarOwned, type GapContext } from "./gaps";
import { easeChecks, fitScore, tailoringSuggestions, trustedFit, type EaseCheck, type TailoringSuggestion } from "./proportions";
import { piecesFromItems, styleFeatures } from "./style-features";
import { tasteScore, type TasteModel } from "./taste";
import type { BodyMeasurements, EngineItem } from "./types";

export const CANDIDATE_ID = "candidate";

/** Sub-score weights; taste is further scaled by how much has been learned. */
// Gain is deliberately the smallest part: outfit counts multiply (one neutral shoe "adds" a look per
// valid pair), so letting them dominate would make almost every basic look like a good buy.
export const SUITABILITY_WEIGHTS = { color: 0.3, ease: 0.35, taste: 0.15, gain: 0.2 } as const;
export const DUPLICATE_PENALTY = 15;
/** Fit below this is a hard stop: no amount of colour or outfit gain makes it a buy. */
export const POOR_FIT = 40;
/** Where a poor fit caps suitability (inside the "pass" band). */
export const POOR_FIT_CAP = 45;
/**
 * Value (in "new look" units, see alterations.VALUE) at which outfit gain reaches ~63/100, for a
 * small closet. It grows with the closet: +20 looks matters a lot to a closet of 10 looks and
 * little to one of 300.
 */
export const GAIN_SCALE = 8;
/** Share of the closet's current looks that counts as one GAIN_SCALE for a larger closet. */
export const GAIN_SCALE_SHARE = 0.25;

export function gainScale(looksBefore: number): number {
  return Math.max(GAIN_SCALE, GAIN_SCALE_SHARE * looksBefore);
}
/** Looks used to judge colour and taste: the best few the piece would actually be worn in. */
const SAMPLE_LOOKS = 5;

export type Confidence = "low" | "medium" | "high";
export type VerdictBand = "strong" | "consider" | "pass";

export interface CandidateInput {
  candidate: EngineItem;
  items: EngineItem[];
  body: BodyMeasurements | null;
  taste?: { model: TasteModel; strength: number } | null;
  priceInr?: number | null;
  dismissed?: ReadonlySet<string>;
}

export interface CapsuleDiff {
  itemsBefore: number;
  itemsAfter: number;
  looksBefore: number;
  looksAfter: number;
  /** New complete outfits. Adding a piece can't remove a look, so this is never negative. */
  outfitDelta: number;
  byOccasion: Record<OccasionBand, { before: number; after: number }>;
  rainReadyBefore: number;
  rainReadyAfter: number;
  /** For layers and dupattas: looks it can finish. */
  finishes: number;
  /** Pieces that pair with nothing today and would join at least one look. */
  rescuedItemIds: string[];
  /** Something you already own that is the same kind and colour. */
  duplicateOfId: string | null;
  /** Gaps (from the Invest analysis) this piece would close. */
  closesGaps: { key: string; text: string; functional: boolean }[];
  partners: number;
}

export interface SampleLook {
  key: string;
  occasion: OccasionBand;
  itemIds: string[];
  color: number;
}

export interface CandidateEvaluation {
  suitabilityPct: number;
  band: VerdictBand;
  confidence: Confidence;
  caveats: string[];
  /** 0–100 each; null when there wasn't enough data to judge. */
  subscores: { color: number | null; ease: number | null; taste: number | null; gain: number };
  diff: CapsuleDiff;
  ease: { checks: EaseCheck[]; tailoring: TailoringSuggestion[] };
  /** Best outfits it would join, for the dossier and the UI. */
  looks: SampleLook[];
  /** This purchase measured the same way as the Invest options. */
  value: number;
  valuePer1000: number | null;
  /** Cheaper or better routes from what you own (tailor, re-dye) and staples, ranked. */
  alternatives: InvestOption[];
  /** An alternative delivers clearly more per rupee than this purchase. */
  alternativeFirst: boolean;
}

const round = (n: number) => Math.round(n);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function rainTotal(ctx: GapContext) {
  return sum(OCCASION_BANDS.map((o) => ctx.coverage.rainReadyLooks[o]));
}

/** Distinct looks containing the candidate in the "after" closet, best colour first. */
function sampleLooks(cand: EngineItem, after: GapContext, opts: { undertone?: Undertone; contrastLevel?: ContrastLevel | null }): SampleLook[] {
  const seen = new Map<string, SampleLook>();
  const finishing = cand.slot === "layer" || cand.slot === "drape";
  for (const o of OCCASION_BANDS) {
    for (const { top, bottom, shoes } of after.pairs.get(o) ?? []) {
      const core = [top, bottom];
      if (finishing) {
        if (!after.checker.finishes(cand, top, bottom, o)) continue;
      } else if (top.id !== cand.id && bottom.id !== cand.id && !shoes.some((s) => s.id === cand.id)) {
        continue;
      }
      const shoeList = !finishing && cand.slot === "shoes" ? shoes.filter((s) => s.id === cand.id) : shoes;
      for (const s of shoeList) {
        const pieces = finishing ? [...core, s, cand] : [...core, s];
        const key = pieces.map((p) => p.id).join("|");
        if (seen.has(key)) continue;
        const color = colorHarmony(
          pieces.map((p) => ({ slot: p.slot!, name: p.name, colors: p.colors })),
          opts,
        ).score;
        seen.set(key, { key, occasion: o, itemIds: pieces.map((p) => p.id), color });
      }
    }
  }
  return [...seen.values()].sort((a, b) => b.color - a.color || a.key.localeCompare(b.key));
}

export function evaluateCandidate(input: CandidateInput): CandidateEvaluation {
  const { body } = input;
  const cand: EngineItem = { ...input.candidate, id: CANDIDATE_ID, wearCount: 0, lastWornAt: null, wearTestStatus: "trial_30d" };
  const before = gapContext(input.items);
  const after = gapContext([...input.items, cand]);
  const caveats: string[] = [];

  // ---- Capsule diff ----
  const w = looksWith(cand, before);
  const finishing = cand.slot === "layer" || cand.slot === "drape";
  const orphanIds = new Set(before.coverage.orphans.map((o) => o.id));
  const stillOrphans = new Set(after.coverage.orphans.map((o) => o.id));
  const rescuedItemIds = finishing ? [] : [...orphanIds].filter((id) => !stillOrphans.has(id)).sort();
  const afterGapKeys = new Set(after.gaps.map((g) => g.key));
  const closesGaps = before.gaps.filter((g) => !afterGapKeys.has(g.key)).map((g) => ({ key: g.key, text: g.text, functional: g.functional }));
  const duplicate = similarOwned(before.items, cand);
  const byOccasion = Object.fromEntries(
    OCCASION_BANDS.map((o) => [o, { before: before.coverage.looks[o], after: after.coverage.looks[o] }]),
  ) as CapsuleDiff["byOccasion"];
  const diff: CapsuleDiff = {
    itemsBefore: input.items.length,
    itemsAfter: input.items.length + 1,
    looksBefore: before.coverage.totalLooks,
    looksAfter: after.coverage.totalLooks,
    outfitDelta: after.coverage.totalLooks - before.coverage.totalLooks,
    byOccasion,
    rainReadyBefore: rainTotal(before),
    rainReadyAfter: rainTotal(after),
    finishes: finishing ? w.total : 0,
    rescuedItemIds,
    duplicateOfId: duplicate?.id ?? null,
    closesGaps,
    partners: w.partners.size,
  };

  // ---- Sub-scores ----
  const looks = sampleLooks(cand, after, { undertone: body?.undertone, contrastLevel: body?.contrastLevel });
  const best = looks.slice(0, SAMPLE_LOOKS);
  let color: number | null = null;
  if (!cand.colors.length) caveats.push("No colours read from the photo yet");
  else if (best.length) color = round((sum(best.map((l) => l.color)) / best.length) * 100);
  else caveats.push("It doesn’t complete any outfit with what you own, so colour fit can’t be judged");

  let ease: number | null = null;
  /** Ease as measured, before trust weighting: a measured tight dimension is real evidence. */
  let rawEase: number | null = null;
  let checks: EaseCheck[] = [];
  let tailoring: TailoringSuggestion[] = [];
  if (!body) caveats.push("No body measurements: fit not checked");
  else {
    checks = easeChecks(cand, body);
    tailoring = tailoringSuggestions(cand, checks);
    const fs = fitScore(checks);
    if (fs === null) caveats.push("No garment measurements: fit not checked");
    else {
      rawEase = round(fs * 100);
      ease = round(trustedFit(fs, cand.fitConfidence)! * 100);
      if (cand.fitConfidence === "low") caveats.push("Only a few of its measurements are known: treat the fit as a rough guide");
      else if (cand.fitConfidence === "medium") caveats.push("Some measurements or fabric details are missing: fit is a partial check");
    }
  }

  const strength = input.taste?.strength ?? 0;
  let taste: number | null = null;
  if (input.taste && strength > 0 && best.length) {
    const byId = new Map([...input.items, cand].map((i) => [i.id, i]));
    const scores = best.map((l) => tasteScore(input.taste!.model, styleFeatures(piecesFromItems(l.itemIds.map((id) => byId.get(id)!)))));
    taste = round((sum(scores) / scores.length) * 100);
  }

  const value = optionValue({ newLooks: diff.outfitDelta, finishes: diff.finishes, rescued: rescuedItemIds, closes: closesGaps.map((g) => g.key), improvedLooks: 0, fitGain: null }, before);
  const gain = round((1 - Math.exp(-value / gainScale(before.coverage.totalLooks))) * 100);

  // ---- Suitability ----
  const parts: [number | null, number][] = [
    [color, SUITABILITY_WEIGHTS.color],
    [ease, SUITABILITY_WEIGHTS.ease],
    [taste, SUITABILITY_WEIGHTS.taste * strength],
    [gain, SUITABILITY_WEIGHTS.gain],
  ];
  let num = 0;
  let den = 0;
  for (const [v, wt] of parts) {
    if (v === null || wt === 0) continue;
    num += v * wt;
    den += wt;
  }
  let suitability = den ? num / den : 0;
  if (duplicate) {
    suitability -= DUPLICATE_PENALTY;
    caveats.push(`Very close to your ${duplicate.name}`);
  }
  if (rawEase !== null && rawEase < POOR_FIT) {
    suitability = Math.min(suitability, POOR_FIT_CAP);
    const off = checks.filter((c) => c.status !== "ok");
    const tight = off.filter((c) => c.status === "tight").map((c) => c.dim);
    caveats.unshift(
      tight.length
        ? `Too tight at the ${tight.join(" and ")} as it is: try a size up`
        : `Doesn’t fit well as it is (${off.map((c) => c.dim).join(", ")})`,
    );
  }
  const suitabilityPct = Math.max(0, Math.min(100, round(suitability)));

  // Fewer or weaker inputs → less confidence. Fit matters most: it's the costly mistake, and a
  // fit read from two of five measurements is not the same as a fully measured one.
  let missing = 0;
  if (ease === null) missing += 1;
  else if (cand.fitConfidence === "low") missing += 1;
  else if (cand.fitConfidence === "medium") missing += 0.5;
  if (color === null) missing += 1;
  const confidence: Confidence = missing === 0 ? "high" : missing <= 1 ? "medium" : "low";

  // ---- Alternatives ----
  const dismissed = input.dismissed ?? new Set<string>();
  const closing = new Set(closesGaps.map((g) => g.key));
  const relevant = rankOptions([...buyOptions(before, dismissed), ...tailorOptions(before, body, dismissed), ...dyeOptions(before, dismissed)]).filter((o) => {
    if (o.closes.some((k) => closing.has(k))) return true;
    const slot = o.staple?.slot ?? before.items.find((i) => i.id === o.itemId)?.slot ?? null;
    return slot === cand.slot && o.kind !== "buy";
  });
  const alternatives = relevant.slice(0, 3);
  const price = input.priceInr && input.priceInr > 0 ? input.priceInr : null;
  const valuePer1000 = price ? Math.round((value / (price / 1000)) * 100) / 100 : null;
  // Another route (tailor, re-dye, or the same kind of staple at a typical price) counts as
  // "first" when it delivers at least half the value at 1.5× or more value per rupee.
  const alternativeFirst =
    valuePer1000 !== null && alternatives.some((a) => a.valuePer1000 >= 1.5 * valuePer1000 && a.value >= value * 0.5);

  const band: VerdictBand = suitabilityPct >= 70 ? "strong" : suitabilityPct >= 50 ? "consider" : "pass";

  return {
    suitabilityPct,
    band,
    confidence,
    caveats,
    subscores: { color, ease, taste, gain },
    diff,
    ease: { checks, tailoring },
    looks: best,
    value,
    valuePer1000,
    alternatives,
    alternativeFirst,
  };
}
