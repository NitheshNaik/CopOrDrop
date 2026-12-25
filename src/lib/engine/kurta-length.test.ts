import { describe, expect, it } from "vitest";
import type { Category, OccasionBand } from "@/lib/wardrobe/taxonomy";
import cases from "./__fixtures__/kurta-pairings.json";
import { BODY, byName, ITEMS } from "./__fixtures__/fixtures";
import { buildProofIndex } from "./proof-of-wear";
import { computeRatios, styleTips } from "./proportions";
import { pairingBonus } from "./slots";
import { solve, type SolveInput } from "./solver";
import { DEFAULT_WEIGHTS } from "./weights";

interface Case {
  kurta: string | null;
  bottom: Category;
  occasion: OccasionBand;
  points: number;
}

describe("pairingBonus: kurta length", () => {
  it.each((cases.cases as Case[]).map((c) => [`${c.kurta ?? "unset"} + ${c.bottom} for ${c.occasion}`, c] as const))("%s", (_, c) => {
    const bonus = pairingBonus({ top: { category: "kurta", subCategory: c.kurta }, bottom: { category: c.bottom, subCategory: null } }, c.occasion);
    expect(bonus?.points ?? 0).toBe(c.points);
  });

  it("never applies to a shirt, whatever the bottom", () => {
    expect(pairingBonus({ top: { category: "shirt", subCategory: "short_kurta" }, bottom: { category: "pants", subCategory: null } }, "casual_hangout")).toBeNull();
  });
});

/** Score one locked top + bottom, with the kurta's length set to `sub`. */
function lockedScore(kurtaName: string, bottomName: string, sub: string | null, occasion: OccasionBand) {
  const kurta = byName(kurtaName);
  const items = ITEMS.map((i) => (i.id === kurta.id ? { ...i, subCategory: sub } : i));
  const input: SolveInput = {
    items,
    occasion,
    weather: null,
    ignoreWeather: false,
    body: BODY,
    proof: buildProofIndex([]),
    weights: DEFAULT_WEIGHTS,
    now: new Date("2026-07-15T08:00:00Z"),
    locks: { top: kurta.id, bottom: byName(bottomName).id },
  };
  const best = solve(input).outfits[0]!;
  return { score: best.score, reasons: best.reasons.map((r) => r.text) };
}

describe("solver: kurta length", () => {
  it("lifts a short kurta over chinos for a casual look, with a reason", () => {
    const unset = lockedScore("Beige khadi kurta", "Khaki chinos", null, "casual_hangout");
    const short = lockedScore("Beige khadi kurta", "Khaki chinos", "short_kurta", "casual_hangout");
    expect(short.score).toBeGreaterThan(unset.score);
    expect(short.reasons.some((t) => t.includes("short kurta over trousers"))).toBe(true);
  });

  it("lifts a long kurta over a dhoti for a festive look, but not a short one", () => {
    const long = lockedScore("Maroon silk kurta", "Cream tapered dhoti", "long_kurta", "festive_day");
    const short = lockedScore("Maroon silk kurta", "Cream tapered dhoti", "short_kurta", "festive_day");
    expect(long.score).toBeGreaterThan(short.score);
    expect(long.reasons.some((t) => t.includes("classic festive line"))).toBe(true);
  });
});

describe("styleTips: kurta length", () => {
  const tip = (inseamCm: number) =>
    styleTips(computeRatios({ ...BODY, heightCm: 175, inseamCm })).find((t) => t.topic === "length")?.text ?? "";

  it("names short kurtas for a shorter leg line", () => expect(tip(74)).toContain("short kurtas")); // 0.423
  it("names long kurtas for a longer leg line", () => expect(tip(84)).toContain("Long kurtas")); // 0.48
  it("says both work in the middle range", () => expect(tip(79)).toContain("Short and long kurtas both work")); // 0.451
});
