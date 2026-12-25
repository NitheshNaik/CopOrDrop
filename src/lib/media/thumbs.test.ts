import { mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mediaImageLoader from "./image-loader";
import { contentBox, ensureThumb, parseThumbRequest, removeMarks, thumbPath, writeTrimmedCopy, type ThumbRequest } from "./thumbs";

describe("parseThumbRequest", () => {
  it("serves the original without ?w", () => expect(parseThumbRequest(new URLSearchParams(""))).toBeNull());
  it("accepts next/image widths with a default quality", () =>
    expect(parseThumbRequest(new URLSearchParams("w=640"))).toEqual({ width: 640, quality: 75 }));
  it("refuses arbitrary sizes and qualities", () => {
    expect(parseThumbRequest(new URLSearchParams("w=641"))).toBe("invalid");
    expect(parseThumbRequest(new URLSearchParams("w=640&q=0"))).toBe("invalid");
    expect(parseThumbRequest(new URLSearchParams("w=640&q=abc"))).toBe("invalid");
  });
});

describe("image loader", () => {
  it("points media images at the resizing route and leaves others alone", () => {
    expect(mediaImageLoader({ src: "/api/media/cutouts/a.png", width: 640, quality: 75 })).toBe("/api/media/cutouts/a.png?w=640&q=75");
    expect(mediaImageLoader({ src: "/icon.png", width: 64 })).toBe("/icon.png");
    expect(mediaImageLoader({ src: "/api/media/cutouts/a.png?trim=1", width: 640 })).toBe("/api/media/cutouts/a.png?trim=1&w=640&q=75");
  });
});

describe("ensureThumb", () => {
  let root: string;
  let source: string;
  beforeAll(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "thumbs-"));
    process.env.MEDIA_DIR = root;
    source = path.join(root, "cutouts-a.png");
    await writeFile(source, await sharp({ create: { width: 1200, height: 1600, channels: 4, background: "#88aacc" } }).png().toBuffer());
  });
  afterAll(async () => {
    delete process.env.MEDIA_DIR;
    await rm(root, { recursive: true, force: true });
  });

  it("makes a WebP at the asked width, never upscaled, and reuses it", async () => {
    const out = await ensureThumb(source, "cutouts/a.png", { width: 256, quality: 75 });
    expect(out).toBe(thumbPath("cutouts/a.png", { width: 256, quality: 75 }, root));
    const meta = await sharp(await readFile(out)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 256, 341]);
    const first = (await stat(out)).mtimeMs;
    await ensureThumb(source, "cutouts/a.png", { width: 256, quality: 75 });
    expect((await stat(out)).mtimeMs).toBe(first);
    const big = await sharp(await readFile(await ensureThumb(source, "cutouts/a.png", { width: 3840, quality: 75 }))).metadata();
    expect(big.width).toBe(1200);
  });

  it("remakes the copy when the source is rewritten", async () => {
    const out = await ensureThumb(source, "cutouts/a.png", { width: 128, quality: 75 });
    // The copy is older than the source, as after the AI rewrites a cut-out.
    const hourAgo = new Date(Date.now() - 3_600_000);
    await utimes(out, hourAgo, hourAgo);
    await ensureThumb(source, "cutouts/a.png", { width: 128, quality: 75 });
    expect((await stat(out)).mtimeMs).toBeGreaterThan(hourAgo.getTime() + 60_000);
  });
});

