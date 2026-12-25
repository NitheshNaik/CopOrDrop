import { describe, expect, it } from "vitest";
import { lookRef, parseRef, swipeSchema } from "./refs";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const C = "00000000-0000-4000-8000-000000000003";

describe("swipe refs", () => {
  it("parses looks and references", () => {
    expect(parseRef(lookRef(A, B, C))).toEqual({ kind: "look", top: A, bottom: B, shoes: C });
    expect(parseRef(`ref:${A}`)).toEqual({ kind: "ref", id: A });
    expect(parseRef(`look:${A}|${B}`)).toBeNull();
    expect(parseRef("ref:../../etc")).toBeNull();
  });
  it("validates a swipe", () => {
    expect(swipeSchema.safeParse({ winner: `ref:${A}`, loser: lookRef(A, B, C) }).success).toBe(true);
    expect(swipeSchema.safeParse({ winner: `ref:${A}`, loser: `ref:${A}` }).success).toBe(false);
    expect(swipeSchema.safeParse({ winner: `ref:${A}`, loser: `ref:${B}`, features: [1] }).success).toBe(false);
  });
});
