import { NextResponse } from "next/server";
import { confirmVerdict, deleteReview } from "@/lib/council/store";
import { confirmSchema } from "@/lib/council/validation";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "Reply not found" }, { status: 404, headers: noStore });

/** Confirm or correct the verdict read from a reply. */
export async function PATCH(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 1024, "Too large.");
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const parsed = confirmSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  return (await confirmVerdict(id, parsed.data.verdict)) ? NextResponse.json({ ok: true }, { headers: noStore }) : notFound();
}

export async function DELETE(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  return (await deleteReview(id)) ? NextResponse.json({ deleted: true }, { headers: noStore }) : notFound();
}
