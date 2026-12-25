import { describe, expect, it } from "vitest";
import { BODY, CLOSETS, named } from "@/lib/engine/__fixtures__/fixtures";
import { buildReport } from "./report";

const W = CLOSETS.westernMinimal;

describe("invest report", () => {
  it("separates functional gaps from nice-to-haves and attaches the best fix", () => {
    const r = buildReport(W, BODY, []);
    expect(r.functional.map((g) => g.key)).toEqual(["occasion:work_smart", "layer"]);
    expect(r.functional[0]!.fix?.key).toMatch(/^staple:(beige|navy)_chinos$/);
    expect(r.functional[1]!.fix?.key).toBe("staple:olive_overshirt");
    expect(r.niceToHave.every((g) => !g.functional)).toBe(true);
    expect(r.top).toHaveLength(3);
  });

  it("offers the cheapest rescue and a dye job for each orphan", () => {
    const r = buildReport(W, BODY, []);
    const chinos = r.orphans.find((o) => o.name === "Bright green chinos")!;
    expect(chinos.fixes.map((f) => f.kind)).toEqual(["buy", "buy", "dye"]);
    expect(chinos.fixes[0]!.costInr[0]).toBeLessThanOrEqual(chinos.fixes[1]!.costInr[0]);
  });

  it("hides dismissed suggestions and lists them for undo", () => {
    const r = buildReport(W, BODY, [
      { key: "staple:navy_chinos", reason: "not_my_style" },
      { key: "staple:beige_chinos", reason: "own_similar" },
      { key: `dye:${named(W, "Hot pink shirt").id}`, reason: "not_my_style" },
    ]);
    const keys = [...r.top, ...r.ideas].map((o) => o.key);
    expect(keys).not.toContain("staple:navy_chinos");
    expect(keys).not.toContain("staple:beige_chinos");
    expect(r.dismissed.map((d) => d.title)).toEqual(["Navy chinos", "Beige chinos", "Dye Hot pink shirt"]);
  });

  it("writes a deterministic narrative from the numbers", () => {
    const a = buildReport(W, BODY, []);
    expect(a.narrative).toEqual(buildReport(W, BODY, []).narrative);
    expect(a.narrative.headline).toBe("Your closet makes 2 complete looks. 2 essential gaps to close first.");
    expect(a.narrative.lines[0]).toBe("2 pieces aren’t in any look yet: Bright green chinos, Hot pink shirt.");
    expect(a.narrative.lines[1]).toMatch(/^1\. (Beige|Navy) chinos \(₹1,500–3,000\): fixes “no complete look for work smart”, adds 3 looks and rescues 1 orphaned piece\.$/);
  });

  it("handles an empty closet and no body profile", () => {
    const r = buildReport([], null, []);
    expect(r.narrative.headline).toBe("Add a few garments to see where to invest.");
    expect(r.tailorVsBuy).toEqual([]);
    expect(buildReport(W, null, []).top.some((o) => o.kind === "tailor")).toBe(false);
  });
});

describe("narrative coverage line", () => {
  it("names the strongest and thinnest occasions only when they differ", async () => {
    const { ITEMS } = await import("@/lib/engine/__fixtures__/fixtures");
    const r = buildReport(ITEMS, BODY, []);
    expect(r.narrative.lines[0]).toBe("Strongest for casual hangout (59); thinnest for wedding evening (3).");
  });
});
