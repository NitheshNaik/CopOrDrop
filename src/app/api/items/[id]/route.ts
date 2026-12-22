import { NextResponse } from "next/server";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";
import { softDeleteItem, updateItem } from "@/lib/wardrobe/mutations";
import { fieldErrors, itemFieldsSchema } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Item not found" }, { status: 404, headers: noStore });

export async function PATCH(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 64 * 1024, "Request too large");
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return notFound();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ errors: { _form: "Invalid request." } }, { status: 400, headers: noStore });
  }
  const parsed = itemFieldsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  }
  const item = await updateItem(id, parsed.data);
  if (!item) return notFound();
  return NextResponse.json({ item: { id: item.id } }, { headers: noStore });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id) || !(await softDeleteItem(id))) return notFound();
  return NextResponse.json({ ok: true }, { headers: noStore });
}
