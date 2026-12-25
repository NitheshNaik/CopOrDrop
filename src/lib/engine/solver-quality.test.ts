// Score means quality; rotation only orders. Untagged pieces are everyday wear. Colour is judged
// on pairs before anything is pruned. Solver and gap counts share one definition of a look.
import { describe, expect, it } from "vitest";
import type { Category, OccasionBand } from "@/lib/wardrobe/taxonomy";
import { analyzeCoverage } from "./gaps";
import { usableFor } from "./look";
import { buildProofIndex } from "./proof-of-wear";
import { slotFor } from "./slots";
import { solve, type SolveInput } from "./solver";
import type { EngineItem } from "./types";
import { DEFAULT_WEIGHTS } from "./weights";

const NOW = new Date("2026-07-15T08:00:00Z");
const YESTERDAY = "2026-07-14T08:00:00Z";
const MONTH_AGO = "2026-06-10T08:00:00Z";

const LAB = {
  grey: { l: 55, a: 0, b: 0 },
  navy: { l: 25, a: 5, b: -30 },
  red: { l: 50, a: 65, b: 45 },
  green: { l: 55, a: -55, b: 45 },
  white: { l: 96, a: 0, b: 1 },
};

function item(id: string, category: Category, colour: keyof typeof LAB, over: Partial<EngineItem> = {}): EngineItem {
  return {
    id,
    name: id,
    category,
    subCategory: category === "shoes" ? "sneakers" : null,
    slot: slotFor(category),
    occasionBands: ["casual_hangout"],
    visualWeight: "plain",
    craftOrigin: null,
    fabricPrimary: null,
    weightTier: null,
    stretch: null,
    drape: null,
    colors: [{ role: "dominant", hex: "#000000", lab: LAB[colour], share: 1 }],
    measurements: {},
    wearCount: 0,
    lastWornAt: MONTH_AGO,
    wearTestStatus: "core_staple",
    tailoringNote: null,
    imagePath: null,
    ...over,
  };
}

function input(items: EngineItem[], over: Partial<SolveInput> = {}): SolveInput {
  return {
    items,
    occasion: "casual_hangout",
    weather: null,
    ignoreWeather: false,
    body: null,
    proof: buildProofIndex([]),
    weights: DEFAULT_WEIGHTS,
    now: NOW,
    ...over,
  };
}

describe("rotation is not quality", () => {
  const closet = [item("tee", "tshirt", "white"), item("chinos", "pants", "navy"), item("shoe", "shoes", "white")];

  it("wearing an outfit yesterday doesn't lower its score", () => {
    const rested = solve(input(closet)).outfits[0]!;
    const worn = solve(input(closet.map((i) => ({ ...i, lastWornAt: YESTERDAY })))).outfits[0]!;
    expect(worn.key).toBe(rested.key);
    expect(worn.score).toBe(rested.score);
    expect(worn.rotation).toBeLessThan(rested.rotation);
  });

  it("rotation still moves a just-worn look below an equally good rested one", () => {
    // "a-tee" would win the id tie-break; it was worn yesterday, so the rested tee leads.
    const r = solve(input([...closet, item("a-tee", "tshirt", "white", { lastWornAt: YESTERDAY })]));
    expect(r.outfits[0]!.pieces.top!.id).toBe("tee");
    expect(r.outfits[0]!.score).toBe(r.outfits[1]!.score);
  });
});

describe("untagged pieces are everyday wear", () => {
  const untagged = item("plain tee", "tshirt", "white", { occasionBands: [] });

  it.each<[OccasionBand, boolean]>([
    ["daily_errand", true],
    ["casual_hangout", true],
    ["work_smart", false],
    ["festive_day", false],
    ["wedding_evening", false],
  ])("usable for %s: %s", (occasion, expected) => {
    expect(usableFor(untagged, occasion)).toBe(expected);
  });

  it("an untagged tee never turns up at a wedding", () => {
    const wedding = (id: string, c: Category, col: keyof typeof LAB) => item(id, c, col, { occasionBands: ["wedding_evening"] });
    const items = [untagged, wedding("kurta", "kurta", "white"), { ...wedding("pyjama", "ethnic_bottom", "white"), subCategory: "pyjama" }, { ...wedding("jutti", "shoes", "white"), subCategory: "loafers" }];
    for (const o of solve(input(items, { occasion: "wedding_evening" })).outfits) expect(o.pieces.top?.id).not.toBe("plain tee");
    expect(analyzeCoverage(items).looks.wedding_evening).toBe(1);
  });
});

describe("colour-aware pruning", () => {
  it("finds the one top that goes with the bottom even past the first dozen tops", () => {
    // 15 red tops (rested, so they'd rank first alone) and one grey top worn yesterday;
    // red clashes with the green bottom, grey anchors it.
    const tops = Array.from({ length: 15 }, (_, i) => item(`red-${String(i).padStart(2, "0")}`, "tshirt", "red"));
    const grey = item("zz-grey", "tshirt", "grey", { lastWornAt: YESTERDAY });
    const r = solve(input([...tops, grey, item("green chinos", "pants", "green"), item("shoe", "shoes", "white")]));
    expect(r.outfits[0]!.pieces.top!.id).toBe("zz-grey");
  });
});

describe("one definition of a look", () => {
  it("doesn't recommend a colour clash when a valid look exists", () => {
    const items = [item("red tee", "tshirt", "red"), item("grey tee", "tshirt", "grey"), item("green chinos", "pants", "green"), item("shoe", "shoes", "white")];
    const r = solve(input(items));
    expect(r.outfits.map((o) => o.pieces.top!.id)).toEqual(["grey tee"]);
    expect(analyzeCoverage(items).looks.casual_hangout).toBe(1);
  });

  it("falls back to the closest look, flagged, when nothing is valid", () => {
    const items = [item("red tee", "tshirt", "red"), item("green chinos", "pants", "green"), item("shoe", "shoes", "white")];
    const r = solve(input(items));
    expect(r.outfits).toHaveLength(1);
    expect(r.outfits[0]!.flags.join(" ")).toMatch(/closest/);
    expect(analyzeCoverage(items).looks.casual_hangout).toBe(0);
  });

  it("no longer adds a blanket 'no hat or socks' note to every kurta look", () => {
    const k = (id: string, c: Category) => item(id, c, "white", { occasionBands: ["festive_day"] });
    const items = [k("kurta", "kurta"), { ...k("pyjama", "ethnic_bottom"), subCategory: "pyjama" }, { ...k("jutti", "shoes"), subCategory: "loafers" }];
    for (const o of solve(input(items, { occasion: "festive_day" })).outfits) {
      expect(o.reasons.map((r) => r.text)).not.toContain("No hat or socks with a kurta");
    }
  });
});
