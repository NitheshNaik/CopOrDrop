import { describe, expect, it } from "vitest";
import type { GarmentSpecs } from "@/lib/wardrobe/validation";
import { acceptAllSuggestions, acceptSuggestion, dismissSuggestion, planTagApplication, untouchedAiPaths, type TaggableItem } from "./suggestions";
import type { TagResult } from "./tag-schema";

const specs = (fabric: Partial<GarmentSpecs["fabric"]> = {}): GarmentSpecs => ({
  measurements_cm: {},
  size: null,
  fit_confidence: null,
  fabric: { primary: null, blend_notes: null, weight_tier: null, stretch: null, drape: null, shrinkage_risk: null, ...fabric },
});

const item = (over: Partial<TaggableItem> = {}): TaggableItem => ({
  category: "kurta",
  subCategory: null,
  visualWeight: null,
  craftOrigin: null,
  occasionBands: [],
  garmentSpecs: specs(),
  userConfirmedFields: ["category", "name", "wear_test_status"],
  aiSuggestions: null,
  ...over,
});

const tag: TagResult = {
  sub_category: "long_kurta",
  visual_weight: "block_print",
  craft_origin: "kalamkari",
  fabric_primary: "cotton",
  weight_tier: "light",
  stretch: "none",
  drape: "fluid",
  occasion_bands: ["festive_day", "casual_hangout"],
  confidence: "medium",
};

const NOW = new Date("2026-12-22T12:00:00Z");

describe("planTagApplication", () => {
  it("fills every empty, unconfirmed field and records it as AI-filled", () => {
    const { patch, suggestions } = planTagApplication(item(), tag, "m", NOW);
    expect(patch).toMatchObject({
      subCategory: "long_kurta",
      visualWeight: "block_print",
      craftOrigin: "kalamkari",
      occasionBands: ["festive_day", "casual_hangout"],
      garmentSpecs: { fabric: { primary: "cotton", weight_tier: "light", stretch: "none", drape: "fluid" } },
    });
    expect(Object.keys(suggestions.filled)).toHaveLength(8);
    expect(suggestions.proposals).toEqual({});
    expect(suggestions).toMatchObject({ model: "m", confidence: "medium", createdAt: NOW.toISOString() });
  });

  it("never changes a confirmed field; a different value becomes a proposal", () => {
    const it = item({
      craftOrigin: "khadi",
      visualWeight: "block_print",
      userConfirmedFields: ["craft_origin", "visual_weight"],
    });
    const { patch, suggestions } = planTagApplication(it, tag, "m", NOW);
    expect(patch.craftOrigin).toBeUndefined();
    expect(patch.visualWeight).toBeUndefined();
    expect(suggestions.proposals).toEqual({ craft_origin: "kalamkari" }); // same value → no proposal
    expect(suggestions.filled.craft_origin).toBeUndefined();
  });

  it("protects confirmed nested fabric fields", () => {
    const it = item({ garmentSpecs: specs({ stretch: "slight" }), userConfirmedFields: ["garment_specs.fabric.stretch"] });
    const { patch, suggestions } = planTagApplication(it, tag, "m", NOW);
    expect(patch.garmentSpecs?.fabric.stretch).toBe("slight");
    expect(suggestions.proposals).toEqual({ "garment_specs.fabric.stretch": "none" });
  });

  it("leaves unconfirmed values that the AI did not write", () => {
    const { patch } = planTagApplication(item({ craftOrigin: "ikat" }), tag, "m", NOW);
    expect(patch.craftOrigin).toBeUndefined();
  });

  it("overwrites its own earlier fill on a re-run", () => {
    const first = item({
      craftOrigin: "khadi",
      aiSuggestions: { model: "m", createdAt: "x", confidence: "low", filled: { craft_origin: "khadi" }, proposals: {} },
    });
    const { patch, suggestions } = planTagApplication(first, tag, "m", NOW);
    expect(patch.craftOrigin).toBe("kalamkari");
    expect(suggestions.filled.craft_origin).toBe("kalamkari");
  });

  it("drops sub-categories outside a closed list and ignores nulls", () => {
    const bottom = item({ category: "ethnic_bottom" });
    const { patch, suggestions } = planTagApplication(bottom, { ...tag, sub_category: "jeans", craft_origin: null }, "m", NOW);
    expect(patch.subCategory).toBeUndefined();
    expect(patch.craftOrigin).toBeUndefined();
    expect(suggestions.filled.sub_category).toBeUndefined();
  });
});

