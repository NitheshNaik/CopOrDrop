import { describe, expect, it } from "vitest";
import { EMPTY_FILTERS, activeFilterCount, filtersToSearch, parseClosetFilters } from "./filters";

describe("closet filters", () => {
  it("parses valid params", () => {
    expect(
      parseClosetFilters({
        category: "kurta,dupatta",
        occasion: "festive_day",
        weight: "embroidery",
        fabric: "light",
        tailoring: "1",
        status: "trial_30d",
        q: "  linen ",
      }),
    ).toEqual({
      categories: ["kurta", "dupatta"],
      occasion: "festive_day",
      visualWeight: "embroidery",
      fabricWeight: "light",
      tailoring: true,
      status: "trial_30d",
      q: "linen",
    });
  });

  it("ignores unknown or malformed values", () => {
    expect(parseClosetFilters({ category: "saree,,kurta,kurta", occasion: "party", tailoring: "yes" })).toEqual({
      ...EMPTY_FILTERS,
      categories: ["kurta"],
    });
    expect(parseClosetFilters({ category: ["shirt", "pants"] }).categories).toEqual(["shirt"]);
  });

  it("round-trips through the URL", () => {
    const f = parseClosetFilters({ category: "shirt,pants", tailoring: "1", q: "blue oxford" });
    const qs = filtersToSearch(f, "abc");
    expect(qs).toBe("?category=shirt%2Cpants&tailoring=1&q=blue+oxford&item=abc");
    expect(parseClosetFilters(Object.fromEntries(new URLSearchParams(qs)))).toEqual(f);
  });

  it("serializes empty filters to an empty string", () => {
    expect(filtersToSearch(EMPTY_FILTERS)).toBe("");
  });

  it("counts active filters", () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTERS, categories: ["shirt", "kurta"], tailoring: true })).toBe(3);
  });
});
