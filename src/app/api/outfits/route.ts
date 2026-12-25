import { NextResponse } from "next/server";
import { z } from "zod";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { generateOutfits } from "@/lib/outfits/generate";
import { OCCASION_BANDS } from "@/lib/wardrobe/taxonomy";
import { SLOTS } from "@/lib/wear/vocab";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const bodySchema = z
  .object({
    occasion: z.enum(OCCASION_BANDS),
    ignore_weather: z.boolean().default(false),
    locks: z.partialRecord(z.enum(SLOTS), z.string().regex(UUID).nullable()).default({}),
    inspired_by: z.string().regex(UUID).nullable().default(null),
  })
  .strict();

export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 8 * 1024, "Request too large");
  if (blocked) return blocked;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400, headers: noStore });
  const { occasion, ignore_weather, locks, inspired_by } = parsed.data;
  const result = await generateOutfits({ occasion, ignoreWeather: ignore_weather, locks, inspiredBy: inspired_by });
  return NextResponse.json(result, { headers: noStore });
}
