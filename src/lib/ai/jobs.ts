import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import sharp from "sharp";
import { getDb } from "@/lib/db/client";
import { aiJobs, wardrobeItems, type AiJob, type AiJobKind, type AiJobStatus, type WardrobeItem } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";
import { resolveMediaPath } from "@/lib/media/paths";
import { withFitConfidence } from "@/lib/wardrobe/validation";
import { extractPalette, type PaletteColor } from "./colors";
import { planTagApplication } from "./suggestions";
import { tagJsonSchema, tagPrompt, tagResultSchema } from "./tag-schema";

export interface JobState {
  status: AiJobStatus;
  error: string | null;
}
export type ItemAiStatus = Partial<Record<"cutout" | "tag", JobState>>;

const ACTIVE: AiJobStatus[] = ["queued", "running"];

export function cutoutPathFor(sha: string): string {
  return `cutouts/${sha}.png`;
}

/** Nudge the worker so queued jobs start now instead of at its next poll. */
export async function wakeWorker(): Promise<void> {
  try {
    await fetch(`${getServerEnv().WORKER_URL}/jobs/wake`, { method: "POST", signal: AbortSignal.timeout(1000) });
  } catch {
    // Worker down: jobs stay queued and run when it starts.
  }
}

interface PlannedJob {
  kind: AiJobKind;
  model: string;
  input: Record<string, unknown>;
  /** Extra condition for reusing an earlier result (tags depend on category). */
  memoKey?: Record<string, string>;
}

function jobsFor(item: WardrobeItem): PlannedJob[] {
  const env = getServerEnv();
  const cutout = cutoutPathFor(item.imageSha256);
  return [
    {
      kind: "cutout",
      model: env.CUTOUT_MODEL,
      input: { image_path: item.originalImagePath, output_path: cutout },
    },
    {
      kind: "tag",
      model: env.OLLAMA_MODEL,
      input: {
        image_path: item.originalImagePath,
        prefer_image_path: cutout,
        category: item.category,
        prompt: tagPrompt(item.category, item.name),
        schema: tagJsonSchema(item.category),
      },
      memoKey: { category: item.category },
    },
  ];
}

/**
 * Queue cut-out + tagging for an item. Identical photos reuse earlier results
 * (SHA-256 memoization) unless `force` is set. Never queues duplicates.
 */
export async function enqueueItemJobs(item: WardrobeItem, { force = false } = {}): Promise<void> {
  const db = getDb();
  let queued = false;
  for (const job of jobsFor(item)) {
    const active = await db
      .select({ id: aiJobs.id })
      .from(aiJobs)
      .where(and(eq(aiJobs.itemId, item.id), eq(aiJobs.kind, job.kind), inArray(aiJobs.status, ACTIVE)))
      .limit(1);
    if (active.length) continue;

    if (!force) {
      const memo = await db
        .select({ result: aiJobs.result })
        .from(aiJobs)
        .where(
          and(
            eq(aiJobs.kind, job.kind),
            eq(aiJobs.imageSha256, item.imageSha256),
            // Only reuse closet-item results: a reference's cut-out is deleted with the reference.
            isNotNull(aiJobs.itemId),
            eq(aiJobs.model, job.model),
            eq(aiJobs.status, "succeeded"),
            ...Object.entries(job.memoKey ?? {}).map(([k, v]) => sql`${aiJobs.input} ->> ${k} = ${v}`),
          ),
        )
        .orderBy(desc(aiJobs.finishedAt))
        .limit(1);
      const cached = memo[0]?.result;
      const fileOk = job.kind !== "cutout" || (cached && (await fileExists(String(cached.cutout_path))));
      if (cached && fileOk) {
        await db.insert(aiJobs).values({
          kind: job.kind,
          model: job.model,
          itemId: item.id,
          imageSha256: item.imageSha256,
          input: { ...job.input, memoized: true },
          result: cached,
          status: "succeeded",
          finishedAt: new Date(),
        });
        continue;
      }
    }

    await db.insert(aiJobs).values({
      kind: job.kind,
      model: job.model,
      itemId: item.id,
      imageSha256: item.imageSha256,
      input: job.input,
    });
    queued = true;
  }
  if (queued) await wakeWorker();
}

async function fileExists(relative: string): Promise<boolean> {
  const file = resolveMediaPath(relative);
  if (!file) return false;
  try {
    await sharp(file).metadata();
    return true;
  } catch {
    return false;
  }
}

