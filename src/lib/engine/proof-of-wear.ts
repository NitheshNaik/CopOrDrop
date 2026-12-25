// Real door-check history beats simulation: which pairings were kept, and which were swapped away.
import type { FitFeedback } from "@/lib/wear/vocab";
import type { LoggedWear } from "./types";

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface ProofIndex {
  /** Pair score: + each time worn together, − each time one was swapped away from the other. */
  pairs: Map<string, number>;
  /** Times each pair was actually worn together. */
  wornTogether: Map<string, number>;
  /** Latest fit feedback per item. */
  latestFeedback: Map<string, FitFeedback>;
  logCount: number;
}

const WORN_SCORE = { wore_no_edits: 1.2, kept: 1, swapped_top: 0.8, changed_shoes: 0.8 } as const;
const REJECTED_SCORE = -1;

export function buildProofIndex(logs: LoggedWear[]): ProofIndex {
  const pairs = new Map<string, number>();
  const wornTogether = new Map<string, number>();
  const latestFeedback = new Map<string, FitFeedback>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

  for (const log of [...logs].sort((x, y) => x.wornOn.localeCompare(y.wornOn))) {
    const worn = log.items.filter((i) => !i.rejected);
    const rejected = log.items.filter((i) => i.rejected);
    for (let i = 0; i < worn.length; i++) {
      for (let j = i + 1; j < worn.length; j++) {
        const k = pairKey(worn[i]!.itemId, worn[j]!.itemId);
        add(pairs, k, WORN_SCORE[log.outcome]);
        add(wornTogether, k, 1);
      }
      if (worn[i]!.fitFeedback) latestFeedback.set(worn[i]!.itemId, worn[i]!.fitFeedback!);
    }
    // The rejected piece failed alongside everything else that was worn.
    for (const r of rejected) for (const w of worn) add(pairs, pairKey(r.itemId, w.itemId), REJECTED_SCORE);
  }
  return { pairs, wornTogether, latestFeedback, logCount: logs.length };
}

export interface ProofResult {
  /** 0–1; 0.5 when the outfit has no history either way. */
  score: number;
  /** Times the top + bottom were actually worn together. */
  coreWornCount: number;
  /** True when no two pieces of the outfit have been worn together. */
  untried: boolean;
  /** True when some pair here was swapped away from before. */
  rejectedBefore: boolean;
}

export function outfitProof(itemIds: string[], index: ProofIndex, core?: { top?: string; bottom?: string }): ProofResult {
  // Mean over *all* pairs (unseen = 0), so one shared piece can't pass for the whole outfit.
  let sum = 0;
  let seen = 0;
  let negative = false;
  let total = 0;
  for (let i = 0; i < itemIds.length; i++) {
    for (let j = i + 1; j < itemIds.length; j++) {
      total++;
      const v = index.pairs.get(pairKey(itemIds[i]!, itemIds[j]!));
      if (v !== undefined) {
        sum += v;
        if (v < 0) negative = true;
      }
      if (index.wornTogether.has(pairKey(itemIds[i]!, itemIds[j]!))) seen++;
    }
  }
  const mean = total ? sum / total : 0;
  return {
    score: Math.round((0.5 + Math.tanh(mean / 1.5) / 2) * 100) / 100,
    coreWornCount: core?.top && core.bottom ? (index.wornTogether.get(pairKey(core.top, core.bottom)) ?? 0) : 0,
    untried: seen === 0,
    rejectedBefore: negative,
  };
}
