import { describe, expect, it } from "vitest";
import { dominantHex } from "./swatch";

describe("dominantHex", () => {
  it("picks the dominant colour", () => {
    expect(dominantHex([{ hex: "#111111", role: "accent" }, { hex: "#222222", role: "dominant" }])).toBe("#222222");
    expect(dominantHex([{ hex: "#333333" }])).toBe("#333333");
    expect(dominantHex([])).toBeNull();
  });
});
