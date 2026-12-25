import { describe, expect, it } from "vitest";
import { tagResultSchema } from "./tag-schema";

const base = {
  sub_category: "button_down",
  visual_weight: "subtle_weave",
  craft_origin: "Linen",
  fabric_primary: "COTTON",
  weight_tier: "light",
  stretch: "none",
  drape: "structured",
  occasion_bands: ["work_smart", "work_smart", "casual_hangout"],
  confidence: "high",
};

describe("tagResultSchema", () => {
  it("lower-cases free text and removes duplicate occasions", () => {
    const r = tagResultSchema.parse(base);
    expect(r.craft_origin).toBe("linen");
    expect(r.fabric_primary).toBe("cotton");
    expect(r.occasion_bands).toEqual(["work_smart", "casual_hangout"]);
  });

  it("turns placeholder text into a real empty value (seen from qwen3-vl)", () => {
    for (const placeholder of ["null", "None", " N/A ", "unknown", ""]) {
      const r = tagResultSchema.parse({ ...base, craft_origin: placeholder, sub_category: placeholder });
      expect(r.craft_origin).toBeNull();
      expect(r.sub_category).toBeNull();
    }
  });

  it("rejects values outside the fixed lists", () => {
    expect(tagResultSchema.safeParse({ ...base, visual_weight: "sequins" }).success).toBe(false);
  });
});
