// Deterministic merge of 2–3 council replies: raw verdicts, consensus, dissent, best-of-3.
import { COUNCIL_VERDICTS, type CouncilProvider, type CouncilVerdict } from "./vocab";

export interface ReviewForMerge {
  id: string;
  provider: CouncilProvider;
  /** Parsed or user-confirmed verdict; null means it still needs confirming. */
  verdict: CouncilVerdict | null;
  confidence: number | null;
  pros: string[];
  risks: string[];
  swapSuggestion: string | null;
}

/** Hard limits from the deterministic engine that the council can't override. */
export interface EngineGuard {
  easeScore: number | null;
  tightDims: string[];
  duplicateOf: string | null;
  outfitDelta: number;
  finishes: number;
}

export interface SharedPoint {
  text: string;
  providers: CouncilProvider[];
}

export interface CouncilMerge {
  counted: number;
  waiting: CouncilProvider[];
  tally: Record<CouncilVerdict, CouncilProvider[]>;
  /** Majority verdict, or "split" when there's no majority. */
  consensus: CouncilVerdict | "split" | null;
  /** Share of counted replies agreeing with the consensus, 0–1. */
  agreement: number;
  dissent: { provider: CouncilProvider; verdict: CouncilVerdict }[];
  sharedRisks: SharedPoint[];
  sharedPros: SharedPoint[];
  /** The single most useful reply: on the consensus side, most confident, most specific. */
  bestOf: string | null;
  guardrails: string[];
}

const STOP = new Set(
  "a an the and or but of to for in on at with is are be it its this that as by your you will would could may might very too more less so just than then from into over under".split(" "),
);

export function tokens(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .map((w) => w.replace(/(ing|es|s)$/, "")),
  );
}

export function similarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

export const SAME_POINT = 0.34;

/** Points raised by at least two different providers. */
export function sharedPoints(items: { provider: CouncilProvider; texts: string[] }[]): SharedPoint[] {
  const groups: { text: string; providers: Set<CouncilProvider> }[] = [];
  for (const { provider, texts } of items) {
    for (const t of texts) {
      const g = groups.find((x) => similarity(x.text, t) >= SAME_POINT);
      if (g) {
        g.providers.add(provider);
        if (t.length < g.text.length) g.text = t; // keep the crispest wording
      } else groups.push({ text: t, providers: new Set([provider]) });
    }
  }
  return groups
    .filter((g) => g.providers.size >= 2)
    .map((g) => ({ text: g.text, providers: [...g.providers].sort() }))
    .sort((a, b) => b.providers.length - a.providers.length || a.text.localeCompare(b.text));
}

export function mergeReviews(reviews: ReviewForMerge[], guard: EngineGuard | null = null): CouncilMerge {
  const counted = reviews.filter((r) => r.verdict !== null);
  const tally = Object.fromEntries(COUNCIL_VERDICTS.map((v) => [v, [] as CouncilProvider[]])) as CouncilMerge["tally"];
  for (const r of counted) tally[r.verdict!].push(r.provider);

  let consensus: CouncilMerge["consensus"] = null;
  let agreement = 0;
  if (counted.length) {
    const ranked = COUNCIL_VERDICTS.map((v) => [v, tally[v].length] as const).sort((a, b) => b[1] - a[1]);
    const [top, second] = ranked;
    const majority = top![1] > counted.length / 2;
    consensus = counted.length === 1 ? top![0] : majority && top![1] !== second![1] ? top![0] : "split";
    agreement = Math.round((top![1] / counted.length) * 100) / 100;
  }

  const dissent =
    consensus && consensus !== "split" ? counted.filter((r) => r.verdict !== consensus).map((r) => ({ provider: r.provider, verdict: r.verdict! })) : [];

  const pool = consensus && consensus !== "split" ? counted.filter((r) => r.verdict === consensus) : counted;
  const order = (p: CouncilProvider) => ["claude", "gemini", "chatgpt"].indexOf(p);
  const best = [...pool].sort(
    (a, b) =>
      (b.confidence ?? -1) - (a.confidence ?? -1) ||
      b.pros.length + b.risks.length + Number(Boolean(b.swapSuggestion)) - (a.pros.length + a.risks.length + Number(Boolean(a.swapSuggestion))) ||
      order(a.provider) - order(b.provider),
  )[0];

  const guardrails: string[] = [];
  if (guard && consensus === "buy") {
    if (guard.easeScore !== null && guard.easeScore < 40) {
      guardrails.push(
        `The fit check says it’s too tight${guard.tightDims.length ? ` (${guard.tightDims.join(", ")})` : ""}. The council can’t override measurements: try a size up.`,
      );
    }
    if (guard.duplicateOf) guardrails.push(`You already own something very close: ${guard.duplicateOf}.`);
    if (guard.outfitDelta === 0 && guard.finishes === 0) guardrails.push("By the numbers it adds no new outfits to your closet.");
  }

  return {
    counted: counted.length,
    waiting: reviews.filter((r) => r.verdict === null).map((r) => r.provider),
    tally,
    consensus,
    agreement,
    dissent,
    sharedRisks: sharedPoints(counted.map((r) => ({ provider: r.provider, texts: r.risks }))),
    sharedPros: sharedPoints(counted.map((r) => ({ provider: r.provider, texts: r.pros }))),
    bestOf: best?.id ?? null,
    guardrails,
  };
}