describe("contentBox (trimming a cut-out's transparent border)", () => {
  /** A width×height alpha channel with solid rectangles. */
  const alpha = (w: number, h: number, rects: [number, number, number, number][]) => {
    const a = new Uint8Array(w * h);
    for (const [x0, y0, rw, rh] of rects) for (let y = y0; y < y0 + rh; y++) for (let x = x0; x < x0 + rw; x++) a[y * w + x] = 255;
    return a;
  };

  it("crops to the garment with a little padding", () => {
    const box = contentBox(alpha(200, 200, [[50, 60, 100, 80]]), 200, 200)!;
    expect(box).toEqual({ left: 49, top: 59, width: 102, height: 82 });
  });

  it("ignores a small speck or watermark in a corner", () => {
    const withSpeck = alpha(200, 200, [
      [50, 60, 100, 80],
      [190, 190, 3, 3],
    ]);
    expect(contentBox(withSpeck, 200, 200)).toEqual({ left: 49, top: 59, width: 102, height: 82 });
  });

  it("leaves full-frame images alone and finds nothing in an empty one", () => {
    expect(contentBox(alpha(50, 50, [[0, 0, 50, 50]]), 50, 50)).toBeNull();
    expect(contentBox(new Uint8Array(50 * 50), 50, 50)).toBeNull();
  });

  it("asks for trimming only with ?trim=1, and caches it separately", () => {
    const t = parseThumbRequest(new URLSearchParams("w=640&trim=1"));
    expect(t).toEqual({ width: 640, quality: 75, trim: true });
    expect(thumbPath("cutouts/a.png", t as ThumbRequest, "/m")).toMatch(/a\.w640q75c\.webp$/);
    expect(parseThumbRequest(new URLSearchParams("w=640"))).toEqual({ width: 640, quality: 75 });
  });
});

describe("writeTrimmedCopy (kept-as-is photos)", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "trim-"));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("saves the garment cropped out of a transparent frame and leaves the upload alone", async () => {
    // A 100 x 50 "shoe" in the middle of a 400 x 300 transparent canvas.
    const shoe = await sharp({ create: { width: 100, height: 50, channels: 4, background: "#222222" } }).png().toBuffer();
    const upload = await sharp({ create: { width: 400, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: shoe, left: 150, top: 125 }])
      .png()
      .toBuffer();
    const source = path.join(root, "originals-shoe.png");
    await writeFile(source, upload);
    const target = path.join(root, "cutouts", "trim-shoe.png");

    expect(await writeTrimmedCopy(source, target)).toBe(true);
    const meta = await sharp(await readFile(target)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 102, 52]); // shoe + 1% margin
    expect(await readFile(source)).toEqual(upload);
  });

  it("writes nothing for a photo with no transparent border", async () => {
    const source = path.join(root, "originals-full.png");
    await writeFile(source, await sharp({ create: { width: 60, height: 40, channels: 3, background: "#ccbbaa" } }).png().toBuffer());
    const target = path.join(root, "cutouts", "trim-full.png");
    expect(await writeTrimmedCopy(source, target)).toBe(false);
    await expect(stat(target)).rejects.toThrow();
  });
});

describe("removeMarks (watermark specks)", () => {
  /** RGBA buffer with solid rectangles. */
  const image = (w: number, h: number, rects: [number, number, number, number][]) => {
    const a = new Uint8Array(w * h * 4);
    for (const [x0, y0, rw, rh] of rects)
      for (let y = y0; y < y0 + rh; y++) for (let x = x0; x < x0 + rw; x++) a.set([200, 100, 50, 255], (y * w + x) * 4);
    return a;
  };
  const alphaAt = (a: Uint8Array, w: number, x: number, y: number) => a[(y * w + x) * 4 + 3];

  it("clears a small mark beside the garment and keeps the garment", () => {
    const a = image(200, 200, [
      [20, 20, 120, 160], // garment
      [170, 170, 4, 4], // ✦ mark
    ]);
    expect(removeMarks(a, 200, 200)).toBe(16);
    expect(alphaAt(a, 200, 171, 171)).toBe(0);
    expect(alphaAt(a, 200, 80, 100)).toBe(255);
  });

  it("keeps both shoes of a pair", () => {
    const a = image(200, 100, [
      [10, 30, 80, 40],
      [110, 35, 70, 35],
    ]);
    expect(removeMarks(a, 200, 100)).toBe(0);
  });
});
