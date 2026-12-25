import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { resolveMediaPath } from "@/lib/media/paths";
import { checkUpload, sha256Hex } from "@/lib/media/upload";

export type MirrorResult = { ok: true; relativePath: string } | { ok: false; status: number; message: string };

/**
 * Store a door-check mirror photo: upright, max 1600 px, re-encoded as JPEG.
 * sharp drops all EXIF/GPS metadata unless asked to keep it, so nothing identifying survives.
 */
export async function storeMirrorPhoto(bytes: Uint8Array): Promise<MirrorResult> {
  const check = checkUpload(bytes);
  if (!check.ok) return { ok: false, status: check.code === "too_large" ? 413 : check.code === "empty" ? 422 : 415, message: check.message };
  const clean = await sharp(bytes).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  const relativePath = `wear/${sha256Hex(clean)}.jpg`;
  const file = resolveMediaPath(relativePath);
  if (!file) return { ok: false, status: 500, message: "Couldn’t store the photo." };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, clean);
  return { ok: true, relativePath };
}

export async function removeMirrorPhoto(relativePath: string): Promise<void> {
  const file = resolveMediaPath(relativePath);
  if (file) await rm(file, { force: true });
}
