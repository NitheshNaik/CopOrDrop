import { NextResponse } from "next/server";
import { aiStatusForItems, enqueueItemJobs } from "@/lib/ai/jobs";
import { crossSiteRejection, noStore } from "@/lib/http/guard";
import { getItem, isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";

/** Re-run cut-out + tagging. `{ "force": true }` skips cached results. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  const item = isUuid(id) ? await getItem(id) : null;
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404, headers: noStore });
  const body = (await req.json().catch(() => ({}))) as { force?: unknown };
  await enqueueItemJobs(item, { force: body.force === true });
  return NextResponse.json({ statuses: await aiStatusForItems([id]) }, { headers: noStore });
}
