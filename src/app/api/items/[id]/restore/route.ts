import { NextResponse } from "next/server";
import { crossSiteRejection, noStore } from "@/lib/http/guard";
import { isUniqueViolation, restoreItem } from "@/lib/wardrobe/mutations";
import { isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Item not found" }, { status: 404, headers: noStore });
  try {
    if (!(await restoreItem(id))) {
      return NextResponse.json({ error: "Nothing to restore" }, { status: 404, headers: noStore });
    }
  } catch (e) {
    if (isUniqueViolation(e)) {
      return NextResponse.json(
        { error: "That photo has been added again since, so this item can’t be restored." },
        { status: 409, headers: noStore },
      );
    }
    throw e;
  }
  return NextResponse.json({ ok: true }, { headers: noStore });
}
