// The A/B swipe deck: pairs chosen to teach the taste model the most. Pure and seeded.
import { tasteScore, type TasteModel } from "@/lib/engine/taste";

export interface DeckCandidate {
  ref: string;
  features: number[];
}

export interface DeckPair<T extends DeckCandidate> {
  a: T;
  b: T;
}

/** mulberry32: tiny deterministic PRNG. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}~${b}` : `${b}~${a}`);
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - (b[i] ?? 0)));

/**
 * Pick pairs that differ clearly in style and that the current model is least sure about,
 * never repeating a pair already swiped and using each look at most twice per deck.
 */
export function buildDeck<T extends DeckCandidate>(
  pool: T[],
  opts: { model: TasteModel; seen: ReadonlySet<string>; size: number; seed: number; tries?: number },
): DeckPair<T>[] {
  if (pool.length < 2) return [];
  const rand = rng(opts.seed);
  const tries = opts.tries ?? Math.min(2000, pool.length * pool.length);
  const scored: { a: T; b: T; value: number }[] = [];
  const keys = new Set<string>();
  for (let t = 0; t < tries; t++) {
    const a = pool[Math.floor(rand() * pool.length)]!;
    const b = pool[Math.floor(rand() * pool.length)]!;
    if (a.ref === b.ref) continue;
    const key = pairKey(a.ref, b.ref);
    if (keys.has(key) || opts.seen.has(key)) continue;
    keys.add(key);
    const d = distance(a.features, b.features);
    if (d < 0.25) continue; // too similar to tell apart
    const pa = tasteScore(opts.model, a.features);
    const pb = tasteScore(opts.model, b.features);
    const uncertainty = 1 - Math.abs(pa - pb);
    scored.push({ a, b, value: d * uncertainty });
  }
  scored.sort((x, y) => y.value - x.value || pairKey(x.a.ref, x.b.ref).localeCompare(pairKey(y.a.ref, y.b.ref)));
  const uses = new Map<string, number>();
  const out: DeckPair<T>[] = [];
  for (const p of scored) {
    if (out.length >= opts.size) break;
    if ((uses.get(p.a.ref) ?? 0) >= 2 || (uses.get(p.b.ref) ?? 0) >= 2) continue;
    uses.set(p.a.ref, (uses.get(p.a.ref) ?? 0) + 1);
    uses.set(p.b.ref, (uses.get(p.b.ref) ?? 0) + 1);
    // Randomise left/right so position can't become a habit the model learns.
    out.push(rand() < 0.5 ? { a: p.a, b: p.b } : { a: p.b, b: p.a });
  }
  return out;
}
