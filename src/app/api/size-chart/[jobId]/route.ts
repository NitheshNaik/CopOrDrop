import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { convertSizeChart } from "@/lib/ai/size-chart";
import { getDb } from "@/lib/db/client";
import { aiJobs } from "@/lib/db/schema";
import { noStore } from "@/lib/http/guard";
import { isCategory } from "@/lib/wardrobe/taxonomy";
import { isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!isUuid(jobId)) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
  const [job] = await getDb()
    .select()
    .from(aiJobs)
    .where(and(eq(aiJobs.id, jobId), eq(aiJobs.kind, "size_chart")))
    .limit(1);
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });

  if (job.status !== "succeeded") {
    return NextResponse.json({ status: job.status, error: job.error }, { headers: noStore });
  }
  const category = String(job.input.category ?? "");
  const chart = isCategory(category) ? convertSizeChart(category, (job.result as { data?: unknown } | null)?.data) : null;
  if (!chart || chart.sizes.length === 0) {
    return NextResponse.json(
      { status: "failed", error: "No measurements could be read from that chart." },
      { headers: noStore },
    );
  }
  return NextResponse.json({ status: "succeeded", chart }, { headers: noStore });
}
