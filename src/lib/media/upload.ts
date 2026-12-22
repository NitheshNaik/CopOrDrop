import { createHash } from "node:crypto";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type ImageKind = { mime: "image/jpeg"; ext: "jpg" } | { mime: "image/png"; ext: "png" } | { mime: "image/webp"; ext: "webp" };

export type UploadCheck =
  | { ok: true; kind: ImageKind }
  | { ok: false; code: "empty" | "too_large" | "heic" | "unsupported"; message: string };

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);

/** Identify an image from its first bytes; never trust the file name or declared type. */
export function sniffImage(bytes: Uint8Array): ImageKind | "heic" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) {
    return { mime: "image/png", ext: "png" };
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp" && HEIF_BRANDS.has(ascii(bytes, 8, 12))) {
    return "heic";
  }
  return null;
}

export function checkUpload(bytes: Uint8Array): UploadCheck {
  if (bytes.length === 0) return { ok: false, code: "empty", message: "That file is empty." };
  if (bytes.length > MAX_UPLOAD_BYTES) {
    return { ok: false, code: "too_large", message: "Photos must be 25 MB or smaller." };
  }
  const kind = sniffImage(bytes);
  if (kind === "heic") {
    return {
      ok: false,
      code: "heic",
      message:
        "iPhone HEIC photos aren’t supported yet. Share it as JPEG instead (iPhone: Settings → Camera → Formats → Most Compatible).",
    };
  }
  if (!kind) return { ok: false, code: "unsupported", message: "Use a JPEG, PNG or WebP photo." };
  return { ok: true, kind };
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function originalPathFor(sha: string, kind: ImageKind): string {
  return `originals/${sha}.${kind.ext}`;
}
