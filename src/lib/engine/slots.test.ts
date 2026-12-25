import { describe, expect, it } from "vitest";
import { maxStatementPieces, pairingPenalty, pairingRejection, slotBlockedReason, slotFor } from "./slots";

describe("slots", () => {
  it("maps Indian and Western categories to slots", () => {
    expect(slotFor("kurta")).toBe("top");
    expect(slotFor("nehru_jacket")).toBe("layer");
    expect(slotFor("ethnic_bottom")).toBe("bottom");
    expect(slotFor("dupatta")).toBe("drape");
    expect(slotFor("accessory")).toBeNull();
  });

  it("never forces a hat or socks onto kurtas, sandals/juttis or festive wear", () => {
    const base = { topCategory: "shirt" as const, shoeSubCategory: "sneakers", occasion: "casual_hangout" as const };
    expect(slotBlockedReason("hat", base)).toBeNull();
    expect(slotBlockedReason("socks", base)).toBeNull();
    expect(slotBlockedReason("hat", { ...base, topCategory: "kurta" })).toContain("kurta");
    expect(slotBlockedReason("socks", { ...base, shoeSubCategory: "sandals_juttis_kolhapuris" })).toContain("sandals");
    expect(slotBlockedReason("hat", { ...base, occasion: "wedding_evening" })).toContain("festive");
    expect(slotBlockedReason("socks", { ...base, shoeSubCategory: "loafers" })).not.toBeNull();
  });

  it("allows a dupatta only with a kurta", () => {
    const ctx = { topCategory: "shirt" as const, shoeSubCategory: null, occasion: "festive_day" as const };
    expect(slotBlockedReason("drape", ctx)).not.toBeNull();
    expect(slotBlockedReason("drape", { ...ctx, topCategory: "kurta" })).toBeNull();
  });

  it("rejects kurta + shorts and ethnic bottoms without a kurta", () => {
    expect(pairingRejection({ top: { category: "kurta" }, bottom: { category: "shorts", subCategory: null } })).not.toBeNull();
    expect(pairingRejection({ top: { category: "shirt" }, bottom: { category: "ethnic_bottom", subCategory: "pyjama" } })).not.toBeNull();
    expect(pairingRejection({ top: { category: "kurta" }, bottom: { category: "pants", subCategory: "straight" } })).toBeNull();
    expect(pairingRejection({ top: { category: "kurta" }, bottom: { category: "ethnic_bottom", subCategory: "dhoti_tapered" } })).toBeNull();
  });

  it("softly penalises formal leather shoes with a kurta", () => {
    expect(pairingPenalty({ top: { category: "kurta" }, shoes: { subCategory: "formal_leather" } })?.points).toBeGreaterThan(0);
    expect(pairingPenalty({ top: { category: "kurta" }, shoes: { subCategory: "sandals_juttis_kolhapuris" } })).toBeNull();
  });

  it("allows one statement piece day-to-day and two for festive looks", () => {
    expect(maxStatementPieces("daily_errand")).toBe(1);
    expect(maxStatementPieces("wedding_evening")).toBe(2);
  });
});

describe("formality", () => {
  it("ranks shoes from floaters to formal leather and flags big mismatches", async () => {
    const { formality, pairingPenalty } = await import("./slots");
    const shoe = (subCategory: string, craftOrigin: string | null = null) => formality({ category: "shoes", subCategory, craftOrigin });
    expect([shoe("sandals_juttis_kolhapuris", "rubber"), shoe("sneakers"), shoe("loafers"), shoe("formal_leather")]).toEqual([0, 1, 2, 3]);
    expect(shoe("sandals_juttis_kolhapuris", "jutti")).toBe(3);
    expect(pairingPenalty({ top: { category: "tshirt" }, bottom: { category: "shorts", subCategory: null }, shoes: { subCategory: "formal_leather" } })?.reason).toContain("dressier");
    expect(pairingPenalty({ top: { category: "shirt" }, bottom: { category: "pants", subCategory: null }, shoes: { subCategory: "sandals_juttis_kolhapuris", craftOrigin: "rubber" } })?.reason).toContain("more casual");
    expect(pairingPenalty({ top: { category: "shirt" }, bottom: { category: "pants", subCategory: null }, shoes: { subCategory: "loafers" } })).toBeNull();
  });
});
