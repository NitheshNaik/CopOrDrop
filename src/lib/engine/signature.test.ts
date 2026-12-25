import { describe, expect, it } from "vitest";
import { BODY, byName, CLOSETS, ITEMS, signatureOf, WEATHER } from "./__fixtures__/fixtures";
import { buildProofIndex } from "./proof-of-wear";
import { closestLooks, describePiece, gapsToReplicate, pieceSimilarity, signatureSimilarity } from "./signature";
import { solve, type SolveInput } from "./solver";
import { FEATURES } from "./style-features";
import type { TasteModel } from "./taste";
import { summarize } from "./weather";
import { DEFAULT_WEIGHTS } from "./weights";

const look = (...names: string[]) => Object.fromEntries(names.map((n) => [byName(n).slot!, byName(n)]));

describe("signature similarity", () => {
  it("scores an identical look at 100%", () => {
    const sig = signatureOf(["White oxford shirt", "Khaki chinos", "Tan suede loafers"]);
    expect(signatureSimilarity(sig, look("White oxford shirt", "Khaki chinos", "Tan suede loafers")).score).toBe(1);
  });

  it("orders colour swaps and category swaps sensibly", () => {
    const sig = signatureOf(["White oxford shirt", "Khaki chinos", "Tan suede loafers"]);
    const s = (...n: string[]) => signatureSimilarity(sig, look(...n)).score;
    const sameButBlueShirt = s("Sky linen shirt", "Khaki chinos", "Tan suede loafers");
    const kurtaInstead = s("White chikankari kurta", "Khaki chinos", "Tan suede loafers");
    const allDifferent = s("Maroon silk kurta", "Navy shorts", "Gold embroidered juttis");
    expect(sameButBlueShirt).toBeLessThan(1);
    expect(kurtaInstead).toBeLessThan(sameButBlueShirt);
    expect(allDifferent).toBeLessThan(kurtaInstead);
    expect(allDifferent).toBeLessThan(0.5);
  });

  it("a missing slot scores zero for that slot", () => {
    const sig = signatureOf(["White oxford shirt", "Khaki chinos", "Tan suede loafers", "Olive overshirt"]);
    const m = signatureSimilarity(sig, look("White oxford shirt", "Khaki chinos", "Tan suede loafers"));
    expect(m.slots.find((x) => x.slot === "layer")).toMatchObject({ itemId: null, score: 0 });
    // top .3 + bottom .25 + shoes .15 matched, layer .15 missing → 0.7 / 0.85
    expect(m.score).toBe(0.82);
  });

  it("piece similarity drops with colour distance", () => {
    const want = signatureOf(["White oxford shirt"]).pieces[0]!;
    expect(pieceSimilarity(want, byName("White oxford shirt")).score).toBe(1);
    expect(pieceSimilarity(want, byName("Sky linen shirt")).score).toBeGreaterThan(pieceSimilarity(want, byName("Navy tee")).score);
  });
});

describe("closest looks and gaps", () => {
  it("finds the exact look when the closet has it", () => {
    const sig = signatureOf(["White chikankari kurta", "Cream tapered dhoti", "Tan kolhapuris"], "festive_day");
    const [best] = closestLooks(sig, ITEMS);
    expect(best!.score).toBe(1);
    expect(gapsToReplicate(sig, best!, ITEMS)).toEqual([]);
  });

  it("only returns valid looks", () => {
    const sig = signatureOf(["Maroon silk kurta", "Navy shorts", "White canvas sneakers"]);
    for (const m of closestLooks(sig, ITEMS, 10)) {
      expect(m.pieces.top?.category === "kurta" && m.pieces.bottom?.category === "shorts").toBe(false);
    }
  });

  it("describes what's missing and what it would unlock", () => {
    const sig = signatureOf(["White chikankari kurta", "White cotton pyjama", "Tan kolhapuris"], "festive_day");
    const items = CLOSETS.kurtaOnly;
    const best = closestLooks(sig, items)[0] ?? null;
    const gaps = gapsToReplicate(sig, best, items);
    expect(gaps.map((g) => g.slot)).toEqual(["shoes"]);
    expect(gaps[0]!.description).toBe("white sandals, juttis or kolhapuris");
    expect(gaps[0]!.unlocks).toBe(3);
  });

  it("describes pieces in everyday words", () => {
    const p = (name: string, colorName: "olive" | "rust" | "navy") => describePiece({ ...signatureOf([name]).pieces[0]!, colorName });
    expect(p("Olive overshirt", "olive")).toBe("an olive jacket or overshirt");
    expect(p("Indigo block-print kurta", "rust")).toBe("a rust kurta");
    expect(p("Charcoal trousers", "navy")).toBe("navy trousers");
    expect(p("Black oxfords", "navy")).toBe("navy formal shoes");
  });
});

