export interface CheckResult {
  ok: boolean;
  latencyMs: number;
  detail?: string;
  error?: string;
}

export interface HealthReport {
  status: "ok" | "degraded";
  checks: { db: CheckResult; pgvector: CheckResult; worker: CheckResult };
}

export interface HealthProbes {
  /** Resolves when the database answers a trivial query. */
  db: () => Promise<void>;
  /** Resolves to the installed pgvector version, or null if the extension is missing. */
  pgvector: () => Promise<string | null>;
  /** Resolves when the AI worker's /health answers 200. */
  worker: () => Promise<void>;
}

export const PROBE_TIMEOUT_MS = 3000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "unknown error";
}

async function check<T>(
  probe: () => Promise<T>,
  evaluate: (value: T) => Pick<CheckResult, "ok" | "detail" | "error">,
  timeoutMs: number,
): Promise<CheckResult> {
  const start = performance.now();
  try {
    const value = await withTimeout(probe(), timeoutMs);
    return { ...evaluate(value), latencyMs: Math.round(performance.now() - start) };
  } catch (e) {
    return { ok: false, error: errorMessage(e), latencyMs: Math.round(performance.now() - start) };
  }
}

export async function runHealthChecks(
  probes: HealthProbes,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<HealthReport> {
  const [db, pgvector, worker] = await Promise.all([
    check(probes.db, () => ({ ok: true }), timeoutMs),
    check(
      probes.pgvector,
      (version) =>
        version ? { ok: true, detail: version } : { ok: false, error: "pgvector extension not installed (run npm run db:migrate)" },
      timeoutMs,
    ),
    check(probes.worker, () => ({ ok: true }), timeoutMs),
  ]);
  const status = db.ok && pgvector.ok && worker.ok ? "ok" : "degraded";
  return { status, checks: { db, pgvector, worker } };
}
