import path from "node:path";
import { describe, expect, it } from "vitest";
import { contentTypeFor, resolveMediaPath } from "./paths";

const root = path.resolve("/tmp/copordrop-media");

describe("resolveMediaPath", () => {
  it("resolves files inside known folders", () => {
    expect(resolveMediaPath("originals/abc.jpg", root)).toBe(path.join(root, "originals", "abc.jpg"));
    expect(resolveMediaPath(["cutouts", "x.webp"], root)).toBe(path.join(root, "cutouts", "x.webp"));
  });

  it("blocks traversal and unknown folders", () => {
    for (const bad of [
      "../etc/passwd",
      "originals/../../secret",
      "originals/..",
      "backups/db.dump",
      "originals",
      "originals/.env",
      "originals/a\\..\\..\\b",
      "originals/C:x",
      "originals/",
    ]) {
      expect(resolveMediaPath(bad, root), bad).toBeNull();
    }
  });
});

describe("contentTypeFor", () => {
  it("maps known image extensions only", () => {
    expect(contentTypeFor("a.JPG")).toBe("image/jpeg");
    expect(contentTypeFor("a.webp")).toBe("image/webp");
    expect(contentTypeFor("a.svg")).toBeNull();
  });
});
