import { NextResponse } from "next/server";
import { enqueueCandidateJobs } from "@/lib/candidates/pipeline";
import { getCandidate } from "@/lib/candidates/store";
import { crossSiteRejection, noStore } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";

/** Read the photo again (cut-out + tags). Fields you edited are kept. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  const c = isUuid(id) ? await getCandidate(id) : null;
  if (!c) return NextResponse.json({ error: "Check not found" }, { status: 404, headers: noStore });
  if (c.status !== "evaluating") return NextResponse.json({ error: "This check has already been decided." }, { status: 409, headers: noStore });
  await enqueueCandidateJobs(c);
  return NextResponse.json({ queued: true }, { status: 202, headers: noStore });
}
