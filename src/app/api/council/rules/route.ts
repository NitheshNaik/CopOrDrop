import { NextResponse } from "next/server";
import { promoteRule } from "@/lib/council/store";
import { ruleSchema } from "@/lib/council/validation";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

/** Apply a reviewed council insight as a small scoring change for looks in its scope (undoable). */
export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 2048, "Too large.");
  if (blocked) return blocked;
  const parsed = ruleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  const d = parsed.data;
  const rule = await promoteRule({
    candidateId: d.candidate_id,
    insight: d.insight,
    key: d.weight_key,
    delta: d.delta,
    category: d.scope_category,
    occasion: d.scope_occasion,
  });
  return NextResponse.json({ rule }, { status: 201, headers: noStore });
}
