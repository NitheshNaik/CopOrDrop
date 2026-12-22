import { NextResponse } from "next/server";
import { getSql } from "@/lib/db/client";
import { getServerEnv } from "@/lib/env";
import { PROBE_TIMEOUT_MS, runHealthChecks } from "@/lib/health";

export const dynamic = "force-dynamic";

export async function GET() {
  let env;
  try {
    env = getServerEnv();
  } catch {
    return NextResponse.json(
      { status: "degraded", error: "server environment is invalid (check .env)" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const report = await runHealthChecks({
    db: async () => {
      await getSql()`select 1`;
    },
    pgvector: async () => {
      const rows = await getSql()<{ extversion: string }[]>`
        select extversion from pg_extension where extname = 'vector'
      `;
      return rows[0]?.extversion ?? null;
    },
    worker: async () => {
      const res = await fetch(`${env.WORKER_URL}/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`worker responded ${res.status}`);
    },
  });

  return NextResponse.json(report, {
    status: report.status === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