export async function paletteFromFile(relative: string): Promise<PaletteColor[]> {
  const file = resolveMediaPath(relative);
  if (!file) return [];
  const { data } = await sharp(file)
    .resize(200, 200, { fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return extractPalette(new Uint8Array(data.buffer, data.byteOffset, data.length));
}

/** Mark a job applied exactly once; returns false if someone else already did. */
async function claimApply(tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], jobId: string) {
  const rows = await tx
    .update(aiJobs)
    .set({ appliedAt: new Date() })
    .where(and(eq(aiJobs.id, jobId), isNull(aiJobs.appliedAt)))
    .returning({ id: aiJobs.id });
  return rows.length > 0;
}

async function applyJob(job: AiJob): Promise<boolean> {
  const db = getDb();
  if (!job.itemId || !job.result) return false;

  if (job.kind === "cutout") {
    const path = String(job.result.cutout_path ?? "");
    const palette = path ? await paletteFromFile(path).catch(() => [] as PaletteColor[]) : [];
    return db.transaction(async (tx) => {
      if (!(await claimApply(tx, job.id))) return false;
      const [item] = await tx.select().from(wardrobeItems).where(eq(wardrobeItems.id, job.itemId!)).for("update");
      if (!item) return true;
      const keepColors = item.userConfirmedFields.includes("colors_lab");
      await tx
        .update(wardrobeItems)
        .set({ cutoutImagePath: path || null, ...(keepColors ? {} : { colorsLab: palette }) })
        .where(eq(wardrobeItems.id, item.id));
      return true;
    });
  }

  if (job.kind === "tag") {
    const parsed = tagResultSchema.safeParse((job.result as { data?: unknown }).data);
    return db.transaction(async (tx) => {
      if (!(await claimApply(tx, job.id))) return false;
      if (!parsed.success) {
        await tx.update(aiJobs).set({ status: "failed", error: "the model's reply couldn't be used" }).where(eq(aiJobs.id, job.id));
        return true;
      }
      const [item] = await tx.select().from(wardrobeItems).where(eq(wardrobeItems.id, job.itemId!)).for("update");
      if (!item) return true;
      const { patch, suggestions } = planTagApplication(item, parsed.data, job.model);
      await tx
        .update(wardrobeItems)
        .set({
          ...patch,
          ...(patch.garmentSpecs ? { garmentSpecs: withFitConfidence(item.category, patch.garmentSpecs) } : {}),
          occasionBands: (patch.occasionBands ?? item.occasionBands) as WardrobeItem["occasionBands"],
          visualWeight: (patch.visualWeight ?? item.visualWeight) as WardrobeItem["visualWeight"],
          aiSuggestions: suggestions,
        })
        .where(eq(wardrobeItems.id, item.id));
      return true;
    });
  }
  return false;
}

/** Copy finished worker results onto live items. Idempotent; safe to call often. */
export async function applyFinishedJobs(itemIds?: string[]): Promise<number> {
  const pending = await getDb()
    .select({ job: aiJobs })
    .from(aiJobs)
    .innerJoin(wardrobeItems, eq(wardrobeItems.id, aiJobs.itemId))
    .where(
      and(
        eq(aiJobs.status, "succeeded"),
        isNull(aiJobs.appliedAt),
        isNotNull(aiJobs.itemId),
        isNull(wardrobeItems.deletedAt),
        inArray(aiJobs.kind, ["cutout", "tag"]),
        ...(itemIds?.length ? [inArray(aiJobs.itemId, itemIds)] : []),
      ),
    )
    .orderBy(aiJobs.finishedAt);
  let applied = 0;
  for (const { job } of pending) if (await applyJob(job)) applied++;
  return applied;
}

/** Latest cut-out / tag job state per item, in one query. */
export async function aiStatusForItems(itemIds: string[]): Promise<Record<string, ItemAiStatus>> {
  if (!itemIds.length) return {};
  const rows = await getDb()
    .selectDistinctOn([aiJobs.itemId, aiJobs.kind], {
      itemId: aiJobs.itemId,
      kind: aiJobs.kind,
      status: aiJobs.status,
      error: aiJobs.error,
    })
    .from(aiJobs)
    .where(and(inArray(aiJobs.itemId, itemIds), inArray(aiJobs.kind, ["cutout", "tag"])))
    .orderBy(aiJobs.itemId, aiJobs.kind, desc(aiJobs.createdAt));
  const out: Record<string, ItemAiStatus> = {};
  for (const r of rows) {
    if (!r.itemId) continue;
    (out[r.itemId] ??= {})[r.kind as "cutout" | "tag"] = { status: r.status, error: r.error };
  }
  return out;
}

export const isBusy = (s: ItemAiStatus | undefined) =>
  Boolean(s && Object.values(s).some((j) => j && ACTIVE.includes(j.status)));
