import { describe, expect, it } from "vitest";
import { BODY, byName } from "./__fixtures__/fixtures";
import { targetBand } from "./ease-bands";
import { computeRatios, easeChecks, fitScore, styleTips, tailoringSuggestions, trustedFit, verticalBalance } from "./proportions";
import type { EngineItem } from "./types";

describe("computeRatios", () => {
  it("computes deltas and ratios deterministically", () => {
    expect(computeRatios(BODY)).toEqual({ chestToWaistDelta: 14, shoulderToHipRatio: 1.38, legToHeightRatio: 0.451 });
  });

  it("returns nulls for missing optional measurements", () => {
    const r = computeRatios({ ...BODY, inseamCm: null, shoulderWidthCm: null });
    expect(r.legToHeightRatio).toBeNull();
    expect(r.shoulderToHipRatio).toBeNull();
    expect(r.chestToWaistDelta).toBe(14);
  });

  it("gives neckline and rise tips in styling language", () => {
    const tips = styleTips(computeRatios(BODY));
    expect(tips.some((t) => t.topic === "neckline" && t.text.includes("V-necks"))).toBe(true);
    expect(tips.some((t) => t.topic === "rise")).toBe(true);
    const all = tips.map((t) => t.text).join(" ").toLowerCase();
    for (const word of ["fat", "thin", "flaw", "problem", "hide", "slimming"]) expect(all).not.toContain(word);
  });
});

describe("easeChecks", () => {
  it("doubles flat widths and checks woven shirt chest against the relaxed band", () => {
    const chest = easeChecks(byName("White oxford shirt"), BODY).find((c) => c.dim === "chest")!;
    expect(chest).toMatchObject({ garmentCm: 112, ease: 14, band: [12, 20], status: "ok" });
  });

  it("lets knits sit closer than wovens", () => {
    const tee = easeChecks(byName("Navy tee"), BODY).find((c) => c.dim === "chest")!;
    expect(tee).toMatchObject({ ease: 8, status: "ok" });
    const asWoven = easeChecks({ ...byName("Navy tee"), category: "shirt", stretch: "none" }, BODY).find((c) => c.dim === "chest")!;
    expect(asWoven.status).toBe("tight");
  });

  it("flags a zero-stretch khadi kurta with too little ease as tight", () => {
    const chest = easeChecks(byName("Beige khadi kurta"), BODY).find((c) => c.dim === "chest")!;
    expect(chest).toMatchObject({ ease: 6, status: "tight" });
  });

  it("skips waist ease on drawstring ethnic bottoms", () => {
    const dims = easeChecks(byName("White cotton pyjama"), BODY).map((c) => c.dim);
    expect(dims).not.toContain("waist");
    expect(dims).toContain("seat");
  });

  it("skips dimensions with missing garment or body measurements (never penalised)", () => {
    expect(easeChecks(byName("Rubber floaters"), BODY)).toEqual([]);
    expect(fitScore([])).toBeNull();
    const noArm = easeChecks(byName("White oxford shirt"), { ...BODY, armLengthCm: null }).map((c) => c.dim);
    expect(noArm).not.toContain("sleeve");
  });

  it("widens the band for fluid drape and requires positive ease for structured woven", () => {
    const base = { category: "shirt" as const, subCategory: null, dim: "chest" as const, fit: "tailored" as const, stretch: "none" };
    const fluid = targetBand({ ...base, drape: "fluid" })!;
    expect(fluid[0]).toBe(8);
    expect(fluid[1]).toBeCloseTo(14.4);
    expect(targetBand({ ...base, fit: "tailored", stretch: "slight", drape: "structured" })![0]).toBe(6);
  });
});

describe("fitScore and tailoring", () => {
  it("scores 1 when everything is in band and penalises tight more than loose", () => {
    const ok = easeChecks(byName("White oxford shirt"), BODY);
    expect(fitScore(ok)).toBe(1);
    const mk = (status: "tight" | "loose", ease: number) =>
      fitScore([{ dim: "chest", garmentCm: 0, bodyCm: 0, ease, band: [10, 20], status }])!;
    expect(mk("tight", 7)).toBeLessThan(mk("loose", 23));
  });

  it("suggests taking in a loose overshirt and hemming long trousers", () => {
    const over = byName("Olive overshirt");
    const s = tailoringSuggestions(over, easeChecks(over, BODY));
    expect(s).toContainEqual(expect.objectContaining({ dim: "chest", action: "take_in", text: "Take in the chest by about 2 cm" }));

    const longTrousers: EngineItem = { ...byName("Charcoal trousers"), measurements: { inseam: 86 } };
    expect(tailoringSuggestions(longTrousers, easeChecks(longTrousers, BODY))[0]).toMatchObject({ action: "shorten" });
  });
});

describe("verticalBalance", () => {
  it("prefers thirds over a half-and-half split", () => {
    expect(verticalBalance(175, 92)).toBeGreaterThan(0.8); // long kurta ≈ 0.64 of the figure
    expect(verticalBalance(175, 76)).toBeLessThan(0.4); // hip-length shirt ≈ 0.53, untucked
    expect(verticalBalance(175, 72)).toBeLessThan(verticalBalance(175, 48)); // ≈ 0.5 is the most static split
  });
});

describe("trustedFit", () => {
  it("trusts complete measurements fully and pulls partial ones toward neutral", () => {
    expect(trustedFit(0.2, "high")).toBe(0.2);
    expect(trustedFit(0.2, null)).toBe(0.2);
    expect(trustedFit(0.2, "medium")).toBe(0.33);
    expect(trustedFit(0.2, "low")).toBe(0.45);
    expect(trustedFit(1, "low")).toBe(0.85);
    expect(trustedFit(null, "low")).toBeNull();
  });
});
