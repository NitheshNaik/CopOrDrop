// Names for references imported in bulk, taken from the file name when it says something.

const MAX = 80;

/**
 * "rust-kurta_white pyjama (2).jpg" → "Rust kurta white pyjama".
 * Saved pins are often named by a hash or a number; those get `Imported look N` instead.
 */
export function labelFromFilename(fileName: string, index: number): string {
  const base = fileName.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
  const words = base
    .replace(/\(\d+\)$/, "")
    .replace(/[_\-.+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const meaningless = !/[a-z]{3,}/i.test(words) || /^[0-9a-f ]{8,}$/i.test(words) || /^(img|image|pin|photo|screenshot|dsc|pxl)\b[\s\d]*$/i.test(words);
  if (!words || meaningless) return `Imported look ${index + 1}`;
  const label = words.charAt(0).toUpperCase() + words.slice(1);
  return label.length > MAX ? label.slice(0, MAX).trimEnd() : label;
}

/** Only photos the reference board accepts, in a stable order by path. */
export function importablePhotos<T extends { name: string; type: string }>(files: T[], pathOf: (f: T) => string): { photos: T[]; skipped: T[] } {
  const ok = (f: T) => ["image/jpeg", "image/png", "image/webp"].includes(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
  const sorted = [...files].sort((a, b) => pathOf(a).localeCompare(pathOf(b), undefined, { numeric: true }));
  return { photos: sorted.filter(ok), skipped: sorted.filter((f) => !ok(f)) };
}
