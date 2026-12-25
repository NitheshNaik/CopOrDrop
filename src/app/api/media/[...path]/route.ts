import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { contentTypeFor, resolveMediaPath } from "@/lib/media/paths";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

/** Derived files are rewritten in place when the AI runs again; everything else is named by its own hash. */
const REWRITTEN = new Set(["cutouts"]);

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  const file = resolveMediaPath(segments);
  const type = file && contentTypeFor(file);
  if (!file || !type) return notFound();

  let size: number;
  let etag: string;
  try {
    const info = await stat(file);
    if (!info.isFile()) return notFound();
    size = info.size;
    etag = `"${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}"`;
  } catch {
    return notFound();
  }
  const cache = REWRITTEN.has(segments[0] ?? "") ? "private, no-cache" : "private, max-age=31536000, immutable";
  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": cache } });
  }

  const body = Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>;
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(size),
      "Cache-Control": cache,
      ETag: etag,
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
