import { NextResponse } from "next/server";
import { z } from "zod";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { enqueueReferenceJobs } from "@/lib/references/pipeline";
import { IMAGE_HOST } from "@/lib/references/pinterest";
import { fetchPinImage, PinterestError } from "@/lib/references/pinterest-fetch";
import { createReference } from "@/lib/references/store";
import { referenceMetaSchema } from "@/lib/references/validation";

export const dynamic = "force-dynamic";

const body = z.object({
  imageUrl: z
    .string()
    .url()
    .refine((u) => {
      const url = new URL(u);
      return url.protocol === "https:" && url.hostname === IMAGE_HOST;
    }, "Not a Pinterest image"),
  label: z.string(),
});

/** Download one confirmed pin and pin it as a reference, through the same store as uploads. */
export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 8 * 1024, "Request too large.");
  if (blocked) return blocked;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ errors: { photo: "Not a Pinterest image" } }, { status: 422, headers: noStore });
  const meta = referenceMetaSchema.safeParse({ label: parsed.data.label.trim().slice(0, 80) || "Pinterest pin", occasion_tag: null });
  if (!meta.success) return NextResponse.json({ errors: { label: "Bad name" } }, { status: 422, headers: noStore });

  let bytes: Uint8Array;
  try {
    bytes = await fetchPinImage(parsed.data.imageUrl);
  } catch (e) {
    return NextResponse.json({ errors: { photo: e instanceof PinterestError ? e.message : "Couldn’t download that pin" } }, { status: 502, headers: noStore });
  }
  // Same path as a file upload: bytes are re-checked, metadata stripped, duplicates recognised by hash.
  const result = await createReference(bytes, meta.data);
  if (!result.ok) return NextResponse.json({ errors: { photo: result.message } }, { status: result.status, headers: noStore });
  if (result.duplicate) return NextResponse.json({ reference: { id: result.reference.id }, duplicate: true }, { headers: noStore });
  await enqueueReferenceJobs(result.reference).catch((e: unknown) => console.error("could not queue reference jobs", e instanceof Error ? e.message : e));
  return NextResponse.json({ reference: { id: result.reference.id }, duplicate: false }, { status: 201, headers: noStore });
}
