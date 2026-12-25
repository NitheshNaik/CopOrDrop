import { describe, expect, it } from "vitest";
import { referenceMetaSchema, referencePatchSchema } from "./validation";

describe("reference validation", () => {
  it("defaults occasion and weight on upload and trims the label", () => {
    expect(referenceMetaSchema.parse({ label: "  Rust kurta  " })).toEqual({ label: "Rust kurta", occasion_tag: null, weight: 1 });
  });
  it("only accepts muted, normal or favourite weights", () => {
    expect(referenceMetaSchema.safeParse({ label: "x", weight: 2 }).success).toBe(false);
    expect(referencePatchSchema.safeParse({ weight: 1.5 }).success).toBe(true);
    expect(referencePatchSchema.safeParse({ weight: 0.7 }).success).toBe(false);
  });
  it("rejects empty patches and unknown fields", () => {
    expect(referencePatchSchema.safeParse({}).success).toBe(false);
    expect(referencePatchSchema.safeParse({ signature_confirmed: true }).success).toBe(false);
  });
  it("needs one garment per slot in a signature edit", () => {
    const g = (category: string, color = "white") => ({ category, sub_category: null, color, visual_weight: "plain" });
    expect(referencePatchSchema.safeParse({ signature: { garments: [g("kurta"), g("ethnic_bottom")], vibes: ["classic"] } }).success).toBe(true);
    const twoTops = referencePatchSchema.safeParse({ signature: { garments: [g("kurta"), g("shirt")], vibes: [] } });
    expect(twoTops.success).toBe(false);
    expect(referencePatchSchema.safeParse({ signature: { garments: [g("kurta", "chartreuse")], vibes: [] } }).success).toBe(false);
  });
});

describe("reference validation messages", () => {
  it("explains a bad weight in words", () => {
    const r = referenceMetaSchema.safeParse({ label: "x", weight: 3 });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.message).toBe("Choose muted, normal or favourite");
  });
});
