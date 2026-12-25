import { NextResponse } from "next/server";
import { undoRule } from "@/lib/council/store";
import { crossSiteRejection, noStore } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";

/** Undo a promoted rule: the setting goes back to what it was. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Rule not found" }, { status: 404, headers: noStore });
  const r = await undoRule(id);
  return r.ok ? NextResponse.json({ undone: true }, { headers: noStore }) : NextResponse.json({ error: r.error }, { status: r.status, headers: noStore });
}
