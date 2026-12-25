import { NextResponse } from "next/server";
import { aiStatusForItems, applyFinishedJobs } from "@/lib/ai/jobs";
import { noStore } from "@/lib/http/guard";
import { isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";

/** Polled by the closet while jobs run: applies finished results, reports state. */
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").filter(isUuid).slice(0, 200);
  if (!ids.length) return NextResponse.json({ applied: 0, statuses: {} }, { headers: noStore });
  const applied = await applyFinishedJobs(ids);
  const statuses = await aiStatusForItems(ids);
  return NextResponse.json({ applied, statuses }, { headers: noStore });
}
