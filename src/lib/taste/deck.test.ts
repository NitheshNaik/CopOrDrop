import { describe, expect, it } from "vitest";
import { emptyModel } from "@/lib/engine/taste";
import { FEATURE_COUNT } from "@/lib/engine/style-features";
import { buildDeck, pairKey } from "./deck";

const pool = Array.from({ length: 12 }, (_, i) => ({
  ref: `look:${i}`,
  features: Array.from({ length: FEATURE_COUNT }, (_, j) => ((i * 7 + j * 3) % 10) / 10),
}));

describe("swipe deck", () => {
  it("is deterministic for a seed and varies across seeds", () => {
    const a = buildDeck(pool, { model: emptyModel(), seen: new Set(), size: 8, seed: 42 });
    expect(buildDeck(pool, { model: emptyModel(), seen: new Set(), size: 8, seed: 42 })).toEqual(a);
    expect(buildDeck(pool, { model: emptyModel(), seen: new Set(), size: 8, seed: 7 })).not.toEqual(a);
    expect(a).toHaveLength(8);
  });

  it("never repeats a swiped pair and uses each look at most twice", () => {
    const first = buildDeck(pool, { model: emptyModel(), seen: new Set(), size: 6, seed: 1 });
    const seen = new Set(first.map((p) => pairKey(p.a.ref, p.b.ref)));
    const next = buildDeck(pool, { model: emptyModel(), seen, size: 6, seed: 1 });
    for (const p of next) expect(seen.has(pairKey(p.a.ref, p.b.ref))).toBe(false);
    const uses = new Map<string, number>();
    for (const p of next) for (const r of [p.a.ref, p.b.ref]) uses.set(r, (uses.get(r) ?? 0) + 1);
    expect(Math.max(...uses.values())).toBeLessThanOrEqual(2);
  });

  it("returns nothing when there's too little to compare", () => {
    expect(buildDeck(pool.slice(0, 1), { model: emptyModel(), seen: new Set(), size: 5, seed: 1 })).toEqual([]);
  });
});
