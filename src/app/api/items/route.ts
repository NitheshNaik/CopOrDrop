import { NextResponse } from "next/server";
import { checkUpload, MAX_UPLOAD_BYTES, sha256Hex } from "@/lib/media/upload";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { enqueueItemJobs } from "@/lib/ai/jobs";
import { createItem, findLiveBySha, isUniqueViolation, storeOriginal } from "@/lib/wardrobe/mutations";
import { isPhotoMode, type PhotoMode } from "@/lib/wardrobe/taxonomy";
import { fieldErrors, itemFieldsSchema } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

const fail = (status: number, errors: Record<string, string>, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ errors, ...extra }, { status, headers: noStore });

export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, MAX_UPLOAD_BYTES + 512 * 1024, "Photos must be 25 MB or smaller.");
  if (blocked) return blocked;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, { _form: "Couldn’t read the upload. Try again." });
  }

  let rawFields: unknown;
  try {
    rawFields = JSON.parse(String(form.get("fields") ?? ""));
  } catch {
    return fail(400, { _form: "Missing item details." });
  }
  const parsed = itemFieldsSchema.safeParse(rawFields);
  const errors = parsed.success ? {} : fieldErrors(parsed.error);

  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) {
    return fail(422, { ...errors, photo: "Add a photo of the garment." });
  }
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const check = checkUpload(bytes);
  if (!check.ok) {
    return fail(check.code === "too_large" ? 413 : 415, { ...errors, photo: check.message });
  }
  if (!parsed.success) return fail(422, errors);

  const sha = sha256Hex(bytes);
  const existing = await findLiveBySha(sha);
  if (existing) {
    return fail(409, { photo: "This photo is already in your closet." }, { duplicateOf: existing });
  }

  // "original": the photo is already cropped, so skip the cut-out and read colours from it.
  const mode = isPhotoMode(form.get("photo_mode")) ? (form.get("photo_mode") as PhotoMode) : "cutout";
  const relativePath = await storeOriginal(bytes, sha, check.kind);
  try {
    const item = await createItem(parsed.data, { relativePath, sha, mode });
    // Cut-out + tagging run in the background; a queue problem must not fail the upload.
    await enqueueItemJobs(item).catch((e: unknown) => console.error("could not queue AI jobs", e instanceof Error ? e.message : e));
    return NextResponse.json({ item: { id: item.id } }, { status: 201, headers: noStore });
  } catch (e) {
    if (isUniqueViolation(e)) {
      return fail(409, { photo: "This photo is already in your closet." }, { duplicateOf: await findLiveBySha(sha) });
    }
    throw e;
  }
}
