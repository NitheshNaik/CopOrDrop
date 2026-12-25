import { describe, expect, it } from "vitest";
import { confirmedFieldPaths, fieldErrors, itemFieldsSchema, mergeConfirmed, withFitConfidence } from "./validation";

const base = { name: "White linen kurta", category: "kurta" };

describe("itemFieldsSchema", () => {
  it("fills defaults for a minimal item", () => {
    const parsed = itemFieldsSchema.parse(base);
    expect(parsed).toMatchObject({
      name: "White linen kurta",
      sub_category: null,
      occasion_bands: [],
      wear_test_status: "core_staple",
      garment_specs: { measurements_cm: {}, size: null, fit_confidence: null },
    });
  });

  it("trims text and turns blanks into null", () => {
    const parsed = itemFieldsSchema.parse({ ...base, name: "  Kurta  ", craft_origin: "   ", tailoring_note: "" });
    expect(parsed.name).toBe("Kurta");
    expect(parsed.craft_origin).toBeNull();
    expect(parsed.tailoring_note).toBeNull();
  });

  it("dedupes occasion bands", () => {
    const parsed = itemFieldsSchema.parse({ ...base, occasion_bands: ["festive_day", "festive_day"] });
    expect(parsed.occasion_bands).toEqual(["festive_day"]);
  });

  it("rejects an empty name and unknown category with field paths", () => {
    const result = itemFieldsSchema.safeParse({ name: " ", category: "saree" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = fieldErrors(result.error);
      expect(errors.name).toBe("Give it a name");
      expect(errors.category).toBe("Choose a category");
    }
  });

  it("enforces closed sub-category lists", () => {
    expect(itemFieldsSchema.safeParse({ ...base, category: "ethnic_bottom", sub_category: "palazzo" }).success).toBe(true);
    const bad = itemFieldsSchema.safeParse({ ...base, category: "ethnic_bottom", sub_category: "jeans" });
    expect(bad.success).toBe(false);
    // Kurtas are long or short, nothing else.
    expect(itemFieldsSchema.safeParse({ ...base, sub_category: "short_kurta" }).success).toBe(true);
    expect(itemFieldsSchema.safeParse({ ...base, sub_category: "angrakha" }).success).toBe(false);
    // Open categories accept short free text.
    expect(itemFieldsSchema.safeParse({ ...base, category: "shirt", sub_category: "Oxford" }).success).toBe(true);
  });

  it("rejects measurements that don't belong to the category", () => {
    const result = itemFieldsSchema.safeParse({
      ...base,
      garment_specs: { measurements_cm: { chest_flat: 56, inseam: 80 } },
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(Object.keys(fieldErrors(result.error))).toEqual(["garment_specs.measurements_cm.inseam"]);
  });

  it("rejects non-positive or absurd measurements", () => {
    expect(itemFieldsSchema.safeParse({ ...base, garment_specs: { measurements_cm: { chest_flat: 0 } } }).success).toBe(false);
    expect(itemFieldsSchema.safeParse({ ...base, garment_specs: { measurements_cm: { length: 400 } } }).success).toBe(false);
  });

  it("allows a size only on shoes", () => {
    const size = { system: "UK", value: 9 };
    expect(itemFieldsSchema.safeParse({ ...base, category: "shoes", garment_specs: { size } }).success).toBe(true);
    expect(itemFieldsSchema.safeParse({ ...base, garment_specs: { size } }).success).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(itemFieldsSchema.safeParse({ ...base, wear_count: 99 }).success).toBe(false);
  });
});

describe("withFitConfidence", () => {
  it("replaces client-sent confidence with the computed value", () => {
    const parsed = itemFieldsSchema.parse({
      ...base,
      garment_specs: { measurements_cm: { chest_flat: 56 }, fit_confidence: "high" },
    });
    expect(withFitConfidence(parsed.category, parsed.garment_specs).fit_confidence).toBe("low");
  });
});

describe("confirmed fields", () => {
  it("records only the fields the user actually set", () => {
    const parsed = itemFieldsSchema.parse({
      ...base,
      occasion_bands: ["festive_day"],
      garment_specs: { measurements_cm: { chest_flat: 56 }, fabric: { stretch: "none" } },
    });
    expect(confirmedFieldPaths(parsed)).toEqual([
      "category",
      "garment_specs.fabric.stretch",
      "garment_specs.measurements_cm.chest_flat",
      "name",
      "occasion_bands",
      "wear_test_status",
    ]);
  });

  it("never drops a previously confirmed field when merging", () => {
    expect(mergeConfirmed(["name", "craft_origin"], ["name", "category"])).toEqual(["category", "craft_origin", "name"]);
  });
});
