import { NextResponse } from "next/server";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { dismiss, undismiss } from "@/lib/invest/store";
import { dismissalKey, dismissalSchema } from "@/lib/invest/validation";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

/** Hide an Invest Next suggestion. Never changes wardrobe items. */
export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 2 * 1024, "Request too large");
  if (blocked) return blocked;
  const parsed = dismissalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  await dismiss(parsed.data.key, parsed.data.reason);
  return NextResponse.json({ ok: true }, { status: 201, headers: noStore });
}

/** Bring a hidden suggestion back: DELETE /api/invest/dismissals?key=staple:white_tee */
export async function DELETE(req: Request) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const key = dismissalKey.safeParse(new URL(req.url).searchParams.get("key"));
  if (!key.success) return NextResponse.json({ error: "Unknown suggestion" }, { status: 422, headers: noStore });
  const removed = await undismiss(key.data);
  return NextResponse.json({ ok: removed }, { status: removed ? 200 : 404, headers: noStore });
}
