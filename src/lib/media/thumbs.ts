// Server only. Resized copies of media for the closet grid and other tiles.
//
// Why not Next's built-in image optimizer: it fetches /api/media from inside the server with
// no Host header, and the localhost-only guard (src/proxy.ts, DNS rebinding) rightly refuses
// that. Resizing here keeps every request a normal browser request the guard can check.
import { mkdir, readFile, rename, stat, unlink } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { mediaRoot } from "./paths";

/** Widths next/image asks for by default (deviceSizes + imageSizes). Anything else is refused. */
export const THUMB_WIDTHS = [16, 32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840] as const;
export const DEFAULT_QUALITY = 75;

/** Folder for resized copies, inside the media root but outside every served folder. */
export const THUMB_DIR = ".thumbs";

export interface ThumbRequest {
  width: number;
  quality: number;
  /** Clean and crop first: drop stray marks, then the transparent border (see cleanGarment). */
  trim?: boolean;
}

/** Read ?w= and ?q= from a media URL; null = serve the original; "invalid" = refuse. */
export function parseThumbRequest(params: URLSearchParams): ThumbRequest | null | "invalid" {
  const w = params.get("w");
  if (w === null) return null;
  const width = Number(w);
  if (!(THUMB_WIDTHS as readonly number[]).includes(width)) return "invalid";
  const q = params.get("q");
  const quality = q === null ? DEFAULT_QUALITY : Number(q);
  if (!Number.isInteger(quality) || quality < 1 || quality > 100) return "invalid";
  return params.get("trim") === "1" ? { width, quality, trim: true } : { width, quality };
}

/** Where the resized copy of `relative` ("cutouts/abc.png") lives. */
export function thumbPath(relative: string, t: ThumbRequest, root = mediaRoot()): string {
  const { dir, name } = path.posix.parse(relative);
  return path.join(root, THUMB_DIR, dir, `${name}.w${t.width}q${t.quality}${t.trim ? "c" : ""}.webp`);
}

/**
 * Path to a WebP no wider than t.width (never upscaled), made on first use and remade when
 * the source changes (cut-outs are rewritten in place when the AI runs again).
 */
export async function ensureThumb(source: string, relative: string, t: ThumbRequest): Promise<string> {
  const out = thumbPath(relative, t);
  const [src, existing] = await Promise.all([stat(source), stat(out).catch(() => null)]);
  if (existing && existing.mtimeMs >= src.mtimeMs) return out;

  await mkdir(path.dirname(out), { recursive: true });
  const tmp = `${out}.${process.pid}.${Date.now()}.tmp`;
  try {
    // Read into memory first: sharp keeps files it opens by path open (its cache), which on
    // Windows would block the worker from rewriting a cut-out.
    const bytes = await readFile(source);
    // EXIF orientation is applied either way: phone photos are often stored sideways.
    const image = t.trim ? await cleanGarment(bytes) : sharp(bytes).rotate();
    await image
      .resize({ width: t.width, withoutEnlargement: true })
      .webp({ quality: t.quality })
      .toFile(tmp);
    await rename(tmp, out);
  } catch (e) {
    await unlink(tmp).catch(() => {});
    throw e;
  }
  return out;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A pixel counts as garment above this alpha; softer edge pixels don't move the box. */
const SOLID_ALPHA = 32;
/** A row or column counts only if this share of it is garment: drops specks and watermarks. */
const MIN_LINE_SHARE = 0.02;
/** Breathing room kept around the garment, as a share of its size. */
const TRIM_PAD = 0.01;

/**
 * The garment's bounding box in an alpha channel (row by row, `width` × `height`), or null when
 * there's nothing to trim. Rows and columns with only a few solid pixels (a stray speck, a corner
 * watermark) are ignored, so they can't stretch the box.
 */
export function contentBox(alpha: Uint8Array, width: number, height: number): Box | null {
  const rows = new Uint32Array(height);
  const cols = new Uint32Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x]! > SOLID_ALPHA) {
        rows[y]!++;
        cols[x]!++;
      }
    }
  }
  const minRow = Math.max(1, Math.round(width * MIN_LINE_SHARE));
  const minCol = Math.max(1, Math.round(height * MIN_LINE_SHARE));
  const first = (counts: Uint32Array, min: number) => counts.findIndex((n) => n >= min);
  const last = (counts: Uint32Array, min: number) => counts.findLastIndex((n) => n >= min);
  const top = first(rows, minRow);
  const left = first(cols, minCol);
  if (top < 0 || left < 0) return null;
  const bottom = last(rows, minRow);
  const right = last(cols, minCol);

  const padX = Math.round((right - left + 1) * TRIM_PAD);
  const padY = Math.round((bottom - top + 1) * TRIM_PAD);
  const box = {
    left: Math.max(0, left - padX),
    top: Math.max(0, top - padY),
    width: Math.min(width, right + padX + 1) - Math.max(0, left - padX),
    height: Math.min(height, bottom + padY + 1) - Math.max(0, top - padY),
  };
  return box.width === width && box.height === height ? null : box;
}

