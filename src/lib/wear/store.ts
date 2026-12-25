import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { wardrobeItems, wearLogItems, wearLogs } from "@/lib/db/schema";
import type { LoggedWear } from "@/lib/engine/types";
import type { WearLogInput } from "./validation";

export class UnknownItemsError extends Error {}

/** Record a door check; bumps wear_count / last_worn_at for the pieces actually worn. */
export async function createWearLog(input: WearLogInput, mirrorPhotoPath: string | null, wornOn = new Date()): Promise<string> {
  return getDb().transaction(async (tx) => {
    const ids = input.items.map((i) => i.item_id);
    const live = await tx
      .select({ id: wardrobeItems.id })
      .from(wardrobeItems)
      .where(and(inArray(wardrobeItems.id, ids), isNull(wardrobeItems.deletedAt)));
    if (live.length !== ids.length) throw new UnknownItemsError("Some garments no longer exist");

    const [log] = await tx
      .insert(wearLogs)
      .values({
        wornOn,
        occasion: input.occasion,
        outcome: input.outcome,
        weatherIgnored: input.weather_ignored,
        note: input.note || null,
        mirrorPhotoPath,
      })
      .returning({ id: wearLogs.id });
    await tx.insert(wearLogItems).values(
      input.items.map((i) => ({ wearLogId: log!.id, itemId: i.item_id, slot: i.slot, fitFeedback: i.fit_feedback, rejected: i.rejected })),
    );
    const worn = input.items.filter((i) => !i.rejected).map((i) => i.item_id);
    await tx
      .update(wardrobeItems)
      .set({
        wearCount: sql`${wardrobeItems.wearCount} + 1`,
        lastWornAt: sql`greatest(${wardrobeItems.lastWornAt}, ${wornOn.toISOString()}::timestamptz)`,
      })
      .where(inArray(wardrobeItems.id, worn));
    return log!.id;
  });
}

/** Undo a door check: reverse the counts and recompute last-worn from the remaining logs. */
export async function deleteWearLog(id: string): Promise<{ mirrorPhotoPath: string | null } | null> {
  return getDb().transaction(async (tx) => {
    const [log] = await tx.select().from(wearLogs).where(eq(wearLogs.id, id)).for("update");
    if (!log) return null;
    const items = await tx
      .select({ itemId: wearLogItems.itemId })
      .from(wearLogItems)
      .where(and(eq(wearLogItems.wearLogId, id), eq(wearLogItems.rejected, false)));
    await tx.delete(wearLogs).where(eq(wearLogs.id, id));
    const worn = items.map((i) => i.itemId);
    if (worn.length) {
      await tx
        .update(wardrobeItems)
        .set({
          wearCount: sql`greatest(${wardrobeItems.wearCount} - 1, 0)`,
          lastWornAt: sql`(
            select max(${wearLogs.wornOn}) from ${wearLogs}
            join ${wearLogItems} on ${wearLogItems.wearLogId} = ${wearLogs.id}
            where ${wearLogItems.itemId} = ${wardrobeItems.id} and ${wearLogItems.rejected} = false
          )`,
        })
        .where(inArray(wardrobeItems.id, worn));
    }
    return { mirrorPhotoPath: log.mirrorPhotoPath };
  });
}

/** All door checks in engine form (oldest first). One query, no N+1. */
export async function loggedWears(): Promise<LoggedWear[]> {
  const rows = await getDb()
    .select({
      id: wearLogs.id,
      wornOn: wearLogs.wornOn,
      outcome: wearLogs.outcome,
      occasion: wearLogs.occasion,
      itemId: wearLogItems.itemId,
      slot: wearLogItems.slot,
      fitFeedback: wearLogItems.fitFeedback,
      rejected: wearLogItems.rejected,
    })
    .from(wearLogs)
    .innerJoin(wearLogItems, eq(wearLogItems.wearLogId, wearLogs.id))
    .orderBy(wearLogs.wornOn);
  const byLog = new Map<string, LoggedWear>();
  for (const r of rows) {
    let log = byLog.get(r.id);
    if (!log) {
      log = { wornOn: r.wornOn.toISOString(), outcome: r.outcome, occasion: r.occasion, items: [] };
      byLog.set(r.id, log);
    }
    log.items.push({ itemId: r.itemId, slot: r.slot, fitFeedback: r.fitFeedback, rejected: r.rejected });
  }
  return [...byLog.values()];
}

export interface RecentWear {
  id: string;
  wornOn: string;
  outcome: (typeof wearLogs.$inferSelect)["outcome"];
  occasion: (typeof wearLogs.$inferSelect)["occasion"];
  itemNames: string[];
}

export async function recentWearLogs(limit = 5): Promise<RecentWear[]> {
  const logs = await getDb().select().from(wearLogs).orderBy(desc(wearLogs.wornOn)).limit(limit);
  if (!logs.length) return [];
  const items = await getDb()
    .select({ logId: wearLogItems.wearLogId, name: wardrobeItems.name, rejected: wearLogItems.rejected })
    .from(wearLogItems)
    .innerJoin(wardrobeItems, eq(wardrobeItems.id, wearLogItems.itemId))
    .where(inArray(wearLogItems.wearLogId, logs.map((l) => l.id)));
  return logs.map((l) => ({
    id: l.id,
    wornOn: l.wornOn.toISOString(),
    outcome: l.outcome,
    occasion: l.occasion,
    itemNames: items.filter((i) => i.logId === l.id && !i.rejected).map((i) => i.name),
  }));
}
