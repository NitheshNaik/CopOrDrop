import { describe, expect, it } from "vitest";
import { buildSignature, namedLab, referenceJsonSchema, referenceResultSchema } from "./tag-schema";

const result = referenceResultSchema.parse({
  garments: [
    { category: "kurta", sub_category: null, color: "rust", visual_weight: "plain" },
    { category: "ethnic_bottom", sub_category: "pyjama", color: "white", visual_weight: "plain" },
    { category: "shoes", sub_category: "sandals_juttis_kolhapuris", color: "tan", visual_weight: "plain" },
    { category: "shirt", sub_category: "sneakers", color: "white", visual_weight: "plain" },
  ],
  vibes: ["ethnic_traditional", "earthy"],
  occasion: "festive_day",
});

describe("reference signature", () => {
  it("keeps one piece per slot and only valid sub-categories", () => {
    const sig = buildSignature(result, []);
    expect(sig.pieces.map((p) => [p.slot, p.category, p.subCategory])).toEqual([
      ["top", "kurta", null],
      ["bottom", "ethnic_bottom", "pyjama"],
      ["shoes", "shoes", "sandals_juttis_kolhapuris"],
    ]);
    expect(sig.occasion).toBe("festive_day");
  });

  it("snaps a named colour to the photo's real shade when close, else keeps the name's colour", () => {
    const rust = namedLab("rust");
    const photoRust = { role: "dominant" as const, hex: "#9c4a27", lab: { l: rust.l - 3, a: rust.a + 2, b: rust.b - 2 }, share: 0.4 };
    const farGreen = { role: "accent" as const, hex: "#2fbf3a", lab: { l: 68, a: -60, b: 55 }, share: 0.1 };
    const sig = buildSignature(result, [photoRust, farGreen]);
    expect(sig.pieces[0]!.lab).toEqual(photoRust.lab);
    expect(sig.pieces[0]!.hex).toBe("#9c4a27");
    expect(sig.pieces[1]!.lab).toEqual(namedLab("white"));
  });

  it("asks the model only for names from fixed lists", () => {
    const s = referenceJsonSchema();
    expect(s.properties.garments.items.properties.color.enum).toContain("mustard");
    expect(s.properties.vibes.minItems).toBe(2);
    expect(s.properties.garments.items.properties.category.enum).not.toContain("accessory");
  });

  it("rejects colours and vibes outside the lists", () => {
    expect(referenceResultSchema.safeParse({ ...result, vibes: ["cottagecore"] }).success).toBe(false);
    expect(
      referenceResultSchema.safeParse({ ...result, garments: [{ category: "kurta", sub_category: null, color: "chartreuse", visual_weight: "plain" }] }).success,
    ).toBe(false);
  });
});
