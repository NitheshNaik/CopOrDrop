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
  return { width, quality };
}

/** Where the resized copy of `relative` ("cutouts/abc.png") lives. */
export function thumbPath(relative: string, t: ThumbRequest, root = mediaRoot()): string {
  const { dir, name } = path.posix.parse(relative);
  return path.join(root, THUMB_DIR, dir, `${name}.w${t.width}q${t.quality}.webp`);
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
    await sharp(await readFile(source))
      .rotate() // apply EXIF orientation: phone photos are often stored sideways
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
