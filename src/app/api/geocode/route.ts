import { NextResponse } from "next/server";
import { noStore } from "@/lib/http/guard";
import { geocode } from "@/lib/weather/open-meteo";

export const dynamic = "force-dynamic";

/** City search for the home location. Only the typed city name is sent to Open-Meteo. */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2 || q.length > 80) return NextResponse.json({ places: [] }, { headers: noStore });
  try {
    return NextResponse.json({ places: await geocode(q) }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "City search is unavailable (offline?)", places: [] }, { status: 503, headers: noStore });
  }
}
