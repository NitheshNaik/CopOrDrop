import { describe, expect, it } from "vitest";
import { BODY, CANDIDATES, ITEMS } from "@/lib/engine/__fixtures__/fixtures";
import { evaluateCandidate } from "@/lib/engine/candidate";
import { buildDossier, buildMarkdown, nearestColorName } from "./brief";
import { parseReply } from "./parse";
import { candidateSchemaSafe } from "./test-helpers";

const cand = CANDIDATES.navyChinos;
const evaluation = evaluateCandidate({ candidate: cand, items: ITEMS, body: BODY, priceInr: 2499 });
const items = new Map(ITEMS.map((i) => [i.id, i]));
const candidate = candidateSchemaSafe(cand, 2499);
const build = (includeMeasurements: boolean) => buildDossier({ candidate, evaluation, items, body: BODY, includeMeasurements, imageCaptions: ["The garment: Navy chinos"] });

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const SHA = /[0-9a-f]{64}/i;
const PATHS = /(originals|cutouts|candidates|references)\//;

describe("council brief", () => {
  it("contains no ids, hashes or file paths", () => {
    for (const include of [false, true]) {
      const d = build(include);
      const text = JSON.stringify(d) + buildMarkdown(d);
      expect(text).not.toMatch(UUID);
      expect(text).not.toMatch(SHA);
      expect(text).not.toMatch(PATHS);
    }
  });

  it("leaves raw body measurements out unless asked", () => {
    const off = build(false);
    expect("body_cm" in off.fit).toBe(false);
    expect(buildMarkdown(off)).not.toContain("My measurements");
    expect(JSON.stringify(off)).not.toContain(`"chest":${BODY.chestCm}`);
    const on = build(true);
    expect(on.fit).toMatchObject({ body_cm: { chest: BODY.chestCm, height: BODY.heightCm } });
    expect(buildMarkdown(on)).toContain("My measurements (cm)");
  });

  it("states the app's numbers and the closet impact", () => {
    const md = buildMarkdown(build(false));
    expect(md).toContain(`Suitability ${evaluation.suitabilityPct}%`);
    expect(md).toContain(`(+${evaluation.diff.outfitDelta})`);
    expect(md).toContain("₹2,499");
    expect(md).toContain("```json");
  });

  it("its own reply template can't be mistaken for a real verdict", () => {
    expect(parseReply(buildMarkdown(build(false))).method).not.toBe("json");
  });

  it("names colours from the fixed list", () => {
    expect(nearestColorName({ l: 18, a: 2, b: -17 })).toBe("navy");
    expect(build(false).garment.colours[0]).toMatch(/^navy/);
  });
});

describe("measurement labels", () => {
  it("marks flat widths so they aren't read as circumferences", () => {
    const d = build(false);
    expect(Object.keys(d.garment.measurements_cm).some((k) => k.endsWith("(flat)"))).toBe(true);
    expect(buildMarkdown(d)).toContain("double them");
  });
});
