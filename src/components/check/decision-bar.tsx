"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function DecisionBar({ id, reading }: { id: string; reading: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"promote" | "pass" | null>(null);

  async function decide(action: "promote" | "pass") {
    if (busy) return;
    if (action === "promote" && !window.confirm("Move it to your closet? It starts a 30-day wear test, and the photo moves with it.")) return;
    setBusy(action);
    try {
      const res = await fetch(`/api/candidates/${id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; itemId?: string };
      if (!res.ok) return void toast.error(data.error ?? "Couldn’t save the decision.");
      toast.success(action === "promote" ? "Moved to your closet. The 30-day wear test starts now." : "Passed. It stays in your history.");
      router.refresh();
    } catch {
      toast.error("Lost contact with the app server.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" onClick={() => decide("promote")} disabled={busy !== null || reading}>
        {busy === "promote" ? "Moving…" : "Move to closet"}
      </Button>
      <Button type="button" variant="outline" onClick={() => decide("pass")} disabled={busy !== null}>
        {busy === "pass" ? "Saving…" : "Pass"}
      </Button>
      <p className="text-xs text-muted-foreground">
        {reading ? "Still reading the photo; you can move it to the closet when that’s done." : "Moving it starts a 30-day wear test."}
      </p>
    </div>
  );
}

export function CheckActions({ id, decided }: { id: string; decided: boolean }) {
  const router = useRouter();
  async function reread() {
    const res = await fetch(`/api/candidates/${id}/ai`, { method: "POST" }).catch(() => null);
    if (!res?.ok) return void toast.error("Couldn’t queue it. Is the worker running?");
    toast.success("Reading the photo again…");
    router.refresh();
  }
  async function remove() {
    const msg = decided ? "Delete this check from your history?" : "Delete this check? The photo is removed from this computer.";
    if (!window.confirm(msg)) return;
    const res = await fetch(`/api/candidates/${id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return void toast.error("Couldn’t delete it.");
    toast.success("Deleted");
    router.push("/check");
    router.refresh();
  }
  return (
    <div className="flex flex-wrap gap-2">
      {!decided && (
        <Button type="button" variant="outline" size="sm" onClick={reread}>
          Read photo again
        </Button>
      )}
      <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={remove}>
        Delete check
      </Button>
    </div>
  );
}
