import { describe, expect, it } from "vitest";
import type { PaletteColor } from "@/lib/ai/colors";
import { byName } from "./__fixtures__/fixtures";
import { colorHarmony, hue, isNeutral, type ColorPiece } from "./color";

const p = (slot: ColorPiece["slot"], name: string): ColorPiece => ({ slot, name, colors: byName(name).colors });
const sw = (l: number, a: number, b: number): PaletteColor[] => [{ role: "dominant", hex: "#000000", lab: { l, a, b }, share: 1 }];

describe("colour primitives", () => {
  it("classifies neutrals by CIELAB chroma and computes hue angles", () => {
    expect(isNeutral(byName("White oxford shirt").colors[0]!.lab)).toBe(true);
    expect(isNeutral(byName("Pink bandhani dupatta").colors[0]!.lab)).toBe(false);
    expect(hue({ l: 50, a: 0, b: 40 })).toBe(90);
  });
});

describe("colorHarmony", () => {
  it("needs at least two main pieces", () => {
    expect(colorHarmony([p("top", "Navy tee")]).score).toBe(0.5);
  });

  it("rates one accent on neutral anchors highest", () => {
    const oneAccent = colorHarmony([p("top", "Sky linen shirt"), p("bottom", "Charcoal trousers")]);
    const allNeutral = colorHarmony([p("top", "White oxford shirt"), p("bottom", "Charcoal trousers")]);
    expect(oneAccent.score).toBeGreaterThan(allNeutral.score);
    expect(oneAccent.notes[0]).toContain("one colour accent");
  });

  it("penalises clashing hues and three strong colours", () => {
    const clash = colorHarmony([
      { slot: "top", name: "Red", colors: sw(50, 40, 0) },
      { slot: "bottom", name: "Lime", colors: sw(70, -10, 50) },
    ]);
    const analogous = colorHarmony([
      { slot: "top", name: "Rust", colors: sw(50, 40, 40) },
      { slot: "bottom", name: "Mustard", colors: sw(60, 10, 50) },
    ]);
    expect(analogous.score).toBeGreaterThan(clash.score + 0.2);

    const three = colorHarmony([
      { slot: "top", name: "A", colors: sw(50, 40, 40) },
      { slot: "bottom", name: "B", colors: sw(50, -40, 0) },
      { slot: "layer", name: "C", colors: sw(50, 0, -40) },
    ]);
    expect(three.score).toBeLessThanOrEqual(0.45);
  });

  it("treats muted colours (sky + khaki) as easy companions", () => {
    const r = colorHarmony([p("top", "Sky linen shirt"), p("bottom", "Khaki chinos")]);
    expect(r.score).toBeGreaterThanOrEqual(0.8);
  });

  it("ignores small pieces (shoes, socks, hat) for balance", () => {
    const base = [p("top", "White oxford shirt"), p("bottom", "Charcoal trousers")];
    expect(colorHarmony([...base, p("shoes", "Tan suede loafers")]).score).toBe(colorHarmony(base).score);
  });

  it("keeps the undertone nudge small and neutral for 'not sure'", () => {
    const pieces = [p("top", "Maroon silk kurta"), p("bottom", "White cotton pyjama")];
    const notSure = colorHarmony(pieces, { undertone: "not_sure" }).score;
    const warm = colorHarmony(pieces, { undertone: "warm" }).score;
    const cool = colorHarmony(pieces, { undertone: "cool" }).score;
    expect(colorHarmony(pieces).score).toBe(notSure);
    expect(Math.abs(warm - notSure)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(cool - notSure)).toBeLessThanOrEqual(0.05);
  });
});

describe("menswear neutrals", () => {
  it("treats beige, khaki, tan and navy as neutrals but not sky blue or pink", () => {
    for (const n of ["Beige khadi kurta", "Khaki chinos", "Navy tee", "Charcoal trousers"]) expect(isNeutral(byName(n).colors[0]!.lab)).toBe(true);
    for (const n of ["Sky linen shirt", "Pink bandhani dupatta", "Mustard Nehru jacket"]) expect(isNeutral(byName(n).colors[0]!.lab)).toBe(false);
  });
});
