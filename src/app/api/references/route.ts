import { NextResponse } from "next/server";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { MAX_UPLOAD_BYTES } from "@/lib/media/upload";
import { loadBoard } from "@/lib/references/board";
import { enqueueReferenceJobs } from "@/lib/references/pipeline";
import { createReference } from "@/lib/references/store";
import { referenceMetaSchema } from "@/lib/references/validation";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

const fail = (status: number, errors: Record<string, string>) => NextResponse.json({ errors }, { status, headers: noStore });

export async function GET() {
  return NextResponse.json(await loadBoard(), { headers: noStore });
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
    return fail(400, { _form: "Missing reference details." });
  }
  const parsed = referenceMetaSchema.safeParse(raw);
  const errors = parsed.success ? {} : fieldErrors(parsed.error);
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return fail(422, { ...errors, photo: "Add a photo of the outfit." });
  if (!parsed.success) return fail(422, errors);

  const result = await createReference(new Uint8Array(await photo.arrayBuffer()), parsed.data);
  if (!result.ok) return fail(result.status, { photo: result.message });
  if (result.duplicate) {
    return NextResponse.json({ reference: { id: result.reference.id }, duplicate: true }, { status: 200, headers: noStore });
  }
  await enqueueReferenceJobs(result.reference).catch((e: unknown) => console.error("could not queue reference jobs", e instanceof Error ? e.message : e));
  return NextResponse.json({ reference: { id: result.reference.id }, duplicate: false }, { status: 201, headers: noStore });
}
