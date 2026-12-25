"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** While the worker is still reading photos, refresh the server view every few seconds. */
export function AiRefresh({ pending, every = 4000 }: { pending: boolean; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => router.refresh(), every);
    return () => clearInterval(t);
  }, [pending, every, router]);
  return pending ? (
    <p role="status" className="text-xs text-muted-foreground">
      Reading photos in the background. This page updates by itself.
    </p>
  ) : null;
}