describe("guardrails: one photo can't override weather or fit", () => {
  const NOW = new Date("2026-07-15T08:00:00Z");
  const base = (over: Partial<SolveInput>): SolveInput => ({
    items: ITEMS,
    occasion: "casual_hangout",
    weather: null,
    ignoreWeather: false,
    body: BODY,
    proof: buildProofIndex([]),
    weights: DEFAULT_WEIGHTS,
    now: NOW,
    ...over,
  });
  const shortsRef = { signature: signatureOf(["Navy tee", "Navy shorts", "White canvas sneakers"]), weight: 1.5, label: "Summer shorts" };

  it("the reference does pull its look up on a hot day", () => {
    const r = solve(base({ weather: summarize(WEATHER.hotHumid), inspiration: shortsRef }));
    expect(r.outfits[0]!.pieces.bottom?.name).toBe("Navy shorts");
  });

  it("a favourite shorts reference can't put shorts in a cold-day outfit", () => {
    const r = solve(base({ weather: summarize(WEATHER.cold), inspiration: shortsRef }));
    for (const o of r.outfits) expect(o.pieces.bottom?.category).not.toBe("shorts");
  });

  it("caps inspiration at neutral for a piece that fits badly", () => {
    // The beige khadi kurta is 8 cm tight in the chest for this body.
    const sig = signatureOf(["Beige khadi kurta", "White cotton pyjama", "Tan kolhapuris"]);
    const r = solve(
      base({ occasion: "festive_day", inspiration: { signature: sig, weight: 1.5, label: "Khadi" }, locks: { top: byName("Beige khadi kurta").id } }),
    );
    const o = r.outfits[0]!;
    expect(o.breakdown.inspiration).toBeLessThanOrEqual(0.5);
    expect(o.reasons.some((x) => x.text.includes("can't lift"))).toBe(true);
  });

  it("muted references have no effect", () => {
    const plain = solve(base({}));
    const muted = solve(base({ inspiration: { ...shortsRef, weight: 0 } }));
    expect(muted.outfits.map((o) => o.score)).toEqual(plain.outfits.map((o) => o.score));
  });
});

describe("learned taste in daily scoring", () => {
  const NOW = new Date("2026-07-15T08:00:00Z");
  const base = (over: Partial<SolveInput>): SolveInput => ({
    items: ITEMS,
    occasion: "casual_hangout",
    weather: null,
    ignoreWeather: false,
    body: BODY,
    proof: buildProofIndex([]),
    weights: DEFAULT_WEIGHTS,
    now: NOW,
    ...over,
  });
  // A model that strongly prefers Indian looks.
  const indianFan = (): TasteModel => {
    const weights = FEATURES.map((f) => (f.key === "indian" ? 4 : f.key === "western" ? -4 : 0));
    return { weights, center: FEATURES.map(() => 0.5), count: 40 };
  };

  it("does nothing until it has enough swipes", () => {
    const plain = solve(base({}));
    const weak = solve(base({ taste: { model: indianFan(), strength: 0 } }));
    expect(weak.outfits.map((o) => o.score)).toEqual(plain.outfits.map((o) => o.score));
    expect(weak.outfits[0]!.breakdown.taste).toBeNull();
  });

  it("at full strength it leans the ranking towards what you pick", () => {
    const indianShare = (r: ReturnType<typeof solve>) => r.outfits.filter((o) => o.pieces.top?.category === "kurta").length;
    const plain = solve(base({}));
    const leaned = solve(base({ taste: { model: indianFan(), strength: 1 } }));
    expect(indianShare(leaned)).toBeGreaterThan(indianShare(plain));
    expect(leaned.outfits[0]!.reasons.some((r) => r.kind === "taste")).toBe(true);
  });
});
