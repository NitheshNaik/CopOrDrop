import { NextResponse } from "next/server";
import { loadCheck } from "@/lib/candidates/load";
import { restoreOrQueueCutout } from "@/lib/candidates/pipeline";
import { deleteCandidate, updateCandidate } from "@/lib/candidates/store";
import { parseCandidateFields } from "@/lib/candidates/validation";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "Check not found" }, { status: 404, headers: noStore });

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const view = await loadCheck(id);
  return view ? NextResponse.json(view, { headers: noStore }) : notFound();
}

export async function PATCH(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 64 * 1024, "That change is too large.");
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const parsed = parseCandidateFields(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  const row = await updateCandidate(id, parsed.data);
  if (row === null) return notFound();
  if (row === "decided") return NextResponse.json({ errors: { _form: "This check has already been decided." } }, { status: 409, headers: noStore });
  // Back to "remove background" (or it never finished): show the earlier cut-out, or make one.
  if (row.photoMode === "cutout" && !row.cutoutPath) {
    await restoreOrQueueCutout(row).catch((e: unknown) => console.error("could not restore or queue the cut-out", e instanceof Error ? e.message : e));
  }
  return NextResponse.json({ ok: true }, { headers: noStore });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  return (await deleteCandidate(id)) ? NextResponse.json({ deleted: true }, { headers: noStore }) : notFound();
}
