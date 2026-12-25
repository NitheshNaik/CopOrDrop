import { describe, expect, it } from "vitest";
import { wearLogSchema } from "./validation";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const C = "00000000-0000-4000-8000-000000000003";
const item = (item_id: string, slot: string, extra = {}) => ({ item_id, slot, fit_feedback: null, rejected: false, ...extra });
const base = { occasion: "casual_hangout", outcome: "wore_no_edits", weather_ignored: false, note: null };

describe("wearLogSchema", () => {
  it("accepts a plain door log", () => {
    expect(wearLogSchema.safeParse({ ...base, items: [item(A, "top"), item(B, "bottom", { fit_feedback: "too_long" })] }).success).toBe(true);
  });

  it("accepts the swapped-away top only for a swapped-top outcome", () => {
    const items = [item(A, "top"), item(B, "bottom"), item(C, "top", { rejected: true })];
    expect(wearLogSchema.safeParse({ ...base, outcome: "swapped_top", items }).success).toBe(true);
    expect(wearLogSchema.safeParse({ ...base, outcome: "kept", items }).success).toBe(false);
    expect(wearLogSchema.safeParse({ ...base, outcome: "changed_shoes", items }).success).toBe(false);
  });

  it("rejects duplicates, logs with nothing worn, and fit feedback on unworn pieces", () => {
    expect(wearLogSchema.safeParse({ ...base, items: [item(A, "top"), item(A, "top")] }).success).toBe(false);
    expect(wearLogSchema.safeParse({ ...base, outcome: "swapped_top", items: [item(A, "top", { rejected: true })] }).success).toBe(false);
    const fb = [item(A, "top"), item(C, "top", { rejected: true, fit_feedback: "too_tight" })];
    expect(wearLogSchema.safeParse({ ...base, outcome: "swapped_top", items: fb }).success).toBe(false);
  });

  it("rejects unknown fields and bad ids", () => {
    expect(wearLogSchema.safeParse({ ...base, items: [item("nope", "top")] }).success).toBe(false);
    expect(wearLogSchema.safeParse({ ...base, extra: 1, items: [item(A, "top")] }).success).toBe(false);
  });
});
