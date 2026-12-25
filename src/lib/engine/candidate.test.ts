import { describe, expect, it } from "vitest";
import { BODY, CANDIDATES, CLOSETS, ITEMS, named } from "./__fixtures__/fixtures";
import { evaluateCandidate, GAIN_SCALE, gainScale, POOR_FIT_CAP, SUITABILITY_WEIGHTS } from "./candidate";
import { NEUTRAL_FIT } from "./proportions";
import { gapContext } from "./gaps";
import { FEATURES } from "./style-features";
import type { TasteModel } from "./taste";

const W = CLOSETS.westernMinimal;
const K = CLOSETS.kurtaOnly;

describe("capsule diff", () => {
  it("counts new outfits and rescued pieces (navy chinos into a minimal western closet)", () => {
    const e = evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: W, body: BODY });
    expect(e.diff.looksBefore).toBe(2);
    expect(e.diff.outfitDelta).toBe(3);
    expect(e.diff.looksAfter).toBe(5);
    expect(e.diff.rescuedItemIds).toEqual([named(W, "Hot pink shirt").id]);
    expect(e.diff.duplicateOfId).toBeNull();
    expect(e.diff.itemsAfter).toBe(e.diff.itemsBefore + 1);
  });

  it("matches the Invest numbers for kolhapuris in a kurta-only closet", () => {
    const e = evaluateCandidate({ candidate: CANDIDATES.brownKolhapuris, items: K, body: BODY });
    expect(e.diff.looksBefore).toBe(0);
    expect(e.diff.outfitDelta).toBe(3);
    expect(e.diff.rescuedItemIds).toHaveLength(4);
    expect(e.diff.closesGaps.map((g) => g.key)).toEqual(expect.arrayContaining(["occasion:daily_errand", "occasion:casual_hangout", "occasion:festive_day"]));
    expect(e.diff.byOccasion.festive_day.after).toBeGreaterThan(e.diff.byOccasion.festive_day.before);
  });

  it("never reports a negative outfit change, for any fixture candidate and closet", () => {
    for (const items of [W, K, ITEMS]) {
      for (const candidate of Object.values(CANDIDATES)) {
        const e = evaluateCandidate({ candidate, items, body: BODY });
        expect(e.diff.outfitDelta).toBeGreaterThanOrEqual(0);
        expect(e.diff.looksAfter).toBeGreaterThanOrEqual(e.diff.looksBefore);
        for (const o of Object.values(e.diff.byOccasion)) expect(o.after).toBeGreaterThanOrEqual(o.before);
      }
    }
  });

  it("layers report looks they finish instead of new core outfits", () => {
    const e = evaluateCandidate({ candidate: CANDIDATES.oliveOvershirt, items: W, body: BODY });
    expect(e.diff.outfitDelta).toBe(0);
    expect(e.diff.finishes).toBe(2);
  });

  it("flags a duplicate and takes points off", () => {
    const tee = { ...CANDIDATES.tightTee, measurements: {} };
    const dup = evaluateCandidate({ candidate: tee, items: W, body: BODY });
    expect(dup.diff.duplicateOfId).toBe(named(W, "White tee").id);
    expect(dup.caveats).toContain("Very close to your White tee");
  });

  it("does not change the closet it was given", () => {
    const copy = structuredClone(ITEMS);
    evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: ITEMS, body: BODY });
    expect(ITEMS).toEqual(copy);
    expect(gapContext(ITEMS).coverage.totalLooks).toBe(77);
  });
});

