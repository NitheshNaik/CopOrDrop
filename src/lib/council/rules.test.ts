import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, weightsFor, type ScopedRule } from "@/lib/engine/weights";
import type { Category } from "@/lib/wardrobe/taxonomy";
import { nextWeight, toScopedRule } from "./store";
import { ruleSchema } from "./validation";

describe("rule promotion maths", () => {
  it("applies small changes, rounded to 2 dp and kept between 0 and 1", () => {
    expect(nextWeight(0.25, 0.1)).toBe(0.35);
    expect(nextWeight(0.15, 0.05)).toBe(0.2);
    expect(nextWeight(0.97, 0.1)).toBe(1);
    expect(nextWeight(0.03, -0.1)).toBe(0);
    expect(nextWeight(0.1 + 0.2, -0.05)).toBe(0.25);
  });
});

describe("scoped council rules", () => {
  const base = DEFAULT_WEIGHTS;
  const festiveKurta: ScopedRule = { key: "color", delta: 0.1, category: "kurta", occasion: "festive_day" };

  it("changes the weight only for looks in scope", () => {
    const kurta = new Set<Category>(["kurta", "ethnic_bottom", "shoes"]);
    const shirt = new Set<Category>(["shirt", "pants", "shoes"]);
    expect(weightsFor(base, [festiveKurta], { occasion: "festive_day", categories: kurta }).color).toBe(0.35);
    expect(weightsFor(base, [festiveKurta], { occasion: "festive_day", categories: shirt }).color).toBe(base.color);
    expect(weightsFor(base, [festiveKurta], { occasion: "casual_hangout", categories: kurta }).color).toBe(base.color);
  });

  it("never applies a rule with no scope", () => {
    const global: ScopedRule = { key: "color", delta: 0.1, category: null, occasion: null };
    expect(weightsFor(base, [global], { occasion: "festive_day", categories: new Set(["kurta"]) })).toEqual(base);
  });

  it("reads the change from before/after", () => {
    expect(toScopedRule({ weightKey: "fit", before: 0.15, after: 0.1, scopeCategory: null, scopeOccasion: "wedding_evening" })).toEqual({
      key: "fit",
      delta: -0.05,
      category: null,
      occasion: "wedding_evening",
    });
  });

  it("requires a scope when promoting", () => {
    const ok = { insight: "Drape matters", weight_key: "fit", delta: 0.05 };
    expect(ruleSchema.safeParse(ok).success).toBe(false);
    expect(ruleSchema.safeParse({ ...ok, scope_category: "kurta" }).success).toBe(true);
    expect(ruleSchema.safeParse({ ...ok, scope_occasion: "festive_day" }).success).toBe(true);
  });
});
