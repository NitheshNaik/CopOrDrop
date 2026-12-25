import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { acceptAllSuggestions, acceptSuggestion, dismissSuggestion, SUGGESTION_PATHS } from "@/lib/ai/suggestions";
import { getDb } from "@/lib/db/client";
import { wardrobeItems, type WardrobeItem } from "@/lib/db/schema";
import { crossSiteRejection, noStore } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";
import { withFitConfidence } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

const bodySchema = z.union([
  z.object({
    path: z.enum(SUGGESTION_PATHS as [string, ...string[]]),
    action: z.enum(["accept", "dismiss"]),
  }),
  // "Keep all": every AI fill, every proposal, or both.
  z.object({ action: z.literal("accept_all"), which: z.enum(["filled", "proposals", "all"]).default("all") }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!isUuid(id) || !body.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400, headers: noStore });
  }
  const input = body.data;

  const ok = await getDb().transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(wardrobeItems)
      .where(and(eq(wardrobeItems.id, id), isNull(wardrobeItems.deletedAt)))
      .for("update");
    if (!item) return false;
    const r =
      input.action === "accept_all"
        ? acceptAllSuggestions(item, input.which)
        : input.action === "accept"
          ? acceptSuggestion(item, input.path)
          : dismissSuggestion(item, input.path);
    if (!r) return false;
    const patch = r.patch;
    await tx
      .update(wardrobeItems)
      .set({
        ...(patch.subCategory !== undefined ? { subCategory: patch.subCategory } : {}),
        ...(patch.craftOrigin !== undefined ? { craftOrigin: patch.craftOrigin } : {}),
        ...(patch.visualWeight !== undefined ? { visualWeight: patch.visualWeight as WardrobeItem["visualWeight"] } : {}),
        ...(patch.occasionBands !== undefined ? { occasionBands: patch.occasionBands as WardrobeItem["occasionBands"] } : {}),
        ...(patch.garmentSpecs ? { garmentSpecs: withFitConfidence(item.category, patch.garmentSpecs) } : {}),
        ...("confirmed" in r && Array.isArray(r.confirmed) ? { userConfirmedFields: r.confirmed as string[], userConfirmedTags: true } : {}),
        aiSuggestions: r.suggestions,
        updatedAt: new Date(),
      })
      .where(eq(wardrobeItems.id, id));
    return true;
  });

  if (!ok) return NextResponse.json({ error: "Nothing to update" }, { status: 404, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: noStore });
}
