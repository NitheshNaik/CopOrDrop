import { describe, expect, it } from "vitest";
import { exportItemSchema } from "@/lib/wardrobe/export";
import { isPhotoMode } from "@/lib/wardrobe/taxonomy";
import { jobsFor } from "./jobs";

const env = { CUTOUT_MODEL: "isnet-general-use", OLLAMA_MODEL: "vlm" } as Parameters<typeof jobsFor>[1];
const item = {
  category: "shirt" as const,
  name: "Blue checks",
  imageSha256: "a".repeat(64),
  originalImagePath: `originals/${"a".repeat(64)}.png`,
};

describe("photo mode", () => {
  it("cut-out mode makes a garment-only cut-out and tags from it", () => {
    const jobs = jobsFor({ ...item, photoMode: "cutout" }, env);
    expect(jobs.map((j) => j.kind)).toEqual(["cutout", "tag"]);
    expect(jobs[0]!.input).toMatchObject({ garment: "upper" });
    expect(jobs[1]!.input.prefer_image_path).toBe(`cutouts/${"a".repeat(64)}.png`);
  });

  it("keep-as-is mode skips the cut-out and tags from the photo itself", () => {
    const jobs = jobsFor({ ...item, photoMode: "original" }, env);
    expect(jobs.map((j) => j.kind)).toEqual(["tag"]);
    expect(jobs[0]!.input.prefer_image_path).toBe(item.originalImagePath);
  });

  it("accepts only the two modes", () => {
    expect(isPhotoMode("original")).toBe(true);
    expect(isPhotoMode("crop")).toBe(false);
    expect(isPhotoMode(null)).toBe(false);
  });

  it("older exports without a photo mode import as cut-outs", () => {
    const shape = exportItemSchema.shape.photo_mode;
    expect(shape.parse(undefined)).toBe("cutout");
    expect(shape.parse("original")).toBe("original");
  });
});
