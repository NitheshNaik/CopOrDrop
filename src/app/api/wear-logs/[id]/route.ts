import { count, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { wearLogs } from "@/lib/db/schema";
import { crossSiteRejection, noStore } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";
import { removeMirrorPhoto } from "@/lib/wear/mirror-photo";
import { deleteWearLog } from "@/lib/wear/store";

export const dynamic = "force-dynamic";

/** Undo a door log. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  const removed = isUuid(id) ? await deleteWearLog(id) : null;
  if (!removed) return NextResponse.json({ error: "Door log not found" }, { status: 404, headers: noStore });
  if (removed.mirrorPhotoPath) {
    // The same photo (same hash) could belong to another log; only delete the file if unused.
    const [{ n } = { n: 0 }] = await getDb()
      .select({ n: count() })
      .from(wearLogs)
      .where(eq(wearLogs.mirrorPhotoPath, removed.mirrorPhotoPath));
    if (n === 0) await removeMirrorPhoto(removed.mirrorPhotoPath);
  }
  return NextResponse.json({ ok: true }, { headers: noStore });
}
