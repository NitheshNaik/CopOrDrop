import { describe, expect, it } from "vitest";
import { choiceSchema, confirmSchema, exportSchema, reviewSchema, ruleSchema } from "@/lib/council/validation";
import { decisionSchema, parseCandidateFields } from "./validation";

const ID = "00000000-0000-4000-8000-000000000001";

describe("check fields", () => {
  it("accepts closet fields plus a price, in any common format", () => {
    for (const price of [2499, "2499", "₹2,499", " 2,499 "]) {
      const r = parseCandidateFields({ name: "Rust kurta", category: "kurta", price_inr: price });
      expect(r.ok && r.data.priceInr).toBe(2499);
    }
    const none = parseCandidateFields({ name: "Rust kurta", category: "kurta", price_inr: "" });
    expect(none.ok && none.data.priceInr).toBeNull();
  });

  it("ignores closet-only fields and rejects bad prices with a field error", () => {
    expect(parseCandidateFields({ name: "x", category: "kurta", wear_test_status: "archived" }).ok).toBe(true);
    const bad = parseCandidateFields({ name: "x", category: "kurta", price_inr: "cheap" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.issues.map((i) => i.path.join("."))).toContain("price_inr");
    const missing = parseCandidateFields({ price_inr: 5 });
    expect(missing.ok).toBe(false);
  });

  it("takes a photo choice, and leaves it alone when none is sent", () => {
    const keep = parseCandidateFields({ name: "x", category: "kurta", photo_mode: "original" });
    expect(keep.ok && keep.data.photoMode).toBe("original");
    const none = parseCandidateFields({ name: "x", category: "kurta" });
    expect(none.ok && "photoMode" in none.data).toBe(false);
    const bad = parseCandidateFields({ name: "x", category: "kurta", photo_mode: "crop" });
    expect(!bad.ok && bad.error.issues.map((i) => i.path.join("."))).toEqual(["photo_mode"]);
  });

  it("only knows promote and pass", () => {
    expect(decisionSchema.safeParse({ action: "promote" }).success).toBe(true);
    expect(decisionSchema.safeParse({ action: "delete" }).success).toBe(false);
  });
});

describe("council inputs", () => {
  it("validates pasted replies", () => {
    expect(reviewSchema.safeParse({ candidate_id: ID, provider: "gemini", text: "x".repeat(40) }).success).toBe(true);
    expect(reviewSchema.safeParse({ candidate_id: ID, provider: "grok", text: "x".repeat(40) }).success).toBe(false);
    expect(reviewSchema.safeParse({ candidate_id: ID, provider: "claude", text: "ok" }).success).toBe(false);
    expect(reviewSchema.safeParse({ candidate_id: ID, provider: "claude", text: "x".repeat(20_001) }).success).toBe(false);
  });

  it("export defaults to no raw measurements", () => {
    expect(exportSchema.parse({ candidate_id: ID })).toEqual({ candidate_id: ID, include_measurements: false });
  });

  it("verdict confirmation and choices", () => {
    expect(confirmSchema.safeParse({ verdict: "tailor_instead" }).success).toBe(true);
    expect(confirmSchema.safeParse({ verdict: "maybe" }).success).toBe(false);
    expect(choiceSchema.safeParse({ candidate_id: ID, mode: "pick" }).success).toBe(false);
    expect(choiceSchema.safeParse({ candidate_id: ID, mode: "pick", review_id: ID }).success).toBe(true);
    expect(choiceSchema.safeParse({ candidate_id: ID, mode: "consensus" }).success).toBe(true);
  });

  it("rules: only small changes to known settings", () => {
    const base = { candidate_id: ID, insight: "Colour matters more for me", weight_key: "color", scope_category: "kurta" };
    expect(ruleSchema.safeParse({ ...base, delta: 0.05 }).success).toBe(true);
    expect(ruleSchema.safeParse({ ...base, delta: 0.5 }).success).toBe(false);
    expect(ruleSchema.safeParse({ ...base, weight_key: "price", delta: 0.05 }).success).toBe(false);
  });
});
