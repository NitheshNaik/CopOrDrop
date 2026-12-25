import { describe, expect, it } from "vitest";
import { convertSizeChart, sizeChartJsonSchema } from "./size-chart";

describe("convertSizeChart", () => {
  it("halves circumference values for flat keys and keeps lengths", () => {
    const chart = convertSizeChart("kurta", {
      unit: "cm",
      measurement_type: "garment_circumference",
      sizes: [{ label: "M", values: { chest_flat: 104, shoulder: 45, length: 102, sleeve: null, hem_flat: 120 } }],
    });
    expect(chart?.sizes).toEqual([{ label: "M", measurements_cm: { chest_flat: 52, shoulder: 45, length: 102, hem_flat: 60 } }]);
  });

  it("converts inches to cm", () => {
    const chart = convertSizeChart("pants", {
      unit: "in",
      measurement_type: "garment_flat",
      sizes: [{ label: "32", values: { waist_flat: 16, inseam: 30.5 } }],
    });
    expect(chart?.sizes[0]!.measurements_cm).toEqual({ waist_flat: 40.6, inseam: 77.5 });
  });

  it("drops keys that are not measurements for the category, zeros and absurd values", () => {
    const chart = convertSizeChart("shirt", {
      unit: "cm",
      measurement_type: "garment_flat",
      sizes: [
        { label: "L", values: { chest_flat: 58, inseam: 80, length: 0, sleeve: 900 } },
        { label: "XL", values: { chest_flat: null } },
      ],
    });
    expect(chart?.sizes).toEqual([{ label: "L", measurements_cm: { chest_flat: 58 } }]);
  });

  it("overrules the model when chest is clearly full-around (real qwen3-vl reply)", () => {
    // The model called this kurta chart "garment_flat"; 40–44 in chest vs 17–18 in shoulder is full-around.
    const chart = convertSizeChart("kurta", {
      unit: "in",
      measurement_type: "garment_flat",
      sizes: [
        { label: "S", values: { chest_flat: 40, shoulder: 17, length: 38, sleeve: 23.5, hem_flat: null } },
        { label: "M", values: { chest_flat: 42, shoulder: 17.5, length: 39, sleeve: 24, hem_flat: null } },
      ],
    });
    expect(chart?.measurementType).toBe("garment_circumference");
    expect(chart?.widthsAdjusted).toBe(true);
    expect(chart?.sizes[1]!.measurements_cm).toEqual({ chest_flat: 53.3, shoulder: 44.5, length: 99.1, sleeve: 61 });
  });

  it("overrules a full-around call when widths are clearly laid flat", () => {
    const chart = convertSizeChart("shirt", {
      unit: "cm",
      measurement_type: "garment_circumference",
      sizes: [{ label: "M", values: { chest_flat: 56, shoulder: 46 } }],
    });
    expect(chart?.measurementType).toBe("garment_flat");
    expect(chart?.widthsAdjusted).toBe(true);
    expect(chart?.sizes[0]!.measurements_cm.chest_flat).toBe(56);
  });

  it("decides unknown charts from the numbers without flagging an override", () => {
    const pants = convertSizeChart("pants", {
      unit: "in",
      measurement_type: "unknown",
      sizes: [{ label: "32", values: { waist_flat: 32, inseam: 30 } }],
    });
    expect(pants?.measurementType).toBe("garment_circumference");
    expect(pants?.widthsAdjusted).toBe(false);
    expect(pants?.sizes[0]!.measurements_cm.waist_flat).toBe(40.6);
  });

  it("leaves the model's call alone when the numbers are ambiguous", () => {
    const chart = convertSizeChart("shirt", {
      unit: "cm",
      measurement_type: "garment_flat",
      sizes: [{ label: "M", values: { chest_flat: 75 } }],
    });
    expect(chart?.measurementType).toBe("garment_flat");
    expect(chart?.widthsAdjusted).toBe(false);
  });

  it("never turns a body chart into a garment chart", () => {
    const chart = convertSizeChart("shirt", {
      unit: "in",
      measurement_type: "body",
      sizes: [{ label: "M", values: { chest_flat: 40, shoulder: 17 } }],
    });
    expect(chart?.measurementType).toBe("body");
  });

  it("reports body charts so the UI can warn", () => {
    expect(
      convertSizeChart("shirt", { unit: "cm", measurement_type: "body", sizes: [{ label: "M", values: { chest_flat: 96 } }] })
        ?.measurementType,
    ).toBe("body");
  });

  it("returns null for malformed replies", () => {
    expect(convertSizeChart("shirt", { sizes: "lots" })).toBeNull();
  });

  it("builds a schema listing only the category's measurement keys", () => {
    const schema = sizeChartJsonSchema("dupatta");
    expect(Object.keys(schema.properties.sizes.items.properties.values.properties)).toEqual(["length", "width"]);
  });
});
