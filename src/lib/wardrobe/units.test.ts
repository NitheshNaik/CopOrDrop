import { describe, expect, it } from "vitest";
import { cmToIn, formatLength, inToCm, parseLength, toDisplay } from "./units";

describe("cm/in conversion", () => {
  it("converts cm to inches rounded to a quarter inch", () => {
    expect(cmToIn(2.54)).toBe(1);
    expect(cmToIn(100)).toBe(39.25); // 39.37 → 39.25
    expect(cmToIn(56)).toBe(22); // 22.05
  });

  it("converts inches to cm with 0.1 cm precision", () => {
    expect(inToCm(1)).toBe(2.5);
    expect(inToCm(22)).toBe(55.9);
    expect(inToCm(15.5)).toBe(39.4);
  });

  it("round-trips within display precision", () => {
    for (const cm of [30, 45.5, 56, 72.4, 104]) {
      expect(Math.abs(inToCm(cmToIn(cm)) - cm)).toBeLessThanOrEqual(0.35);
    }
  });

  it("displays cm at stored precision", () => {
    expect(toDisplay(55.9, "cm")).toBe(55.9);
    expect(toDisplay(55.66, "cm")).toBe(55.7);
    expect(toDisplay(55.9, "in")).toBe(22);
  });

  it("formats with units", () => {
    expect(formatLength(56, "cm")).toBe("56 cm");
    expect(formatLength(39.4, "in")).toBe("15.5 in");
  });
});

describe("parseLength", () => {
  it("treats blank as no value", () => {
    expect(parseLength("  ", "cm")).toEqual({ cm: null });
  });

  it("accepts decimals with a dot or comma", () => {
    expect(parseLength("38.5", "cm")).toEqual({ cm: 38.5 });
    expect(parseLength("38,5", "cm")).toEqual({ cm: 38.5 });
  });

  it("accepts fractions in inches", () => {
    expect(parseLength("15 1/2", "in")).toEqual({ cm: 39.4 });
    expect(parseLength("15½", "in")).toEqual({ cm: 39.4 });
    expect(parseLength("3/4", "in")).toEqual({ cm: 1.9 });
  });

  it("strips a trailing unit", () => {
    expect(parseLength("56 cm", "cm")).toEqual({ cm: 56 });
    expect(parseLength('22"', "in")).toEqual({ cm: 55.9 });
  });

  it("rejects junk, zero, negatives and absurd values", () => {
    expect(parseLength("abc", "cm")).toEqual({ error: "Enter a number" });
    expect(parseLength("1/0", "in")).toEqual({ error: "Enter a number" });
    expect(parseLength("0", "cm")).toEqual({ error: "Must be more than 0" });
    expect(parseLength("-4", "cm")).toEqual({ error: "Enter a number" });
    expect(parseLength("301", "cm")).toHaveProperty("error");
    expect(parseLength("120", "in")).toHaveProperty("error");
  });
});
