import { councilPacket } from "@/lib/candidates/load";
import { renderImage } from "@/lib/council/images";
import { isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";

/** Council image n (1–4), rendered fresh as PNG: no EXIF, GPS or file names. */
export async function GET(req: Request, { params }: { params: Promise<{ candidateId: string; n: string }> }) {
  const { candidateId, n } = await params;
  const index = Number(n);
  if (!isUuid(candidateId) || !Number.isInteger(index) || index < 1 || index > 4) return new Response("Not found", { status: 404 });
  const packet = await councilPacket(candidateId, false);
  const plan = packet?.plans[index - 1];
  if (!plan) return new Response("Not found", { status: 404 });
  let png: Buffer;
  try {
    png = await renderImage(plan);
  } catch {
    return new Response("Image unavailable", { status: 404 });
  }
  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(download ? { "Content-Disposition": `attachment; filename="council-${index}.png"` } : {}),
    },
  });
}
