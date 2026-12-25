import { NextResponse } from "next/server";
import { loadCheck } from "@/lib/candidates/load";
import { passCandidate, promoteCandidate } from "@/lib/candidates/store";
import { decisionSchema } from "@/lib/candidates/validation";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Move to closet (starts a 30-day wear test) or Pass. Saves the numbers as they were. */
export async function POST(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 1024, "Too large.");
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Check not found" }, { status: 404, headers: noStore });
  const parsed = decisionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Say promote or pass" }, { status: 422, headers: noStore });
  const view = await loadCheck(id);
  if (!view) return NextResponse.json({ error: "Check not found" }, { status: 404, headers: noStore });
  if (view.candidate.status !== "evaluating") return NextResponse.json({ error: "This check has already been decided." }, { status: 409, headers: noStore });

  if (parsed.data.action === "pass") {
    const r = await passCandidate(id, view.evaluation);
    if (r === "decided") return NextResponse.json({ error: "This check has already been decided." }, { status: 409, headers: noStore });
    return NextResponse.json({ status: "passed" }, { headers: noStore });
  }
  if (view.reading) {
    return NextResponse.json({ error: "Still reading the photo. Try again in a moment." }, { status: 409, headers: noStore });
  }
  const r = await promoteCandidate(id, view.evaluation);
  if (!r.ok) return NextResponse.json({ error: r.error, ...(r.ownedItemId ? { ownedItemId: r.ownedItemId } : {}) }, { status: r.status, headers: noStore });
  return NextResponse.json({ status: "promoted", itemId: r.item.id }, { headers: noStore });
}
