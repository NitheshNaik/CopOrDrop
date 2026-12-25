"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

/** PATCH a reference and refresh the server view; returns field errors on 422. */
export function usePatchReference(id: string) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  async function patch(body: unknown, success: string): Promise<Record<string, string> | null> {
    setSaving(true);
    try {
      const res = await fetch(`/api/references/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 422) return ((await res.json()) as { errors: Record<string, string> }).errors;
      if (!res.ok) {
        toast.error("Couldn’t save. Try again.");
        return { _form: "Couldn’t save." };
      }
      toast.success(success);
      router.refresh();
      return null;
    } catch {
      toast.error("Lost contact with the app server.");
      return { _form: "Lost contact with the app server." };
    } finally {
      setSaving(false);
    }
  }
  return { patch, saving };
}
