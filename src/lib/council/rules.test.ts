import { describe, expect, it } from "vitest";
import { nextWeight } from "./store";

describe("rule promotion maths", () => {
  it("applies small changes, rounded to 2 dp and kept between 0 and 1", () => {
    expect(nextWeight(0.25, 0.1)).toBe(0.35);
    expect(nextWeight(0.15, 0.05)).toBe(0.2);
    expect(nextWeight(0.97, 0.1)).toBe(1);
    expect(nextWeight(0.03, -0.1)).toBe(0);
    expect(nextWeight(0.1 + 0.2, -0.05)).toBe(0.25);
  });
});