describe("accept / dismiss", () => {
  const applied = () => {
    const base = item({ craftOrigin: "khadi", userConfirmedFields: ["craft_origin"] });
    const { patch, suggestions } = planTagApplication(base, tag, "m", NOW);
    return { ...base, ...patch, aiSuggestions: suggestions };
  };

  it("accepting a fill confirms it", () => {
    const r = acceptSuggestion(applied(), "visual_weight")!;
    expect(r.confirmed).toContain("visual_weight");
    expect(r.suggestions.filled.visual_weight).toBeUndefined();
    expect(r.patch.visualWeight).toBe("block_print");
  });

  it("accepting a proposal replaces the user's value and confirms it", () => {
    const r = acceptSuggestion(applied(), "craft_origin")!;
    expect(r.patch.craftOrigin).toBe("kalamkari");
    expect(r.suggestions.proposals).toEqual({});
  });

  it("dismissing a fill clears the field; dismissing a proposal keeps the user's value", () => {
    const fill = dismissSuggestion(applied(), "visual_weight")!;
    expect(fill.patch.visualWeight).toBeNull();
    const prop = dismissSuggestion(applied(), "craft_origin")!;
    expect(prop.patch).toEqual({});
    expect(prop.suggestions.proposals).toEqual({});
  });

  it("returns null for unknown paths", () => {
    expect(acceptSuggestion(applied(), "name")).toBeNull();
    expect(dismissSuggestion(item(), "visual_weight")).toBeNull();
  });
});

describe("untouchedAiPaths", () => {
  it("lists AI fills the user left unchanged in a save", () => {
    const { patch, suggestions } = planTagApplication(item(), tag, "m", NOW);
    const after = { ...item(), ...patch, craftOrigin: "ajrakh" };
    const untouched = untouchedAiPaths({ aiSuggestions: suggestions }, after);
    expect(untouched).not.toContain("craft_origin");
    expect(untouched).toContain("visual_weight");
  });
});

describe("acceptAllSuggestions (Keep all)", () => {
  const applied = () => {
    const base = item({ craftOrigin: "khadi", userConfirmedFields: ["craft_origin"] });
    const { patch, suggestions } = planTagApplication(base, tag, "m", NOW);
    return { ...base, ...patch, aiSuggestions: suggestions };
  };

  it("keeps every AI fill, confirms them, and leaves the user's own values and proposals alone", () => {
    const r = acceptAllSuggestions(applied(), "filled")!;
    expect(r.suggestions.filled).toEqual({});
    expect(r.suggestions.proposals).toEqual({ craft_origin: "kalamkari" });
    expect(r.patch.craftOrigin).toBeUndefined();
    expect(r.patch.visualWeight).toBe("block_print");
    // All fabric fields land together on one garment_specs patch.
    expect(r.patch.garmentSpecs?.fabric).toMatchObject({ primary: "cotton", weight_tier: "light", stretch: "none", drape: "fluid" });
    expect(r.confirmed).toEqual(expect.arrayContaining(["visual_weight", "occasion_bands", "garment_specs.fabric.drape", "craft_origin"]));
  });

  it("with proposals, the AI values replace the user's", () => {
    const r = acceptAllSuggestions(applied(), "all")!;
    expect(r.patch.craftOrigin).toBe("kalamkari");
    expect(r.suggestions.filled).toEqual({});
    expect(r.suggestions.proposals).toEqual({});
  });

  it("does nothing when there is nothing to keep", () => {
    expect(acceptAllSuggestions(item())).toBeNull();
    expect(acceptAllSuggestions({ ...applied(), aiSuggestions: { ...applied().aiSuggestions!, filled: {} } }, "filled")).toBeNull();
  });
});
