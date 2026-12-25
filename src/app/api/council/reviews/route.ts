import { NextResponse } from "next/server";
import { saveReview } from "@/lib/council/store";
import { reviewSchema } from "@/lib/council/validation";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

/** Paste a reply from one free AI chat. Re-pasting for the same provider replaces it. */
export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 96 * 1024, "That reply is too long.");
  if (blocked) return blocked;
  const parsed = reviewSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  const row = await saveReview(parsed.data.candidate_id, parsed.data.provider, parsed.data.text);
  if (!row) return NextResponse.json({ error: "Check not found" }, { status: 404, headers: noStore });
  return NextResponse.json(
    { review: { id: row.id, verdict: row.verdict, confirmed: row.verdictConfirmed, method: row.parseMethod } },
    { status: 201, headers: noStore },
  );
}
