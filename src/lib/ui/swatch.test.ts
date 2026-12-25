import { describe, expect, it } from "vitest";
import { dominantHex, swatchStyle } from "./swatch";

describe("swatch tiles", () => {
  it("tints toward a valid hex colour", () => {
    expect(swatchStyle("#5b6236")?.backgroundColor).toBe("color-mix(in oklch, #5b6236 10%, var(--muted))");
  });

  it("ignores anything that isn't a plain hex colour", () => {
    for (const bad of [null, undefined, "", "red", "#fff", "#12345g", "#123456; background:url(x)"]) {
      expect(swatchStyle(bad)).toBeUndefined();
    }
  });

  it("picks the dominant colour", () => {
    expect(dominantHex([{ hex: "#111111", role: "accent" }, { hex: "#222222", role: "dominant" }])).toBe("#222222");
    expect(dominantHex([{ hex: "#333333" }])).toBe("#333333");
    expect(dominantHex([])).toBeNull();
  });
});
