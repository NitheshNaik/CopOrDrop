import { NextResponse } from "next/server";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { getProfile, saveProfile } from "@/lib/profile/store";
import { profileSchema } from "@/lib/profile/validation";
import { fieldErrors } from "@/lib/wardrobe/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ profile: await getProfile() }, { headers: noStore });
}

export async function PUT(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 16 * 1024, "Request too large");
  if (blocked) return blocked;
  const body = await req.json().catch(() => null);
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ errors: fieldErrors(parsed.error) }, { status: 422, headers: noStore });
  const profile = await saveProfile(parsed.data, await getProfile());
  return NextResponse.json({ profile }, { headers: noStore });
}
