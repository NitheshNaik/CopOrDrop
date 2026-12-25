// Pairwise taste model (Bradley–Terry / logistic): P(A beats B) = σ(w · (f_A − f_B)).
// Fitted with L2-regularised Newton steps: exact, deterministic and done in well under a millisecond.
import { FEATURE_COUNT, FEATURES, type FeatureKey } from "./style-features";

export interface Swipe {
  winner: number[];
  loser: number[];
}

export interface TasteModel {
  weights: number[];
  /** Mean feature vector of everything swiped: scores are relative to it. */
  center: number[];
  count: number;
}

/** No influence before this many swipes; full influence from FULL_AT. */
export const MIN_SWIPES = 10;
export const FULL_AT = 40;
export const L2 = 1;

/**
 * Features the colour score already judges (hue relationships between pieces). Taste doesn't
 * learn them, so a tonal look isn't rewarded once by colour harmony and again by taste.
 * Colour *preferences* the harmony score doesn't cover (muted vs saturated, warm vs cool,
 * light vs dark, neutral share, contrast) stay. Swipes keep the full vector: nothing is lost.
 */
export const HARMONY_FEATURES: ReadonlySet<FeatureKey> = new Set<FeatureKey>(["tonal", "complementary", "monochrome"]);
const LEARNED = FEATURES.map((f) => !HARMONY_FEATURES.has(f.key));

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * (b[i] ?? 0), 0);

export function emptyModel(): TasteModel {
  return { weights: Array(FEATURE_COUNT).fill(0), center: Array(FEATURE_COUNT).fill(0.5), count: 0 };
}

/** Solve A x = b by Gaussian elimination with partial pivoting (A is small and positive definite). */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const pivot = M[c]![c]!;
    for (let r = c + 1; r < n; r++) {
      const f = M[r]![c]! / pivot;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  const x = Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r]![n]!;
    for (let k = r + 1; k < n; k++) s -= M[r]![k]! * x[k]!;
    x[r] = s / M[r]![r]!;
  }
  return x;
}

export function fitTaste(swipes: Swipe[], l2 = L2): TasteModel {
  const valid = swipes.filter((s) => s.winner.length === FEATURE_COUNT && s.loser.length === FEATURE_COUNT);
  if (!valid.length) return emptyModel();
  const diffs = valid.map((s) => s.winner.map((v, i) => (LEARNED[i] ? v - s.loser[i]! : 0)));
  const n = FEATURE_COUNT;
  let w = Array(n).fill(0);
  for (let iter = 0; iter < 25; iter++) {
    const grad = w.map((wi) => l2 * wi);
    const H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? l2 : 0)));
    for (const d of diffs) {
      const p = sigmoid(dot(w, d));
      for (let i = 0; i < n; i++) {
        grad[i] = grad[i]! - (1 - p) * d[i]!;
        for (let j = 0; j < n; j++) H[i]![j]! += p * (1 - p) * d[i]! * d[j]!;
      }
    }
    const step = solve(H, grad);
    w = w.map((wi, i) => wi - step[i]!);
    if (Math.max(...step.map(Math.abs)) < 1e-9) break;
  }
  const all = valid.flatMap((s) => [s.winner, s.loser]);
  const center = Array.from({ length: n }, (_, i) => all.reduce((s, f) => s + f[i]!, 0) / all.length);
  const r4 = (x: number) => Math.round(x * 10_000) / 10_000;
  return { weights: w.map(r4), center: center.map(r4), count: valid.length };
}

/** 0–1 taste score for a look's features: 0.5 = neutral. */
export function tasteScore(model: TasteModel, features: number[]): number {
  const centered = features.map((v, i) => v - (model.center[i] ?? 0.5));
  return Math.round(sigmoid(dot(model.weights, centered)) * 100) / 100;
}

/** How much the learned taste is allowed to count, 0–1, from the number of swipes. */
export function tasteStrength(count: number): number {
  if (count < MIN_SWIPES) return 0;
  return Math.min(1, (count - MIN_SWIPES) / (FULL_AT - MIN_SWIPES));
}

export interface TasteTrait {
  key: FeatureKey;
  text: string;
  weight: number;
}

/** The strongest learned preferences, in words. */
export function explainTaste(model: TasteModel, limit = 4, min = 0.35): TasteTrait[] {
  return FEATURES.map((f, i) => ({ f, w: model.weights[i] ?? 0 }))
    .filter(({ w }) => Math.abs(w) >= min)
    .sort((a, b) => Math.abs(b.w) - Math.abs(a.w) || a.f.key.localeCompare(b.f.key))
    .slice(0, limit)
    .map(({ f, w }) => ({ key: f.key, text: w > 0 ? f.more : f.less, weight: w }));
}

/**
 * Why this particular look scores the way it does: the feature that moved its taste score
 * most, phrased as the preference it matches (plus) or the one it misses (minus).
 */
export function tasteReason(model: TasteModel, f: number[]): { tone: "plus" | "minus"; text: string } | null {
  let best: { i: number; c: number } | null = null;
  for (let i = 0; i < FEATURES.length; i++) {
    const c = (model.weights[i] ?? 0) * ((f[i] ?? 0) - (model.center[i] ?? 0));
    if (!best || Math.abs(c) > Math.abs(best.c)) best = { i, c };
  }
  if (!best || Math.abs(best.c) < 0.05) return null;
  const feat = FEATURES[best.i]!;
  const liked = (model.weights[best.i] ?? 0) > 0 ? feat.more : feat.less;
  return best.c > 0 ? { tone: "plus", text: `Matches your taste for ${liked}` } : { tone: "minus", text: `You usually pick ${liked}` };
}
