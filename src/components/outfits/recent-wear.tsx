"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { OCCASION_LABELS } from "@/lib/wardrobe/taxonomy";
import type { RecentWear as RecentWearLog } from "@/lib/wear/store";
import { WEAR_OUTCOME_LABELS } from "@/lib/wear/vocab";

const date = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" });

export function RecentWear({ logs }: { logs: RecentWearLog[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<string | null>(null);
  if (!logs.length) return null;

  async function undo(id: string) {
    const res = await fetch(`/api/wear-logs/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Couldn’t remove that log.");
      return;
    }
    setConfirming(null);
    toast("Door log removed. Wear counts were rolled back.");
    startTransition(() => router.refresh());
  }

  return (
    <section aria-labelledby="recent-heading" className="grid gap-3 border-t border-border pt-6">
      <h2 id="recent-heading" className="text-sm font-semibold">
        Recent door logs
      </h2>
      <ul className="divide-y divide-border">
        {logs.map((l) => (
          <li key={l.id} className="grid grid-cols-[7rem_1fr_auto] items-baseline gap-4 py-2 text-sm">
            <span className="text-muted-foreground tabular-nums">{date.format(new Date(l.wornOn))}</span>
            <span className="min-w-0">
              <span className="truncate">{l.itemNames.join(" · ")}</span>
              <span className="block text-xs text-muted-foreground">
                {WEAR_OUTCOME_LABELS[l.outcome]}
                {l.occasion && ` · ${OCCASION_LABELS[l.occasion]}`}
              </span>
            </span>
            {confirming === l.id ? (
              <span className="flex gap-3 text-xs">
                <button type="button" disabled={pending} onClick={() => undo(l.id)} className="text-oxblood underline underline-offset-4 hover:text-foreground">
                  Confirm remove
                </button>
                <button type="button" onClick={() => setConfirming(null)} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
                  Keep
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirming(l.id)} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
