import { describe, expect, it } from "vitest";
import { importablePhotos, labelFromFilename } from "./import-name";

describe("labelFromFilename", () => {
  it.each([
    ["rust-kurta_white pyjama (2).jpg", 0, "Rust kurta white pyjama"],
    ["Wedding/navy sherwani look.webp", 0, "Navy sherwani look"],
    ["linen.shirt.and.chinos.png", 0, "Linen shirt and chinos"],
    ["8f3a9c21d4e6b7a0.jpg", 2, "Imported look 3"],
    ["1234567890.jpg", 0, "Imported look 1"],
    ["IMG_20240512_1830.jpg", 4, "Imported look 5"],
    ["Screenshot 2026-03-02 101500.png", 0, "Imported look 1"],
    [".jpg", 0, "Imported look 1"],
  ])("%s → %s", (name, i, want) => expect(labelFromFilename(name, i)).toBe(want));

  it("caps long names at 80 characters", () => {
    expect(labelFromFilename(`${"long ".repeat(30)}.jpg`, 0).length).toBeLessThanOrEqual(80);
  });
});

describe("importablePhotos", () => {
  const f = (name: string, type: string) => ({ name, type });
  it("keeps JPEG, PNG and WebP, skips the rest, and sorts by path", () => {
    const r = importablePhotos([f("b10.jpg", "image/jpeg"), f("notes.txt", "text/plain"), f("b2.png", ""), f("a.heic", "image/heic"), f("c.webp", "image/webp")], (x) => x.name);
    expect(r.photos.map((x) => x.name)).toEqual(["b2.png", "b10.jpg", "c.webp"]);
    expect(r.skipped.map((x) => x.name)).toEqual(["a.heic", "notes.txt"]);
  });
});
