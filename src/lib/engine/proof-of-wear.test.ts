import { describe, expect, it } from "vitest";
import { buildProofIndex, outfitProof, pairKey } from "./proof-of-wear";

const log = (outcome: "wore_no_edits" | "kept" | "swapped_top" | "changed_shoes", items: [string, string, boolean?, string?][], wornOn = "2026-07-01") => ({
  wornOn,
  outcome,
  items: items.map(([itemId, slot, rejected, fb]) => ({
    itemId,
    slot: slot as "top",
    rejected: rejected ?? false,
    fitFeedback: (fb ?? null) as null,
  })),
});

describe("proof of wear", () => {
  it("counts pieces worn together and penalises the piece swapped away", () => {
    const idx = buildProofIndex([
      log("wore_no_edits", [["T1", "top"], ["B1", "bottom"], ["S1", "shoes"]]),
      log("swapped_top", [["T2", "top"], ["B1", "bottom"], ["S1", "shoes"], ["T1", "top", true]], "2026-07-02"),
    ]);
    expect(idx.wornTogether.get(pairKey("T1", "B1"))).toBe(1);
    expect(idx.pairs.get(pairKey("T1", "B1"))).toBeCloseTo(0.2); // +1.2 worn, −1 rejected
    expect(idx.pairs.get(pairKey("T2", "B1"))).toBeCloseTo(0.8);
    expect(idx.wornTogether.get(pairKey("T1", "T2"))).toBeUndefined();
  });

  it("keeps the latest fit feedback per item", () => {
    const idx = buildProofIndex([
      log("kept", [["T1", "top", false, "too_tight"]], "2026-07-01"),
      log("kept", [["T1", "top", false, "just_right"]], "2026-07-05"),
    ]);
    expect(idx.latestFeedback.get("T1")).toBe("just_right");
  });

  it("scores repeated keeps above untried, and swapped pairings below", () => {
    const idx = buildProofIndex([
      log("kept", [["T1", "top"], ["B1", "bottom"]]),
      log("kept", [["T1", "top"], ["B1", "bottom"]], "2026-07-03"),
      log("swapped_top", [["T3", "top"], ["B2", "bottom"], ["T2", "top", true]], "2026-07-04"),
    ]);
    const proven = outfitProof(["T1", "B1"], idx, { top: "T1", bottom: "B1" });
    expect(proven).toMatchObject({ coreWornCount: 2, untried: false });
    expect(proven.score).toBeGreaterThan(0.7);
    expect(outfitProof(["T9", "B9"], idx)).toMatchObject({ score: 0.5, untried: true });
    expect(outfitProof(["T2", "B2"], idx).score).toBeLessThan(0.5);
  });
});

describe("untried vs rejected", () => {
  it("a rejected pairing is neither proven nor untried", () => {
    const index = buildProofIndex([
      { wornOn: "2026-12-01", outcome: "swapped_top", items: [
        { itemId: "a", slot: "top", fitFeedback: null, rejected: true },
        { itemId: "b", slot: "top", fitFeedback: null },
        { itemId: "c", slot: "bottom", fitFeedback: null },
      ] },
    ]);
    const rejected = outfitProof(["a", "c"], index);
    expect(rejected.untried).toBe(true);
    expect(rejected.rejectedBefore).toBe(true);
    expect(rejected.score).toBeLessThan(0.5);
    const worn = outfitProof(["b", "c"], index);
    expect(worn.untried).toBe(false);
    expect(worn.rejectedBefore).toBe(false);
    const fresh = outfitProof(["a", "d"], index);
    expect(fresh).toMatchObject({ untried: true, rejectedBefore: false, score: 0.5 });
  });
});
