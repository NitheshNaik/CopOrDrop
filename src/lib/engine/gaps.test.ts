import { describe, expect, it } from "vitest";
import { CLOSETS, ITEMS, byName, named } from "./__fixtures__/fixtures";
import { analyzeCoverage, evaluateStaple, gapContext, similarOwned } from "./gaps";
import { STAPLES } from "./staples";

const staple = (id: string) => {
  const s = STAPLES.find((x) => x.key === `staple:${id}`);
  if (!s) throw new Error(id);
  return s;
};

describe("coverage", () => {
  it("counts distinct valid looks per occasion on the 25-piece closet", () => {
    const c = analyzeCoverage(ITEMS);
    expect(c.totalLooks).toBe(77);
    expect(c.looks).toEqual({ daily_errand: 20, work_smart: 10, casual_hangout: 59, festive_day: 12, wedding_evening: 3 });
    expect(c.orphans).toEqual([]);
    expect(c.usage[byName("Khaki chinos").id]).toBe(21);
    // Layers count the looks they can finish.
    expect(c.usage[byName("Olive overshirt").id]).toBe(59);
  });

  it("never counts rain-sensitive shoes as monsoon-ready", () => {
    const c = analyzeCoverage(ITEMS);
    expect(c.rainReadyLooks.daily_errand).toBe(12);
    expect(c.rainReadyLooks.work_smart).toBe(0);
  });

  it("finds orphans with no partner and explains the missing slot", () => {
    const c = analyzeCoverage(CLOSETS.kurtaOnly);
    expect(c.totalLooks).toBe(0);
    expect(c.orphans).toHaveLength(4);
    expect(c.orphans.every((o) => o.cause === "no_partner")).toBe(true);
    expect(c.orphans.find((o) => o.name === "White pyjama")!.reason).toContain("no shoes");
  });

  it("finds colour orphans", () => {
    const c = analyzeCoverage(CLOSETS.westernMinimal);
    expect(c.totalLooks).toBe(2);
    expect(c.orphans.map((o) => [o.name, o.cause])).toEqual([
      ["Bright green chinos", "colour"],
      ["Hot pink shirt", "colour"],
    ]);
  });

  it("ignores archived pieces", () => {
    const archived = CLOSETS.westernMinimal.map((i) => (i.name === "White tee" ? { ...i, wearTestStatus: "archived" as const } : i));
    expect(analyzeCoverage(archived).totalLooks).toBe(1);
  });
});

describe("gaps", () => {
  it("treats tagged occasions and everyday ones as functional", () => {
    const { gaps } = gapContext(CLOSETS.westernMinimal);
    const byKey = Object.fromEntries(gaps.map((g) => [g.key, g.functional]));
    expect(byKey).toEqual({
      "variety:daily_errand": false,
      "occasion:work_smart": true,
      "variety:casual_hangout": false,
      "occasion:festive_day": false,
      "occasion:wedding_evening": false,
      layer: true,
    });
  });

  it("marks a festive gap functional once something is tagged festive", () => {
    const { gaps } = gapContext(CLOSETS.kurtaOnly);
    expect(gaps.find((g) => g.key === "occasion:festive_day")?.functional).toBe(true);
  });
});

describe("staple simulation", () => {
  it("computes exact unlocks, rescues and closed gaps", () => {
    const ctx = gapContext(CLOSETS.kurtaOnly);
    const k = evaluateStaple(staple("brown_kolhapuris"), ctx);
    expect(k.newLooks).toBe(3);
    expect(k.rescued).toHaveLength(4);
    expect(k.closes).toEqual(["occasion:daily_errand", "occasion:casual_hangout", "occasion:festive_day"]);
    expect(k.duplicateOf).toBeNull();
  });

  it("respects formality: floaters don't complete a kurta look", () => {
    const ctx = gapContext(CLOSETS.kurtaOnly);
    expect(evaluateStaple(staple("rubber_floaters"), ctx).newLooks).toBe(0);
  });

  it("rescues a colour orphan with a neutral", () => {
    const ctx = gapContext(CLOSETS.westernMinimal);
    const navy = evaluateStaple(staple("navy_chinos"), ctx);
    expect(navy.newLooks).toBe(3);
    expect(navy.rescued).toEqual([named(CLOSETS.westernMinimal, "Hot pink shirt").id]);
    expect(navy.closes).toContain("occasion:work_smart");
  });

  it("layers finish looks instead of adding them", () => {
    const ctx = gapContext(CLOSETS.westernMinimal);
    const o = evaluateStaple(staple("olive_overshirt"), ctx);
    expect(o).toMatchObject({ newLooks: 0, finishes: 2, closes: ["layer"] });
  });

  it("flags staples you already own, but keeps denim and chinos apart", () => {
    expect(similarOwned(ITEMS, staple("white_oxford_shirt"))?.name).toBe("White oxford shirt");
    expect(similarOwned(ITEMS, staple("dark_indigo_jeans"))?.name).toBe("Indigo jeans");
    expect(similarOwned(ITEMS, staple("navy_chinos"))).toBeNull();
    expect(similarOwned(ITEMS, staple("ivory_juttis"))).toBeNull();
  });

  it("is deterministic and never mutates the closet", () => {
    const before = JSON.stringify(CLOSETS.westernMinimal);
    const a = STAPLES.map((s) => evaluateStaple(s, gapContext(CLOSETS.westernMinimal)));
    const b = STAPLES.map((s) => evaluateStaple(s, gapContext(CLOSETS.westernMinimal)));
    expect(a).toEqual(b);
    expect(JSON.stringify(CLOSETS.westernMinimal)).toBe(before);
  });
});

describe("partners", () => {
  it("counts the owned pieces a staple is worn with", () => {
    const ctx = gapContext(CLOSETS.westernMinimal);
    // Navy chinos: 3 tops (white tee, black tee, pink shirt) + sneakers.
    expect(evaluateStaple(staple("navy_chinos"), ctx).partners).toBe(4);
  });
});
