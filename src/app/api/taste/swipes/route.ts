import { NextResponse } from "next/server";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { recordSwipe, resetSwipes, tasteState, undoLastSwipe } from "@/lib/taste/store";
import { swipeSchema } from "@/lib/taste/refs";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

const summary = async () => {
  const s = await tasteState();
  return { count: s.count, strength: s.strength, traits: s.traits };
};

export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 2048, "Too large.");
  if (blocked) return blocked;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ errors: { _form: "Couldn’t read the swipe." } }, { status: 400, headers: noStore });
  }
  const parsed = swipeSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  if (!(await recordSwipe(parsed.data.winner, parsed.data.loser))) {
    return NextResponse.json({ errors: { _form: "One of those looks no longer exists." } }, { status: 422, headers: noStore });
  }
  return NextResponse.json(await summary(), { status: 201, headers: noStore });
}

/** DELETE ?last → undo the most recent swipe; ?all → forget everything learned. */
export async function DELETE(req: Request) {
  const blocked = crossSiteRejection(req);
  if (blocked) return blocked;
  const q = new URL(req.url).searchParams;
  if (q.has("all")) {
    await resetSwipes();
    return NextResponse.json(await summary(), { headers: noStore });
  }
  if (q.has("last")) {
    if (!(await undoLastSwipe())) return NextResponse.json({ error: "Nothing to undo" }, { status: 404, headers: noStore });
    return NextResponse.json(await summary(), { headers: noStore });
  }
  return NextResponse.json({ error: "Say ?last or ?all" }, { status: 422, headers: noStore });
}
