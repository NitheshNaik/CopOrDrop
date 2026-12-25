import { describe, expect, it } from "vitest";
import { byName } from "./__fixtures__/fixtures";
import { FEATURE_COUNT, FEATURES, piecesFromItems, styleFeatures } from "./style-features";

const f = (names: string[]) => {
  const v = styleFeatures(piecesFromItems(names.map(byName)));
  return Object.fromEntries(FEATURES.map((x, i) => [x.key, v[i]]));
};

describe("style features", () => {
  it("has one named value per feature, all within 0–1", () => {
    const v = styleFeatures(piecesFromItems(["White oxford shirt", "Khaki chinos", "Tan suede loafers"].map(byName)));
    expect(v).toHaveLength(FEATURE_COUNT);
    for (const x of v) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
    }
  });

  it("reads Indian, Western and fusion looks", () => {
    expect(f(["White chikankari kurta", "White cotton pyjama", "Tan kolhapuris"])).toMatchObject({ indian: 1, western: 0, fusion: 0 });
    expect(f(["White oxford shirt", "Indigo jeans", "White canvas sneakers"])).toMatchObject({ indian: 0, fusion: 0 });
    expect(f(["Indigo block-print kurta", "Indigo jeans", "White canvas sneakers"]).fusion).toBe(1);
  });

  it("reads palette, contrast, layering and statement pieces", () => {
    const allWhite = f(["White chikankari kurta", "White cotton pyjama", "Tan kolhapuris"]);
    expect(allWhite).toMatchObject({ neutral_share: 1, monochrome: 1, dark_bottom: 0 });
    expect(allWhite.contrast).toBeLessThan(0.02);
    const contrast = f(["White oxford shirt", "Charcoal trousers", "Black oxfords", "Mustard Nehru jacket"]);
    expect(contrast.contrast).toBeGreaterThan(0.6);
    expect(contrast).toMatchObject({ layered: 1, dark_bottom: 1 });
    expect(f(["Indigo block-print kurta", "White cotton pyjama", "Gold embroidered juttis"]).statement).toBe(1);
  });
});
