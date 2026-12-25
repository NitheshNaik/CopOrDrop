// Do the scores agree with what you actually do at the door? Every time you swap a suggested
// piece for another, you've said "this outfit beats that one". If the score is any good, the
// outfit you wore should score at least as high as the one you turned down.
//
// Wear history (proof) is left out of these scores: it is built from the same logs, so it would
// be marking its own homework. Weather is left out too: the day's forecast isn't stored with
// the log. Rotation is already outside the score.
import type { OccasionBand } from "@/lib/wardrobe/taxonomy";
import type { Slot } from "@/lib/wear/vocab";
import { buildProofIndex } from "./proof-of-wear";
import { scoreOutfit, type SolveInput } from "./solver";
import type { BodyMeasurements, EngineItem, LoggedWear } from "./types";
import type { ScopedRule, Weights } from "./weights";

/** Door decisions needed before the result says anything. */
export const MIN_DECISIONS = 5;
/** Agreement at or above this reads as "the scores match you"; below DISAGREE, they don't. */
export const AGREE = 0.65;
export const DISAGREE = 0.45;

export interface DoorDecision {
  wornOn: string;
  slot: Slot;
  wornScore: number;
  suggestedScore: number;
  agrees: boolean;
}

export interface Calibration {
  decisions: DoorDecision[];
  agreed: number;
  /** Share of door decisions where the worn look scored at least as high (null if none). */
  agreement: number | null;
  verdict: "not_enough" | "agrees" | "mixed" | "disagrees";
}

export function calibrate(
  logs: LoggedWear[],
  items: EngineItem[],
  ctx: { body: BodyMeasurements | null; weights: Weights; now: Date; scopedRules?: readonly ScopedRule[] },
): Calibration {
  const byId = new Map(items.map((i) => [i.id, i]));
  const decisions: DoorDecision[] = [];
  for (const log of logs) {
    const rejected = log.items.filter((i) => i.rejected);
    if (!rejected.length) continue;
    const worn: Partial<Record<Slot, EngineItem>> = {};
    for (const i of log.items) {
      const item = byId.get(i.itemId);
      if (!i.rejected && item) worn[i.slot] = item;
    }
    const occasion: OccasionBand = log.occasion ?? "casual_hangout";
    const input: SolveInput = {
      items,
      occasion,
      weather: null,
      ignoreWeather: true,
      body: ctx.body,
      proof: buildProofIndex([]),
      weights: { ...ctx.weights, proof: 0 },
      scopedRules: (ctx.scopedRules ?? []).filter((r) => r.key !== "proof"),
      now: ctx.now,
    };
    for (const r of rejected) {
      const turnedDown = byId.get(r.itemId);
      if (!turnedDown || !worn[r.slot]) continue;
      const wornScore = scoreOutfit(worn, input, new Map()).score;
      const suggestedScore = scoreOutfit({ ...worn, [r.slot]: turnedDown }, input, new Map()).score;
      decisions.push({ wornOn: log.wornOn, slot: r.slot, wornScore, suggestedScore, agrees: wornScore >= suggestedScore });
    }
  }
  const agreed = decisions.filter((d) => d.agrees).length;
  const agreement = decisions.length ? Math.round((agreed / decisions.length) * 100) / 100 : null;
  const verdict =
    agreement === null || decisions.length < MIN_DECISIONS
      ? "not_enough"
      : agreement >= AGREE
        ? "agrees"
        : agreement < DISAGREE
          ? "disagrees"
          : "mixed";
  return { decisions, agreed, agreement, verdict };
}
