import { describe, expect, it } from "vitest";
import { calibrate, MIN_DECISIONS } from "./calibration";
import type { EngineItem, LoggedWear } from "./types";
import { DEFAULT_WEIGHTS } from "./weights";

const NOW = new Date("2026-07-15T08:00:00Z");
const LAB = { grey: { l: 55, a: 0, b: 0 }, red: { l: 50, a: 65, b: 45 }, green: { l: 55, a: -55, b: 45 }, white: { l: 96, a: 0, b: 1 } };

function item(id: string, category: EngineItem["category"], slot: EngineItem["slot"], colour: keyof typeof LAB): EngineItem {
  return {
    id, name: id, category, subCategory: category === "shoes" ? "sneakers" : null, slot, occasionBands: ["casual_hangout"],
    visualWeight: "plain", craftOrigin: null, fabricPrimary: null, weightTier: null, stretch: null, drape: null,
    colors: [{ role: "dominant", hex: "#000000", lab: LAB[colour], share: 1 }], measurements: {}, wearCount: 0,
    lastWornAt: null, wearTestStatus: "core_staple", tailoringNote: null, imagePath: null,
  };
}

const ITEMS = [item("red", "tshirt", "top", "red"), item("grey", "tshirt", "top", "grey"), item("green", "pants", "bottom", "green"), item("shoe", "shoes", "shoes", "white")];

/** Suggested the red tee, wore the grey one instead. */
const swap = (day: number, wore = "grey", turnedDown = "red"): LoggedWear => ({
  wornOn: `2026-07-${String(day).padStart(2, "0")}T08:00:00Z`,
  outcome: "swapped_top",
  occasion: "casual_hangout",
  items: [
    { itemId: wore, slot: "top", fitFeedback: null },
    { itemId: turnedDown, slot: "top", fitFeedback: null, rejected: true },
    { itemId: "green", slot: "bottom", fitFeedback: null },
    { itemId: "shoe", slot: "shoes", fitFeedback: null },
  ],
});

const ctx = { body: null, weights: DEFAULT_WEIGHTS, now: NOW };

describe("calibrate", () => {
  it("needs a few door decisions before it says anything", () => {
    const r = calibrate([swap(1)], ITEMS, ctx);
    expect(r.decisions).toHaveLength(1);
    expect(r.verdict).toBe("not_enough");
  });

  it("agrees when you keep swapping a clash for a neutral", () => {
    const logs = Array.from({ length: MIN_DECISIONS }, (_, i) => swap(i + 1));
    const r = calibrate(logs, ITEMS, ctx);
    expect(r.agreement).toBe(1);
    expect(r.verdict).toBe("agrees");
  });

  it("disagrees when you keep choosing what the score ranks lower", () => {
    const logs = Array.from({ length: MIN_DECISIONS }, (_, i) => swap(i + 1, "red", "grey"));
    const r = calibrate(logs, ITEMS, ctx);
    expect(r.agreement).toBe(0);
    expect(r.verdict).toBe("disagrees");
  });

  it("ignores logs without a swap and pieces since deleted", () => {
    const kept: LoggedWear = { wornOn: "2026-07-01T08:00:00Z", outcome: "kept", items: [{ itemId: "grey", slot: "top", fitFeedback: null }] };
    expect(calibrate([kept, swap(2, "grey", "gone")], ITEMS, ctx).decisions).toHaveLength(0);
  });
});
