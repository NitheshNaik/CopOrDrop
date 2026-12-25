import { NextResponse } from "next/server";
import { parseCandidateFields } from "@/lib/candidates/validation";
import { loadChecks } from "@/lib/candidates/load";
import { enqueueCandidateJobs } from "@/lib/candidates/pipeline";
import { createCandidate } from "@/lib/candidates/store";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { MAX_UPLOAD_BYTES } from "@/lib/media/upload";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

const fail = (status: number, errors: Record<string, string>, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ errors, ...extra }, { status, headers: noStore });

export async function GET() {
  return NextResponse.json({ checks: await loadChecks() }, { headers: noStore });
}

export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, MAX_UPLOAD_BYTES + 512 * 1024, "Photos must be 25 MB or smaller.");
  if (blocked) return blocked;
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, { _form: "Couldn’t read the upload. Try again." });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("fields") ?? ""));
  } catch {
    return fail(400, { _form: "Missing garment details." });
  }
  const parsed = parseCandidateFields(raw);
  const errors = parsed.ok ? {} : fieldErrors(parsed.error);
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return fail(422, { ...errors, photo: "Add a photo of the garment." });
  if (!parsed.ok) return fail(422, errors);

  const result = await createCandidate(new Uint8Array(await photo.arrayBuffer()), parsed.data);
  if (!result.ok) return fail(result.status, result.errors, result.ownedItemId ? { ownedItemId: result.ownedItemId } : {});
  if (!result.duplicate) {
    await enqueueCandidateJobs(result.candidate).catch((e: unknown) => console.error("could not queue check jobs", e instanceof Error ? e.message : e));
  }
  return NextResponse.json({ check: { id: result.candidate.id }, duplicate: result.duplicate }, { status: result.duplicate ? 200 : 201, headers: noStore });
}
