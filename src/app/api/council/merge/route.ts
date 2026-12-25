import { NextResponse } from "next/server";
import { loadCheck } from "@/lib/candidates/load";
import { setChoice } from "@/lib/council/store";
import { choiceSchema } from "@/lib/council/validation";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

/** Record which direction you're going with: the consensus, the best-of-3 reply, or one you pick. */
export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 1024, "Too large.");
  if (blocked) return blocked;
  const parsed = choiceSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  const { candidate_id, mode, review_id } = parsed.data;
  const view = await loadCheck(candidate_id);
  if (!view) return NextResponse.json({ error: "Check not found" }, { status: 404, headers: noStore });
  const confirmed = view.reviews.filter((r) => r.verdictConfirmed && r.verdict);
  let reviewId: string | null = null;
  let verdict: (typeof confirmed)[number]["verdict"] = null;
  if (mode !== "pick" && view.merge.counted < 2) {
    return NextResponse.json({ errors: { mode: "Confirm at least two replies first." } }, { status: 422, headers: noStore });
  }
  if (mode === "consensus") {
    if (!view.merge.consensus || view.merge.consensus === "split") {
      return NextResponse.json({ errors: { mode: "There’s no consensus to follow yet." } }, { status: 422, headers: noStore });
    }
    verdict = view.merge.consensus;
  } else {
    const id = mode === "best_of" ? view.merge.bestOf : review_id;
    const r = confirmed.find((x) => x.id === id);
    if (!r) return NextResponse.json({ errors: { review_id: "That reply has no confirmed verdict yet." } }, { status: 422, headers: noStore });
    reviewId = r.id;
    verdict = r.verdict;
  }
  await setChoice(candidate_id, { mode, reviewId, verdict, chosenAt: new Date().toISOString() });
  return NextResponse.json({ choice: { mode, reviewId, verdict } }, { headers: noStore });
}
