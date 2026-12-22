"use client";

import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { CheckResult, HealthReport } from "@/lib/health";
import { cn } from "@/lib/utils";

const LABELS: Record<keyof HealthReport["checks"], string> = {
  db: "Postgres",
  pgvector: "pgvector",
  worker: "AI worker",
};

type State = { kind: "loading" } | { kind: "ready"; report: HealthReport } | { kind: "error" };

export function SystemStatus() {
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const body = (await res.json()) as Partial<HealthReport>;
      setState(body.checks ? { kind: "ready", report: body as HealthReport } : { kind: "error" });
    } catch {
      setState({ kind: "error" });
    }
  }, []);

  useEffect(() => {
    // Initial fetch on mount; setState runs only after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <section aria-labelledby="status-heading" className="border-t border-border pt-6">
      <div className="flex items-baseline justify-between">
        <h2 id="status-heading" className="text-xs font-sans font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Atelier systems
        </h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setState({ kind: "loading" });
            void load();
          }}
        >
          <RefreshCw /> Recheck
        </Button>
      </div>
      <dl className="mt-4 divide-y divide-border border-y border-border">
        {(Object.keys(LABELS) as (keyof HealthReport["checks"])[]).map((key) => {
          const check: CheckResult | undefined = state.kind === "ready" ? state.report.checks[key] : undefined;
          return (
            <div key={key} className="flex items-center justify-between py-3 text-sm">
              <dt>{LABELS[key]}</dt>
              <dd className="flex items-center gap-3 tabular-nums text-muted-foreground">
                {check && <span>{check.detail ?? `${check.latencyMs} ms`}</span>}
                <span
                  className={cn(
                    "inline-block size-2 rounded-full",
                    state.kind === "loading" && "bg-muted-foreground/40 animate-pulse",
                    state.kind === "error" && "bg-destructive",
                    check && (check.ok ? "bg-sage" : "bg-destructive"),
                  )}
                  title={check?.error}
                  aria-label={state.kind === "loading" ? "checking" : check?.ok ? "online" : "offline"}
                />
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
