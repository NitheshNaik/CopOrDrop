// next/image loader: our own media route resizes (see lib/media/thumbs.ts), so the browser
// asks for /api/media/...?w=640&q=75 directly. Runs in the browser: no server imports.
export default function mediaImageLoader({ src, width, quality }: { src: string; width: number; quality?: number }): string {
  if (!src.startsWith("/api/media/")) return src;
  // A src may already carry options (e.g. ?trim=1 for the outfit card).
  return `${src}${src.includes("?") ? "&" : "?"}w=${width}&q=${quality ?? 75}`;
}
