import { describe, expect, it } from "vitest";
import { runHealthChecks, type HealthProbes } from "./health";

const healthy: HealthProbes = {
  db: async () => {},
  pgvector: async () => "0.8.1",
  worker: async () => {},
};

describe("runHealthChecks", () => {
  it("reports ok when every probe passes", async () => {
    const report = await runHealthChecks(healthy);
    expect(report.status).toBe("ok");
    expect(report.checks.pgvector).toMatchObject({ ok: true, detail: "0.8.1" });
    expect(report.checks.db.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("is degraded when the database is down", async () => {
    const report = await runHealthChecks({
      ...healthy,
      db: async () => {
        throw new Error("connect ECONNREFUSED 127.0.0.1:5432");
      },
    });
    expect(report.status).toBe("degraded");
    expect(report.checks.db).toMatchObject({ ok: false, error: "connect ECONNREFUSED 127.0.0.1:5432" });
    expect(report.checks.worker.ok).toBe(true);
  });

  it("is degraded when pgvector is not installed", async () => {
    const report = await runHealthChecks({ ...healthy, pgvector: async () => null });
    expect(report.status).toBe("degraded");
    expect(report.checks.pgvector.ok).toBe(false);
    expect(report.checks.pgvector.error).toMatch(/db:migrate/);
  });

  it("times out a hung worker instead of hanging the route", async () => {
    const report = await runHealthChecks(
      { ...healthy, worker: () => new Promise<void>(() => {}) },
      50,
    );
    expect(report.status).toBe("degraded");
    expect(report.checks.worker).toMatchObject({ ok: false, error: "timed out after 50ms" });
  });

  it("handles non-Error rejections", async () => {
    const report = await runHealthChecks({ ...healthy, worker: () => Promise.reject("nope") });
    expect(report.checks.worker.error).toBe("unknown error");
  });
});
