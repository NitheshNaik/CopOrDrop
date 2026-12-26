import { describe, expect, it } from "vitest";
import { candidateJobs } from "./pipeline";

const env = { CUTOUT_MODEL: "isnet-general-use", OLLAMA_MODEL: "vlm" } as Parameters<typeof candidateJobs>[1];
const sha = "b".repeat(64);
const check = { category: "shirt" as const, name: "Oxford", imageSha256: sha, imagePath: `candidates/${sha}.png` };

describe("AI steps for a check", () => {
  it("removing the background makes a cut-out and tags from it", () => {
    const jobs = candidateJobs({ ...check, photoMode: "cutout" }, env);
    expect(jobs.map((j) => j.kind)).toEqual(["cutout", "tag"]);
    expect(jobs[1]!.input).toMatchObject({ prefer_image_path: `cutouts/cand-${sha}.png` });
  });

  it("keeping the photo skips the cut-out and tags from the photo", () => {
    const jobs = candidateJobs({ ...check, photoMode: "original" }, env);
    expect(jobs.map((j) => j.kind)).toEqual(["tag"]);
    expect(jobs[0]!.input).toMatchObject({ prefer_image_path: check.imagePath });
  });
});
