import { describe, expect, it } from "vitest";
import {
  EMPTY_FILTERS,
  KIND_GROUPS,
  activeFilterCount,
  chipGroups,
  filtersToSearch,
  isOptionOn,
  kindCount,
  kindPicks,
  parseClosetFilters,
  refineCount,
  toggleGroup,
  toggleOption,
  withoutRefine,
} from "./filters";
import { CATEGORIES } from "./taxonomy";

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
      }),
    ).toEqual({
      categories: ["kurta", "dupatta"],
      types: [],
      occasion: "festive_day",
      visualWeight: "embroidery",
      fabricWeight: "light",
      tailoring: true,
      status: "trial_30d",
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
    const f = parseClosetFilters({ category: "shirt,pants", tailoring: "1" });
    const qs = filtersToSearch(f, "abc");
    expect(qs).toBe("?category=shirt%2Cpants&tailoring=1&item=abc");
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

describe("decluttered filter bar helpers", () => {
  it("counts only the refinements behind the Filters button", () => {
    expect(refineCount(EMPTY_FILTERS)).toBe(0);
    expect(refineCount({ ...EMPTY_FILTERS, categories: ["shirt"] })).toBe(0);
    expect(refineCount({ ...EMPTY_FILTERS, occasion: "festive_day", tailoring: true })).toBe(2);
  });

  it("removes one refinement at a time", () => {
    const f = { ...EMPTY_FILTERS, occasion: "festive_day" as const, tailoring: true };
    expect(withoutRefine(f, "occasion")).toEqual({ ...f, occasion: null });
    expect(withoutRefine(f, "tailoring")).toEqual({ ...f, tailoring: false });
  });

});

describe("kinds: tops, bottoms, shoes, accessories", () => {
  const group = (id: string) => KIND_GROUPS.find((g) => g.id === id)!;
  const option = (key: string) => KIND_GROUPS.flatMap((g) => g.options).find((o) => o.key === key)!;

  it("puts every category in exactly one group", () => {
    const all = KIND_GROUPS.flatMap((g) => g.categories);
    expect([...all].sort()).toEqual([...CATEGORIES].sort());
  });

  it("parses and writes types, dropping unknown ones", () => {
    const f = parseClosetFilters({ type: "pants.jeans,pants.saree,shirt.jeans,shoes.boots,pants" });
    expect(f.types).toEqual(["pants.jeans", "shoes.boots"]);
    expect(filtersToSearch(f)).toBe("?type=pants.jeans%2Cshoes.boots");
    expect(parseClosetFilters(Object.fromEntries(new URLSearchParams(filtersToSearch(f))))).toEqual(f);
  });

  it("a whole group replaces narrower picks inside it, and clears them again", () => {
    const f = { ...EMPTY_FILTERS, types: ["pants.jeans", "shoes.boots"], categories: ["shorts" as const] };
    const on = toggleGroup(f, group("bottoms"));
    expect(on.categories).toEqual(["pants", "shorts", "ethnic_bottom"]);
    expect(on.types).toEqual(["shoes.boots"]);
    expect(toggleGroup(on, group("bottoms"))).toEqual({ ...EMPTY_FILTERS, types: ["shoes.boots"] });
  });

  it("toggles single types, and unpicking one type from a whole category keeps the rest", () => {
    const jeans = option("pants.jeans");
    const picked = toggleOption(EMPTY_FILTERS, jeans);
    expect(picked.types).toEqual(["pants.jeans"]);
    expect(isOptionOn(picked, jeans)).toBe(true);
    expect(toggleOption(picked, jeans)).toEqual(EMPTY_FILTERS);

    const allPants = { ...EMPTY_FILTERS, categories: ["pants" as const] };
    expect(isOptionOn(allPants, jeans)).toBe(true);
    const narrowed = toggleOption(allPants, jeans);
    expect(narrowed.categories).toEqual([]);
    expect(narrowed.types).toEqual(["pants.trousers", "pants.chinos", "pants.joggers"]);
  });

  it("counts groups from categories and shows chips only for owned groups", () => {
    const counts = { shirt: 2, kurta: 1, pants: 3, "pants.jeans": 2 };
    expect(kindCount(counts, group("tops"))).toBe(3);
    expect(kindCount(counts, "pants.jeans")).toBe(2);
    expect(chipGroups(counts, EMPTY_FILTERS).map((g) => g.id)).toEqual(["tops", "bottoms"]);
    expect(chipGroups({}, { ...EMPTY_FILTERS, categories: ["shoes"] }).map((g) => g.id)).toEqual(["shoes"]);
  });

  it("lists narrower picks as removable chips, but not ones a whole group covers", () => {
    const f = { ...toggleGroup(EMPTY_FILTERS, group("tops")), types: ["pants.jeans"], categories: [...group("tops").categories, "hat" as const] };
    const picks = kindPicks(f);
    expect(picks.map((p) => p.label)).toEqual(["Hats", "Jeans"]);
    expect(picks[1]!.remove.types).toEqual([]);
    expect(activeFilterCount({ ...EMPTY_FILTERS, types: ["pants.jeans"] })).toBe(1);
  });
});
