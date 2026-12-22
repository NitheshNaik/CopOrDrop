"use client";

import { useEffect, useState } from "react";
import type { HealthReport } from "@/lib/health";

const NAMES = { db: "Database", pgvector: "Vector search", worker: "AI worker" } as const;

/** Quiet when everything works; names what is down otherwise. */
export function HealthDot() {
  const [down, setDown] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json() as Promise<Partial<HealthReport>>)
      .then((body) => {
        if (cancelled) return;
        const checks = body.checks;
        setDown(
          checks
            ? (Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((k) => !checks[k].ok).map((k) => NAMES[k])
            : ["Database"],
        );
      })
      .catch(() => !cancelled && setDown(["App server"]));
    return () => {
      cancelled = true;
    };
  }, []);

  if (down === null || down.length === 0) {
    return <span className="sr-only" role="status">{down ? "All systems running" : ""}</span>;
  }
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-destructive">
      <span aria-hidden className="size-2 rounded-full bg-destructive" />
      {down.join(", ")} offline
    </p>
  );
}
