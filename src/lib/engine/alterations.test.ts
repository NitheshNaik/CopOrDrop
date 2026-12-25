import { describe, expect, it } from "vitest";
import { BODY, CLOSETS, ITEMS, named } from "./__fixtures__/fixtures";
import { buyOptions, dyeable, dyeOptions, rankOptions, replacementFor, tailorOptions, tailorPlan, tailorVsBuy } from "./alterations";
import { gapContext } from "./gaps";

const W = CLOSETS.westernMinimal;

describe("buy options", () => {
  it("skips duplicates and dismissed staples", () => {
    const ctx = gapContext(ITEMS);
    const keys = buyOptions(ctx).map((o) => o.key);
    expect(keys).not.toContain("staple:white_oxford_shirt");
    expect(keys).toContain("staple:white_tee");
    expect(buyOptions(ctx, new Set(["staple:white_tee"])).map((o) => o.key)).not.toContain("staple:white_tee");
  });

  it("values functional fixes above plain new looks", () => {
    const ctx = gapContext(CLOSETS.kurtaOnly);
    const k = buyOptions(ctx).find((o) => o.key === "staple:brown_kolhapuris")!;
    // 3 looks + 4 rescues × 3 + 3 functional gaps × 8
    expect(k.value).toBe(39);
    expect(k.functional).toBe(true);
    expect(k.valuePer1000).toBe(27.86);
  });
});

describe("tailoring", () => {
  it("plans fixable work with costs and keeps unfixable issues apart", () => {
    const jeans = tailorPlan(named(W, "Indigo jeans"), BODY)!;
    expect(jeans.fixable.map((s) => s.action)).toEqual(["shorten"]);
    expect(jeans.cost).toEqual([150, 300]);
    expect(jeans.fitAfter).toBeGreaterThan(jeans.fitBefore!);
    const tee = tailorPlan(named(W, "White tee"), BODY)!;
    expect(tee.fixable).toEqual([]);
    expect(tee.unfixable.map((s) => s.dim)).toEqual(["chest"]);
  });

  it("only offers tailoring that actually improves fit, and none without a body profile", () => {
    const ctx = gapContext(W);
    expect(tailorOptions(ctx, BODY).map((o) => o.itemId)).toEqual([named(W, "Indigo jeans").id]);
    expect(tailorOptions(ctx, null)).toEqual([]);
  });

  it("recommends tailoring when cheap and replacing when it can't be fixed", () => {
    const rows = tailorVsBuy(gapContext(W), BODY);
    expect(rows.map((r) => [r.name, r.verdict])).toEqual([
      ["Indigo jeans", "tailor"],
      ["White tee", "replace"],
    ]);
    expect(replacementFor(named(W, "White tee"))?.name).toBe("White tee");
  });
});

describe("dye", () => {
  it("only dyes solid natural fabrics that aren't already dark", () => {
    expect(dyeable(named(W, "Bright green chinos"), 0)).toBe(true);
    expect(dyeable(named(W, "Black tee"), 0)).toBe(false);
    expect(dyeable(named(W, "Indigo jeans"), 0)).toBe(false);
    expect(dyeable(named(CLOSETS.kurtaOnly, "Indigo block-print kurta"), 0)).toBe(false);
    expect(dyeable(named(W, "Bright green chinos"), 5)).toBe(false);
  });

  it("re-counts looks as if dyed and rescues the orphan", () => {
    const opts = dyeOptions(gapContext(W));
    const chinos = opts.find((o) => o.itemId === named(W, "Bright green chinos").id)!;
    expect(chinos).toMatchObject({ kind: "dye", newLooks: 1, rescued: [chinos.itemId], costInr: [300, 600] });
  });
});

describe("ranking", () => {
  it("puts functional fixes first, then impact per rupee", () => {
    const ctx = gapContext(W);
    const ranked = rankOptions([...buyOptions(ctx), ...tailorOptions(ctx, BODY), ...dyeOptions(ctx)]);
    const firstNonFunctional = ranked.findIndex((o) => !o.functional);
    expect(ranked.slice(0, firstNonFunctional).every((o) => o.functional)).toBe(true);
    expect(ranked.slice(firstNonFunctional).some((o) => o.functional)).toBe(false);
    expect(ranked.slice(0, 2).map((o) => o.key).sort()).toEqual(["staple:beige_chinos", "staple:navy_chinos"]);
  });
});
