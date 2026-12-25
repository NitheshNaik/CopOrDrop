import { describe, expect, it } from "vitest";
import { formatInrRange } from "./format";
import { dismissalSchema } from "./validation";

describe("dismissal validation", () => {
  it("accepts known staples and item-scoped keys", () => {
    expect(dismissalSchema.safeParse({ key: "staple:white_sneakers", reason: "own_similar" }).success).toBe(true);
    expect(dismissalSchema.safeParse({ key: "tailor:00000000-0000-4000-8000-000000000001", reason: "not_my_style" }).success).toBe(true);
  });
  it("rejects unknown staples, junk keys, bad reasons and extra fields", () => {
    expect(dismissalSchema.safeParse({ key: "staple:gold_chain", reason: "own_similar" }).success).toBe(false);
    expect(dismissalSchema.safeParse({ key: "dye:not-a-uuid", reason: "own_similar" }).success).toBe(false);
    expect(dismissalSchema.safeParse({ key: "staple:white_tee", reason: "meh" }).success).toBe(false);
    expect(dismissalSchema.safeParse({ key: "staple:white_tee", reason: "own_similar", x: 1 }).success).toBe(false);
  });
});

describe("formatInrRange", () => {
  it("uses Indian grouping and one currency sign", () => {
    expect(formatInrRange([1500, 3000])).toBe("₹1,500–3,000");
    expect(formatInrRange([150000, 250000])).toBe("₹1,50,000–2,50,000");
    expect(formatInrRange([500, 500])).toBe("₹500");
  });
});
