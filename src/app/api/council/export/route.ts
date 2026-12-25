import { NextResponse } from "next/server";
import { councilPacket } from "@/lib/candidates/load";
import { exportSchema } from "@/lib/council/validation";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

/** The privacy-safe brief + dossier for pasting into free AI chats by hand. */
export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 2048, "Too large.");
  if (blocked) return blocked;
  const parsed = exportSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  const packet = await councilPacket(parsed.data.candidate_id, parsed.data.include_measurements);
  if (!packet) return NextResponse.json({ error: "Check not found" }, { status: 404, headers: noStore });
  const id = parsed.data.candidate_id;
  return NextResponse.json(
    {
      markdown: packet.markdown,
      dossier: packet.dossier,
      images: packet.images.map((im) => ({ ...im, url: `/api/council/images/${id}/${im.n}` })),
    },
    { headers: noStore },
  );
}
