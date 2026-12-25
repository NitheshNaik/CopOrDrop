import { NextResponse } from "next/server";
import { summarize } from "@/lib/engine/weather";
import { noStore } from "@/lib/http/guard";
import { getProfile } from "@/lib/profile/store";
import { homeWeather } from "@/lib/weather/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const reading = await homeWeather(await getProfile());
  return NextResponse.json(
    {
      status: reading.status,
      fetchedAt: reading.fetchedAt,
      locationLabel: reading.locationLabel,
      summary: reading.snapshot ? summarize(reading.snapshot, new Date()) : null,
    },
    { headers: noStore },
  );
}
