import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderImage } from "./images";

let root: string;
const prev = process.env.MEDIA_DIR;

async function photoWithGps(file: string, color: string) {
  const buf = await sharp({ create: { width: 120, height: 160, channels: 3, background: color } })
    .jpeg()
    .withExif({ IFD0: { Artist: "Someone", Copyright: "Private" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 58/1 0/1" } })
    .toBuffer();
  await writeFile(file, buf);
  return buf;
}

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "council-img-"));
  process.env.MEDIA_DIR = root;
  await mkdir(path.join(root, "candidates"));
  await mkdir(path.join(root, "originals"));
  const src = await photoWithGps(path.join(root, "candidates", "a.jpg"), "#203050");
  await photoWithGps(path.join(root, "originals", "b.jpg"), "#f0f0f0");
  // The test is only meaningful if the source really has EXIF.
  expect((await sharp(src).metadata()).exif).toBeDefined();
});

afterAll(async () => {
  if (prev === undefined) delete process.env.MEDIA_DIR;
  else process.env.MEDIA_DIR = prev;
  await rm(root, { recursive: true, force: true });
});

describe("council images", () => {
  it("a single garment comes out as PNG with no EXIF, GPS or text chunks", async () => {
    const png = await renderImage({ caption: "x", sources: ["candidates/a.jpg"] });
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe("png");
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(png.includes(Buffer.from("Someone"))).toBe(false);
  });

  it("an outfit board composites several pieces, also metadata-free", async () => {
    const png = await renderImage({ caption: "x", sources: ["candidates/a.jpg", "originals/b.jpg"] });
    const meta = await sharp(png).metadata();
    expect([meta.width, meta.height]).toEqual([900, 1100]);
    expect(meta.exif).toBeUndefined();
    expect(png.includes(Buffer.from("Private"))).toBe(false);
  });

  it("ignores paths outside the media folders", async () => {
    await expect(renderImage({ caption: "x", sources: ["../secret.jpg"] })).rejects.toThrow();
  });
});
