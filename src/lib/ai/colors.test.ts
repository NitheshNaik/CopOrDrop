import { describe, expect, it } from "vitest";
import { converter, differenceCiede2000 } from "culori";
import { extractPalette } from "./colors";

type RGBA = [number, number, number, number];
const image = (...runs: [RGBA, number][]) => {
  const total = runs.reduce((s, [, n]) => s + n, 0);
  const out = new Uint8Array(total * 4);
  let o = 0;
  for (const [px, n] of runs) for (let i = 0; i < n; i++, o += 4) out.set(px, o);
  return out;
};
const MAROON: RGBA = [122, 46, 46, 255];
const CREAM: RGBA = [236, 226, 205, 255];
const GOLD: RGBA = [201, 160, 60, 255];
const CLEAR: RGBA = [0, 0, 0, 0];
const de = differenceCiede2000();
const lab = converter("lab65");

describe("extractPalette", () => {
  it("finds the dominant colour and its share", () => {
    const p = extractPalette(image([MAROON, 700], [CREAM, 300]));
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ role: "dominant", share: 0.7 });
    expect(p[1]).toMatchObject({ role: "accent", share: 0.3 });
    expect(de(p[0]!.hex, "rgb(122,46,46)")).toBeLessThan(3);
  });

  it("ignores transparent background pixels", () => {
    const p = extractPalette(image([CLEAR, 5000], [MAROON, 600], [GOLD, 200]));
    expect(p.map((c) => c.share)).toEqual([0.75, 0.25]);
  });

  it("returns nothing for an almost empty cut-out", () => {
    expect(extractPalette(image([CLEAR, 1000], [MAROON, 20]))).toEqual([]);
  });

  it("drops accents below the minimum share", () => {
    const p = extractPalette(image([MAROON, 960], [GOLD, 40]));
    expect(p).toHaveLength(1);
    expect(p[0]!.share).toBe(0.96);
  });

  it("merges shades that read as the same colour", () => {
    const p = extractPalette(image([MAROON, 500], [[126, 48, 47, 255], 500]));
    expect(p).toHaveLength(1);
    expect(p[0]!.share).toBe(1);
  });

  it("stores CIELAB values consistent with the hex", () => {
    const [c] = extractPalette(image([CREAM, 400]));
    const ref = lab(c!.hex)!;
    expect(Math.abs(ref.l - c!.lab.l)).toBeLessThan(0.2);
    expect(c!.lab.l).toBeGreaterThan(85);
  });

  it("is deterministic", () => {
    const img = image([MAROON, 300], [CREAM, 250], [GOLD, 120], [[40, 60, 90, 255], 200]);
    expect(extractPalette(img)).toEqual(extractPalette(img));
  });

  it("caps the palette size", () => {
    const img = image(
      [[200, 30, 30, 255], 200],
      [[30, 200, 30, 255], 200],
      [[30, 30, 200, 255], 200],
      [[220, 220, 30, 255], 200],
      [[200, 30, 200, 255], 200],
    );
    expect(extractPalette(img, { maxColors: 3 })).toHaveLength(3);
  });
});
