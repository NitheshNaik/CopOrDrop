import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@/lib/wardrobe/taxonomy";
import { cutoutInput, garmentFor } from "./garment";

describe("garment-only cut-outs", () => {
  it("keeps the right clothing for each kind of garment", () => {
    expect(garmentFor("shirt")).toBe("upper");
    expect(garmentFor("pants")).toBe("lower");
    expect(garmentFor("kurta")).toBe("long_top");
    expect(garmentFor("dupatta")).toBe("any");
    expect(garmentFor("shoes")).toBeNull();
  });

  it("covers every category", () => {
    for (const c of CATEGORIES) expect(garmentFor(c) === null || typeof garmentFor(c) === "string").toBe(true);
  });

  it("only garments the clothing model knows get a garment input; every cut-out is a tight crop", () => {
    expect(cutoutInput("shirt", "originals/a.jpg", "cutouts/a.png")).toEqual({
      input: { image_path: "originals/a.jpg", output_path: "cutouts/a.png", crop: "tight-alpha", garment: "upper" },
      memoKey: { crop: "tight-alpha", garment: "upper" },
    });
    expect(cutoutInput("shoes", "originals/a.jpg", "cutouts/a.png")).toEqual({
      input: { image_path: "originals/a.jpg", output_path: "cutouts/a.png", crop: "tight-alpha" },
      memoKey: { crop: "tight-alpha" },
    });
  });
});
