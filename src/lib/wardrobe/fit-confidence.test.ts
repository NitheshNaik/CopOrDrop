import { describe, expect, it } from "vitest";
import { computeFitConfidence } from "./fit-confidence";

describe("computeFitConfidence", () => {
  const fullShirt = { chest_flat: 56, shoulder: 46, length: 74, sleeve: 63 };

  it("is high when all core measurements and stretch + drape are known", () => {
    expect(
      computeFitConfidence({ category: "shirt", measurements_cm: fullShirt, stretch: "none", drape: "structured" }),
    ).toBe("high");
  });

  it("drops to medium when fabric behaviour is unknown", () => {
    expect(computeFitConfidence({ category: "shirt", measurements_cm: fullShirt })).toBe("medium");
    expect(computeFitConfidence({ category: "shirt", measurements_cm: fullShirt, stretch: "slight" })).toBe("medium");
  });

  it("is medium at exactly half the core measurements", () => {
    expect(computeFitConfidence({ category: "shirt", measurements_cm: { chest_flat: 56, length: 74 } })).toBe("medium");
  });

  it("is low below half", () => {
    expect(computeFitConfidence({ category: "shirt", measurements_cm: { chest_flat: 56 } })).toBe("low");
    expect(computeFitConfidence({ category: "kurta", measurements_cm: {} })).toBe("low");
  });

  it("ignores optional measurements", () => {
    // T-shirt sleeve is optional: 3 core facts.
    expect(
      computeFitConfidence({
        category: "tshirt",
        measurements_cm: { chest_flat: 52, shoulder: 44, length: 70 },
        stretch: "moderate",
        drape: "fluid",
      }),
    ).toBe("high");
  });

  it("does not need fabric for dupattas and hats", () => {
    expect(computeFitConfidence({ category: "dupatta", measurements_cm: { length: 225, width: 90 } })).toBe("high");
    expect(computeFitConfidence({ category: "hat", measurements_cm: { head_circumference: 58 } })).toBe("high");
  });

  it("uses size as the core fact for shoes", () => {
    expect(computeFitConfidence({ category: "shoes", measurements_cm: {}, hasSize: true })).toBe("high");
    expect(computeFitConfidence({ category: "shoes", measurements_cm: { insole_length: 27 } })).toBe("low");
  });

  it("is null for categories with nothing to fit", () => {
    expect(computeFitConfidence({ category: "socks", measurements_cm: {} })).toBeNull();
    expect(computeFitConfidence({ category: "accessory", measurements_cm: {} })).toBeNull();
  });
});