describe("suitability", () => {
  it("is deterministic", () => {
    const a = evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: ITEMS, body: BODY });
    expect(evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: ITEMS, body: BODY })).toEqual(a);
  });

  it("a tight garment scores much lower on fit than one that fits", () => {
    const tight = evaluateCandidate({ candidate: CANDIDATES.tightTee, items: ITEMS, body: BODY });
    const good = evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: ITEMS, body: BODY });
    expect(tight.subscores.ease!).toBeLessThan(40);
    expect(good.subscores.ease!).toBeGreaterThanOrEqual(80);
    expect(tight.ease.checks.find((c) => c.dim === "chest")?.status).toBe("tight");
  });

  it("a garment that doesn't fit is never a buy, however many outfits it adds", () => {
    const tight = evaluateCandidate({ candidate: CANDIDATES.tightTee, items: ITEMS, body: BODY });
    expect(tight.band).toBe("pass");
    expect(tight.suitabilityPct).toBeLessThanOrEqual(45);
    expect(tight.caveats[0]).toMatch(/too tight at the chest/i);
    // Without a body profile the cap can't apply: fit is unknown, not bad.
    expect(evaluateCandidate({ candidate: CANDIDATES.tightTee, items: ITEMS, body: null }).caveats.join()).not.toMatch(/too tight/i);
  });

  it("flags a duplicate even when only one side has a type", () => {
    const owned = ITEMS.find((i) => i.name === "Olive overshirt")!;
    expect(owned.subCategory).toBeNull();
    const cand = { ...CANDIDATES.oliveOvershirt, subCategory: "button_down" };
    expect(evaluateCandidate({ candidate: cand, items: ITEMS, body: null }).diff.duplicateOfId).toBe(owned.id);
  });

  it("drops confidence and explains why when data is missing", () => {
    const noBody = evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: W, body: null });
    expect(noBody.subscores.ease).toBeNull();
    expect(noBody.confidence).toBe("medium");
    expect(noBody.caveats).toContain("No body measurements: fit not checked");
    const nothing = evaluateCandidate({ candidate: { ...CANDIDATES.navyChinos, colors: [] }, items: W, body: null });
    expect(nothing.confidence).toBe("low");
  });

  it("a loud piece that pairs with little scores below a versatile one", () => {
    const lime = evaluateCandidate({ candidate: CANDIDATES.limeShorts, items: ITEMS, body: BODY });
    const navy = evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: W, body: BODY });
    expect(lime.suitabilityPct).toBeLessThan(navy.suitabilityPct);
    expect(navy.band).not.toBe("pass");
  });

  it("taste only counts once learned", () => {
    const likesDark: TasteModel = { weights: FEATURES.map((f) => (f.key === "dark_bottom" ? 4 : 0)), center: FEATURES.map(() => 0.5), count: 40 };
    const off = evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: ITEMS, body: BODY, taste: { model: likesDark, strength: 0 } });
    const on = evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: ITEMS, body: BODY, taste: { model: likesDark, strength: 1 } });
    expect(off.subscores.taste).toBeNull();
    expect(on.subscores.taste!).toBeGreaterThan(60);
  });
});

describe("alternatives first", () => {
  it("prices the buy in value per ₹1,000 and ranks alternatives", () => {
    const e = evaluateCandidate({ candidate: CANDIDATES.brownKolhapuris, items: K, body: BODY, priceInr: 1200 });
    expect(e.value).toBeGreaterThan(0);
    expect(e.valuePer1000).toBeCloseTo(e.value / 1.2, 1);
    expect(e.alternatives.length).toBeLessThanOrEqual(3);
  });

  it("an overpriced buy is told a typical one does the same for less", () => {
    // Navy chinos usually cost ₹1,500–3,000 and do exactly the same for this closet.
    const pricey = evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: W, body: BODY, priceInr: 9000 });
    expect(pricey.alternatives.map((a) => a.title)).toContain("Navy chinos");
    expect(pricey.alternativeFirst).toBe(true);
    const cheap = evaluateCandidate({ candidate: CANDIDATES.navyChinos, items: W, body: BODY, priceInr: 300 });
    expect(cheap.alternativeFirst).toBe(false);
  });
});

describe("outfit gain is relative to the closet", () => {
  it("the same value is worth less to a closet that already has many looks", () => {
    expect(gainScale(0)).toBe(GAIN_SCALE);
    expect(gainScale(20)).toBe(GAIN_SCALE);
    expect(gainScale(400)).toBe(100);
  });

  it("gain is the smallest suitability weight, so outfit counts can't carry a buy alone", () => {
    const { gain, ...rest } = SUITABILITY_WEIGHTS;
    for (const w of Object.values(rest).filter((w) => w !== SUITABILITY_WEIGHTS.taste)) expect(gain).toBeLessThan(w);
  });
});

describe("measurement confidence", () => {
  it("a partly measured garment gives a less confident verdict and a fit pulled toward neutral", () => {
    const full = evaluateCandidate({ candidate: { ...CANDIDATES.navyChinos, fitConfidence: "high" }, items: W, body: BODY });
    const partial = evaluateCandidate({ candidate: { ...CANDIDATES.navyChinos, fitConfidence: "low" }, items: W, body: BODY });
    expect(full.subscores.ease).not.toBeNull();
    expect(full.confidence).toBe("high");
    expect(partial.confidence).toBe("medium");
    expect(partial.caveats.join(" ")).toMatch(/rough guide/);
    const neutral = NEUTRAL_FIT * 100;
    expect(Math.abs(partial.subscores.ease! - neutral)).toBeLessThanOrEqual(Math.abs(full.subscores.ease! - neutral));
  });

  it("still caps a measured tight fit, even with few measurements", () => {
    const tight = evaluateCandidate({ candidate: { ...CANDIDATES.tightTee, fitConfidence: "low" }, items: ITEMS, body: BODY });
    expect(tight.suitabilityPct).toBeLessThanOrEqual(POOR_FIT_CAP);
  });
});
