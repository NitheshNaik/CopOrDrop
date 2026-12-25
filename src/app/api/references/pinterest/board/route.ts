import { NextResponse } from "next/server";
import { z } from "zod";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { fetchBoard, PinterestError, resolveBoard } from "@/lib/references/pinterest-fetch";
import { pinLabel } from "@/lib/references/pinterest";

export const dynamic = "force-dynamic";

const body = z.object({ url: z.string().trim().min(1).max(2000) });

/** List a public board's pins (from its RSS feed). Nothing is saved here; the user confirms first. */
export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 8 * 1024, "Link too long.");
  if (blocked) return blocked;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Paste a board link" }, { status: 422, headers: noStore });
  try {
    const ref = await resolveBoard(parsed.data.url);
    const { title, pins } = await fetchBoard(ref);
    if (!pins.length) {
      return NextResponse.json({ error: "That board’s feed has no pins Pinterest will share. It may be empty or secret" }, { status: 404, headers: noStore });
    }
    const boardTitle = title || ref.board.replace(/-/g, " ");
    return NextResponse.json(
      { board: { ...ref, title: boardTitle }, pins: pins.map((p, i) => ({ imageUrl: p.imageUrl, pinUrl: p.pinUrl, label: pinLabel(p, boardTitle, i) })) },
      { headers: noStore },
    );
  } catch (e) {
    const message = e instanceof PinterestError ? e.message : "Couldn’t read that board";
    return NextResponse.json({ error: message }, { status: 502, headers: noStore });
  }
}
