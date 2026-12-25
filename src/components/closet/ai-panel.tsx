"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ItemAiStatus } from "@/lib/ai/jobs";
import { JOB_LABELS, SUGGESTION_LABELS, formatSuggestion } from "@/lib/ai/labels";
import { getPath, type AiSuggestions } from "@/lib/ai/suggestions";
import type { WardrobeItem } from "@/lib/db/schema";

export function AiPanel({
  item,
  status,
  onEdit,
}: {
  item: WardrobeItem;
  status: ItemAiStatus | undefined;
  /** Open the edit form at this field. */
  onEdit: (path: string) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const s: AiSuggestions | null = item.aiSuggestions;
  const filled = Object.entries(s?.filled ?? {});
  const proposals = Object.entries(s?.proposals ?? {});
  const running = (["cutout", "tag"] as const).filter((k) => status?.[k] && ["queued", "running"].includes(status[k]!.status));
  const failed = (["cutout", "tag"] as const).filter((k) => status?.[k]?.status === "failed");

  async function act(body: { path: string; action: "accept" | "dismiss" } | { action: "accept_all"; which: "filled" | "proposals" }) {
    setBusy("path" in body ? body.path + body.action : body.action + body.which);
    try {
      const res = await fetch(`/api/items/${item.id}/ai/suggestions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) toast.error("Couldn’t update that suggestion. Refresh and try again.");
      startTransition(() => router.refresh());
    } finally {
      setBusy(null);
    }
  }

  async function rerun(force: boolean) {
    setBusy("rerun");
    try {
      const res = await fetch(`/api/items/${item.id}/ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      if (!res.ok) toast.error("Couldn’t queue the AI steps.");
      startTransition(() => router.refresh());
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="ai-heading" className="grid gap-3 border-t border-border pt-5">
      <div className="flex items-center justify-between gap-3">
        <h3 id="ai-heading" className="flex items-center gap-2 font-sans text-base font-medium tracking-normal">
          <Sparkles aria-hidden className="size-4" /> AI suggestions
        </h3>
        <Button variant="ghost" size="sm" disabled={busy !== null || running.length > 0} onClick={() => rerun(true)}>
          Re-run AI
        </Button>
      </div>

      <div aria-live="polite" className="grid gap-1 text-sm">
        {running.map((k) => (
          <p key={k} className="text-muted-foreground">
            {JOB_LABELS[k].busy}
          </p>
        ))}
        {failed.map((k) => (
          <p key={k} className="text-destructive">
            {JOB_LABELS[k].failed}: {status?.[k]?.error ?? "unknown error"}.{" "}
            <button type="button" className="underline underline-offset-4" onClick={() => rerun(false)} disabled={busy !== null}>
              Retry
            </button>
          </p>
        ))}
      </div>

      {filled.length === 0 && proposals.length === 0 && running.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {s ? "Nothing waiting for review." : "No AI suggestions yet."}
        </p>
      )}

      {filled.length > 0 && (
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Filled in by AI{s ? ` (${s.confidence} confidence)` : ""}. Keep it, or edit it to fix.
            </p>
            {filled.length > 1 && (
              <Button size="xs" disabled={busy !== null} onClick={() => act({ action: "accept_all", which: "filled" })}>
                Keep all
              </Button>
            )}
          </div>
          <ul className="divide-y divide-border">
            {filled.map(([path, value]) => (
              <li key={path} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 break-words">
                  <span className="text-muted-foreground">{SUGGESTION_LABELS[path] ?? path}: </span>
                  {formatSuggestion(path, value)}
                </span>
                <span className="flex gap-1">
                  <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => act({ path, action: "accept" })}>
                    Keep
                  </Button>
                  <Button size="xs" variant="ghost" disabled={busy !== null} onClick={() => onEdit(path)}>
                    Edit
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {proposals.length > 0 && (
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">The AI sees these differently. Your values stay unless you switch.</p>
            {proposals.length > 1 && (
              <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => act({ action: "accept_all", which: "proposals" })}>
                Use all AI values
              </Button>
            )}
          </div>
          <ul className="divide-y divide-border">
            {proposals.map(([path, value]) => (
              <li key={path} className="grid gap-1.5 py-2 text-sm">
                <span>
                  <span className="text-muted-foreground">{SUGGESTION_LABELS[path] ?? path}: </span>
                  yours is {formatSuggestion(path, getPath(item, path))}; AI suggests {formatSuggestion(path, value)}
                </span>
                <span className="flex gap-1">
                  <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => act({ path, action: "accept" })}>
                    Use AI value
                  </Button>
                  <Button size="xs" variant="ghost" disabled={busy !== null} onClick={() => act({ path, action: "dismiss" })}>
                    Keep mine
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
