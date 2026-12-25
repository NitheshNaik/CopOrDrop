import { describe, expect, it } from "vitest";
import { changeCategory, convertDraftUnit, draftFromItem, draftToPayload, emptyDraft, type DraftSource } from "./draft";
import { itemFieldsSchema } from "./validation";

const kurta: DraftSource = {
  name: "Ivory kurta",
  category: "kurta",
  subCategory: null,
  occasionBands: ["festive_day"],
  visualWeight: "subtle_weave",
  craftOrigin: "chanderi",
  tailoringNote: null,
  wearTestStatus: "core_staple",
  garmentSpecs: {
    measurements_cm: { chest_flat: 55.9, length: 102 },
    size: null,
    fabric: { primary: "silk-cotton", stretch: "none", drape: "fluid" },
  },
};

describe("draft round trip", () => {
  it("produces a payload the server schema accepts", () => {
    const { payload, errors } = draftToPayload(draftFromItem(kurta, "cm"));
    expect(errors).toEqual({});
    const parsed = itemFieldsSchema.parse(payload);
    // Untouched values keep their exact stored cm.
    expect(parsed.garment_specs.measurements_cm).toEqual({ chest_flat: 55.9, length: 102 });
    expect(parsed.garment_specs.fabric).toMatchObject({ primary: "silk-cotton", stretch: "none", weight_tier: null });
  });

  it("shows stored cm in inches when the unit is in", () => {
    expect(draftFromItem(kurta, "in").measurements).toEqual({ chest_flat: "22", length: "40.25" });
  });
});

describe("no rounding drift", () => {
  it("keeps exact cm after toggling units back and forth without editing", () => {
    const d = convertDraftUnit(convertDraftUnit(draftFromItem({ ...kurta, garmentSpecs: { ...kurta.garmentSpecs, measurements_cm: { chest_flat: 56.3 } } }, "cm"), "in"), "cm");
    expect(draftToPayload(d).payload.garment_specs).toMatchObject({ measurements_cm: { chest_flat: 56.3 } });
  });

  it("uses the newly typed value once a field is edited", () => {
    const d = draftFromItem(kurta, "cm");
    d.measurements.chest_flat = "57";
    expect(draftToPayload(d).payload.garment_specs).toMatchObject({ measurements_cm: { chest_flat: 57, length: 102 } });
  });
});

describe("convertDraftUnit", () => {
  it("converts typed values and keeps junk untouched", () => {
    const d = { ...emptyDraft("cm"), category: "kurta" as const, measurements: { chest_flat: "56", length: "abc" } };
    expect(convertDraftUnit(d, "in").measurements).toEqual({ chest_flat: "22", length: "abc" });
    expect(convertDraftUnit(d, "cm")).toBe(d);
  });
});

describe("changeCategory", () => {
  it("drops measurements that don't apply and invalid sub-categories", () => {
    const d = { ...emptyDraft("cm"), category: "pants" as const, measurements: { waist_flat: "40", inseam: "80" } };
    const asBottom = changeCategory(d, "ethnic_bottom");
    expect(asBottom.measurements).toEqual({ waist_flat: "40" });

    const shoes = changeCategory({ ...emptyDraft("cm"), category: "shoes", sub_category: "loafers" }, "kurta");
    expect(shoes.sub_category).toBe("");

    const kurta = changeCategory({ ...emptyDraft("cm"), category: "kurta", sub_category: "long_kurta" }, "shirt");
    expect(kurta.sub_category).toBe("");

    const freeText = changeCategory({ ...emptyDraft("cm"), category: "shirt", sub_category: "Oxford" }, "tshirt");
    expect(freeText.sub_category).toBe("Oxford");
  });
});

describe("draftToPayload errors", () => {
  it("reports bad measurements and shoe sizes by field path", () => {
    const d = { ...emptyDraft("cm"), name: "x", category: "shoes" as const, measurements: { insole_length: "0" }, size_value: "nine" };
    expect(draftToPayload(d).errors).toEqual({
      "garment_specs.measurements_cm.insole_length": "Must be more than 0",
      "garment_specs.size": "Enter a shoe size like 9 or 42",
    });
  });

  it("includes a valid shoe size", () => {
    const d = { ...emptyDraft("cm"), name: "Kolhapuris", category: "shoes" as const, size_system: "EU", size_value: "42,5" };
    expect(draftToPayload(d).payload.garment_specs).toMatchObject({ size: { system: "EU", value: 42.5 } });
  });
});
