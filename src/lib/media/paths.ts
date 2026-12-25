import path from "node:path";

export const MEDIA_FOLDERS = ["originals", "cutouts", "references", "candidates", "wear"] as const;

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function mediaRoot(): string {
  // Media lives outside the build output; keep the tracer from bundling the project.
  return path.resolve(/* turbopackIgnore: true */ process.env.MEDIA_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), "media"));
}

/**
 * Resolve a media-relative path ("originals/abc.jpg" or ["originals","abc.jpg"])
 * to an absolute file path inside the media root, or null if it is unsafe.
 */
export function resolveMediaPath(relative: string | readonly string[], root = mediaRoot()): string | null {
  const segments = typeof relative === "string" ? relative.split("/") : [...relative];
  if (segments.length < 2) return null;
  const [folder] = segments;
  if (!(MEDIA_FOLDERS as readonly string[]).includes(folder ?? "")) return null;
  if (!segments.every((s) => SEGMENT.test(s) && s !== "." && s !== "..")) return null;
  const resolved = path.resolve(root, ...segments);
  return resolved.startsWith(root + path.sep) ? resolved : null;
}

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export function contentTypeFor(filePath: string): string | null {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? null;
}