/** contentBox for an image file's bytes (after EXIF rotation); null for images without a border. */
export async function contentBoxOf(bytes: Buffer): Promise<Box | null> {
  const { data, info } = await sharp(bytes).rotate().ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  return contentBox(data, info.width, info.height);
}

/** Detached marks smaller than this share of the largest piece are removed (watermarks, specks). */
const MIN_MARK_SHARE = 0.005;

/**
 * Clear small detached marks from an RGBA buffer in place (e.g. a ✦ watermark beside a garment):
 * any separate patch of solid pixels smaller than MIN_MARK_SHARE of the largest patch. Big
 * separate pieces (the two shoes of a pair) stay. Returns how many pixels were cleared.
 */
export function removeMarks(rgba: Uint8Array, width: number, height: number, minShare = MIN_MARK_SHARE): number {
  const n = width * height;
  const label = new Int32Array(n); // 0 = not yet visited
  const sizes: number[] = [0];
  const stack = new Int32Array(n);
  for (let start = 0; start < n; start++) {
    if (label[start] !== 0 || rgba[start * 4 + 3]! <= SOLID_ALPHA) continue;
    const id = sizes.length;
    let size = 0;
    let top = 0;
    stack[top++] = start;
    label[start] = id;
    while (top > 0) {
      const p = stack[--top]!;
      size++;
      const x = p % width;
      const neighbours = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width];
      for (const q of neighbours) {
        if (q < 0 || q >= n || label[q] !== 0 || rgba[q * 4 + 3]! <= SOLID_ALPHA) continue;
        label[q] = id;
        stack[top++] = q;
      }
    }
    sizes.push(size);
  }
  const largest = Math.max(0, ...sizes);
  if (largest === 0) return 0;
  const small = sizes.map((s) => s < largest * minShare);
  let cleared = 0;
  for (let p = 0; p < n; p++) {
    const id = label[p]!;
    if (id === 0 || !small[id]) continue;
    rgba[p * 4] = rgba[p * 4 + 1] = rgba[p * 4 + 2] = rgba[p * 4 + 3] = 0;
    cleared++;
  }
  // The soft, barely-visible edge pixels around a cleared mark go too.
  if (cleared > 0) {
    for (let p = 0; p < n; p++) {
      if (label[p] !== 0 || rgba[p * 4 + 3] === 0) continue;
      const x = p % width;
      const near = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width];
      if (near.some((q) => q >= 0 && q < n && label[q]! > 0 && small[label[q]!])) rgba[p * 4 + 3] = 0;
    }
  }
  return cleared;
}

/**
 * The garment image for display: stray marks removed, then cropped to the garment. Images
 * without transparency come back unchanged (just EXIF-rotated). The source is never changed.
 */
export async function cleanGarment(bytes: Buffer): Promise<ReturnType<typeof sharp>> {
  const { data, info } = await sharp(bytes).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgba = new Uint8Array(data.buffer, data.byteOffset, data.length);
  removeMarks(rgba, info.width, info.height);
  const alpha = new Uint8Array(info.width * info.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]!;
  const box = contentBox(alpha, info.width, info.height);
  const image = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  return box ? image.extract(box) : image;
}

/**
 * Save a cleaned copy of `source` cropped to its content (lossless PNG) at `target`; false when
 * the image has no transparent border to crop (then no copy is written). The source is never changed.
 */
export async function writeTrimmedCopy(source: string, target: string): Promise<boolean> {
  const bytes = await readFile(source);
  const box = await contentBoxOf(bytes);
  if (!box) return false;
  await mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    await (await cleanGarment(bytes)).png().toFile(tmp);
    await rename(tmp, target);
  } catch (e) {
    await unlink(tmp).catch(() => {});
    throw e;
  }
  return true;
}
