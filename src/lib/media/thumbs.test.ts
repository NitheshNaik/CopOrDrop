import { mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mediaImageLoader from "./image-loader";
import { ensureThumb, parseThumbRequest, thumbPath } from "./thumbs";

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
