import { describe, expect, it } from "vitest";
import type { WardrobeItem } from "@/lib/db/schema";
import fixture from "./__fixtures__/export-v1.json";
import { buildExport, exportFileSchema, planImport, toExportItem, upgradeLegacyCategory } from "./export";

const file = exportFileSchema.parse(fixture);
const [kurta, shoes] = file.items;

describe("export file schema", () => {
  it("accepts the v1 fixture", () => {
    expect(file.items).toHaveLength(2);
  });

  it("rejects other formats and versions", () => {
    expect(exportFileSchema.safeParse({ ...fixture, format: "other" }).success).toBe(false);
    expect(exportFileSchema.safeParse({ ...fixture, version: 2 }).success).toBe(false);
  });

  it("rejects photo paths that escape the media folder", () => {
    const evil = structuredClone(fixture);
    evil.items[0]!.original_image_path = "../../etc/passwd";
    expect(exportFileSchema.safeParse(evil).success).toBe(false);
  });
});

describe("toExportItem / buildExport", () => {
  it("maps a database row to snake_case JSON and round-trips through the schema", () => {
    const row: WardrobeItem = {
      id: kurta!.id,
      name: kurta!.name,
      category: "kurta",
      subCategory: null,
      occasionBands: ["festive_day", "wedding_evening"],
      visualWeight: "subtle_weave",
      craftOrigin: "chanderi",
      colorsLab: [],
      originalImagePath: kurta!.original_image_path,
      cutoutImagePath: null,
      photoMode: "cutout",
      imageSha256: kurta!.image_sha256,
      wearCount: 3,
      lastWornAt: new Date("2026-11-02T18:30:00.000Z"),
      tailoringNote: "Shorten sleeves by 2 cm",
      wearTestStatus: "core_staple",
      userConfirmedTags: true,
      userConfirmedFields: ["category", "name"],
      garmentSpecs: kurta!.garment_specs,
      createdAt: new Date("2026-10-01T09:00:00.000Z"),
      updatedAt: new Date("2026-11-02T18:30:00.000Z"),
      deletedAt: null,
      aiSuggestions: null,
    };
    expect(toExportItem(row)).toEqual(kurta);
    const out = buildExport([row], new Date("2026-12-22T10:00:00.000Z"));
    expect(exportFileSchema.parse(out).items).toEqual([kurta]);
  });
});

describe("planImport", () => {
  it("inserts everything into an empty closet", () => {
    const plan = planImport(file, new Set(), new Set());
    expect(plan.toInsert.map((i) => i.id)).toEqual([kurta!.id, shoes!.id]);
    expect(plan.skippedExisting).toEqual([]);
  });

  it("never overwrites existing ids", () => {
    const plan = planImport(file, new Set([kurta!.id]), new Set());
    expect(plan.skippedExisting).toEqual([kurta!.id]);
    expect(plan.toInsert.map((i) => i.id)).toEqual([shoes!.id]);
  });

  it("skips photos already in the closet, including repeats within the file", () => {
    const plan = planImport(file, new Set(), new Set([shoes!.image_sha256]));
    expect(plan.skippedDuplicatePhoto).toEqual([shoes!.id]);

    const doubled = { ...file, items: [kurta!, { ...kurta!, id: "9f8e7d6c-5b4a-4321-8fed-cba987654321" }] };
    expect(planImport(doubled, new Set(), new Set()).skippedDuplicatePhoto).toHaveLength(1);
  });

  it("flags items that break editing rules or mismatch their photo hash", () => {
    const bad = {
      ...file,
      items: [
        { ...kurta!, sub_category: null, category: "ethnic_bottom", garment_specs: kurta!.garment_specs },
        { ...shoes!, image_sha256: "3".repeat(64) },
      ],
    };
    const plan = planImport(bad, new Set(), new Set());
    expect(plan.invalid.map((i) => i.index)).toEqual([0, 1]);
    expect(plan.toInsert).toEqual([]);
  });
});

describe("older exports", () => {
  it("turns a Nehru jacket into outerwear and clears an old free-text kurta type", () => {
    expect(upgradeLegacyCategory("nehru_jacket", null)).toEqual({ category: "outerwear", subCategory: null });
    expect(upgradeLegacyCategory("kurta", "angrakha")).toEqual({ category: "kurta", subCategory: null });
    expect(upgradeLegacyCategory("kurta", "short_kurta")).toEqual({ category: "kurta", subCategory: "short_kurta" });
    expect(upgradeLegacyCategory("shirt", "oxford")).toEqual({ category: "shirt", subCategory: "oxford" });
  });

  it("imports them instead of rejecting them", () => {
    const old = {
      ...file,
      items: [{ ...kurta!, sub_category: "angrakha" }, { ...kurta!, id: "9f8e7d6c-5b4a-4321-8fed-cba987654321", image_sha256: "4".repeat(64), original_image_path: `originals/${"4".repeat(64)}.jpg`, category: "nehru_jacket", sub_category: null, garment_specs: { ...kurta!.garment_specs, measurements_cm: {} } }],
    };
    const plan = planImport(old, new Set(), new Set());
    expect(plan.invalid).toEqual([]);
    expect(plan.toInsert.map((i) => [i.category, i.sub_category])).toEqual([
      ["kurta", null],
      ["outerwear", null],
    ]);
  });
});
