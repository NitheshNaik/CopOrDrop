import { NextResponse } from "next/server";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { MAX_UPLOAD_BYTES } from "@/lib/media/upload";
import { fieldErrors } from "@/lib/wardrobe/validation";
import { removeMirrorPhoto, storeMirrorPhoto } from "@/lib/wear/mirror-photo";
import { createWearLog, UnknownItemsError } from "@/lib/wear/store";
import { wearLogSchema } from "@/lib/wear/validation";

export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: noStore });

/** Door log: multipart with a `log` JSON field and an optional `photo` (mirror check). */
export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, MAX_UPLOAD_BYTES + 64 * 1024, "Photos must be 25 MB or smaller.");
  if (blocked) return blocked;
  const form = await req.formData().catch(() => null);
  if (!form) return fail(400, "Couldn’t read the request.");

  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("log") ?? ""));
  } catch {
    return fail(400, "Couldn’t read the door log.");
  }
  const parsed = wearLogSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });

  let photoPath: string | null = null;
  const photo = form.get("photo");
  if (photo instanceof File && photo.size > 0) {
    const stored = await storeMirrorPhoto(new Uint8Array(await photo.arrayBuffer()));
    if (!stored.ok) return fail(stored.status, stored.message);
    photoPath = stored.relativePath;
  }

  try {
    const id = await createWearLog(parsed.data, photoPath);
    return NextResponse.json({ id }, { status: 201, headers: noStore });
  } catch (e) {
    if (photoPath) await removeMirrorPhoto(photoPath);
    if (e instanceof UnknownItemsError) return fail(409, "Some of these garments were deleted. Refresh and try again.");
    throw e;
  }
}
