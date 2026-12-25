import { NextResponse } from "next/server";
import { aiStatusForItems, setPhotoMode } from "@/lib/ai/jobs";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";
import { isPhotoMode } from "@/lib/wardrobe/taxonomy";

export const dynamic = "force-dynamic";

/** `{ "mode": "cutout" | "original" }`: cut the background out, or keep the photo as uploaded. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 256, "Too large.");
  if (blocked) return blocked;
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { mode?: unknown } | null;
  if (!isPhotoMode(body?.mode)) return NextResponse.json({ error: "Choose cutout or original" }, { status: 422, headers: noStore });
  const item = isUuid(id) ? await setPhotoMode(id, body.mode) : null;
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404, headers: noStore });
  return NextResponse.json({ mode: item.photoMode, statuses: await aiStatusForItems([id]) }, { headers: noStore });
}
