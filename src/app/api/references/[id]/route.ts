import { NextResponse } from "next/server";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { loadReference } from "@/lib/references/board";
import { enqueueReferenceJobs } from "@/lib/references/pipeline";
import { deleteReference, getReference, updateReference } from "@/lib/references/store";
import { referencePatchSchema } from "@/lib/references/validation";
import { isUuid } from "@/lib/wardrobe/queries";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "Reference not found" }, { status: 404, headers: noStore });

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const view = await loadReference(id);
  return view ? NextResponse.json({ reference: view }, { headers: noStore }) : notFound();
}

export async function PATCH(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 32 * 1024, "That change is too large.");
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ errors: { _form: "Couldn’t read the change." } }, { status: 400, headers: noStore });
  }
  const parsed = referencePatchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  const updated = await updateReference(id, parsed.data);
  if (!updated) return notFound();
  return NextResponse.json({ reference: await loadReference(id) }, { headers: noStore });
}

/** POST = re-run the AI read (cut-out + signature). Confirmed signatures are kept. */
export async function POST(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const ref = await getReference(id);
  if (!ref) return notFound();
  await enqueueReferenceJobs(ref);
  return NextResponse.json({ queued: true }, { status: 202, headers: noStore });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  return (await deleteReference(id)) ? NextResponse.json({ deleted: true }, { headers: noStore }) : notFound();
}
