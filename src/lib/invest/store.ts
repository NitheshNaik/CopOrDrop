import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { gapDismissals, type GapDismissal } from "@/lib/db/schema";
import type { DismissReason } from "./vocab";

export async function listDismissals(): Promise<GapDismissal[]> {
  return getDb().select().from(gapDismissals).orderBy(gapDismissals.createdAt);
}

export async function dismiss(key: string, reason: DismissReason): Promise<void> {
  await getDb()
    .insert(gapDismissals)
    .values({ key, reason })
    .onConflictDoUpdate({ target: gapDismissals.key, set: { reason } });
}

export async function undismiss(key: string): Promise<boolean> {
  const rows = await getDb().delete(gapDismissals).where(eq(gapDismissals.key, key)).returning({ key: gapDismissals.key });
  return rows.length > 0;
}
