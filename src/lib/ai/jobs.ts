import { cutoutInput } from "@/lib/ai/garment";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import sharp from "sharp";
import { getDb } from "@/lib/db/client";
import { aiJobs, wardrobeItems, type AiJob, type AiJobKind, type AiJobStatus, type WardrobeItem } from "@/lib/db/schema";
import type { PhotoMode } from "@/lib/wardrobe/taxonomy";
import { getServerEnv } from "@/lib/env";
import { resolveMediaPath } from "@/lib/media/paths";
import { writeTrimmedCopy } from "@/lib/media/thumbs";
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

/** "Keep photo as is": the uploaded photo cropped to the garment (kept apart from AI cut-outs). */
export function trimmedPathFor(sha: string): string {
  return `cutouts/trim-${sha}.png`;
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

export function jobsFor(item: Pick<WardrobeItem, "category" | "name" | "imageSha256" | "originalImagePath" | "photoMode">, env = getServerEnv()): PlannedJob[] {
  // "Keep photo as is": the photo is already cropped, so there is no cut-out to make or prefer.
  const keepOriginal = item.photoMode === "original";
  const cutout = cutoutPathFor(item.imageSha256);
  const cutoutJob: PlannedJob = {
    kind: "cutout",
    model: env.CUTOUT_MODEL,
    // Worn photos: keep only this garment, not the wearer (see ai/garment.ts).
    ...cutoutInput(item.category, item.originalImagePath, cutout),
  };
  return [
    ...(keepOriginal ? [] : [cutoutJob]),
    {
      kind: "tag",
      model: env.OLLAMA_MODEL,
      input: {
        image_path: item.originalImagePath,
        prefer_image_path: keepOriginal ? item.originalImagePath : cutout,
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
export async function enqueueItemJobs(item: WardrobeItem, { force = false, only }: { force?: boolean; only?: AiJobKind[] } = {}): Promise<void> {
  const db = getDb();
  if (item.photoMode === "original") await colorsFromOriginal(item);
  let queued = false;
  for (const job of jobsFor(item).filter((j) => !only || only.includes(j.kind))) {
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

/**
 * "Keep photo as is": read the colours from the uploaded photo itself (a transparent PNG's
 * clear pixels are skipped) and show it cropped to the garment. The crop is a separate copy
 * (no AI, nothing removed but the empty transparent border); the upload itself is never changed.
 * Colours the user set stay.
 */
export async function colorsFromOriginal(item: Pick<WardrobeItem, "id" | "originalImagePath" | "imageSha256">): Promise<void> {
  const palette = await paletteFromFile(item.originalImagePath).catch(() => [] as PaletteColor[]);
  const trimmed = await trimmedCopy(item).catch(() => null);
  await getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(wardrobeItems).where(eq(wardrobeItems.id, item.id)).for("update");
    if (!current || current.photoMode !== "original") return;
    const keepColors = current.userConfirmedFields.includes("colors_lab");
    await tx
      .update(wardrobeItems)
      .set({ cutoutImagePath: trimmed, ...(keepColors ? {} : { colorsLab: palette }) })
      .where(eq(wardrobeItems.id, item.id));
  });
}

/** The cropped copy of a kept-as-is photo, or null when it has no transparent border. */
async function trimmedCopy(item: Pick<WardrobeItem, "originalImagePath" | "imageSha256">): Promise<string | null> {
  const source = resolveMediaPath(item.originalImagePath);
  const relative = trimmedPathFor(item.imageSha256);
  const target = resolveMediaPath(relative);
  if (!source || !target) return null;
  return (await writeTrimmedCopy(source, target)) ? relative : null;
}

/**
 * Switch a garment between a cut-out and its photo as uploaded. Back to "cutout" reuses an
 * earlier cut-out of the same photo when there is one, so switching back and forth is instant.
 */
export async function setPhotoMode(id: string, mode: PhotoMode): Promise<WardrobeItem | null> {
  const [item] = await getDb()
    .update(wardrobeItems)
    .set({ photoMode: mode, updatedAt: new Date() })
    .where(and(eq(wardrobeItems.id, id), isNull(wardrobeItems.deletedAt)))
    .returning();
  if (!item) return null;
  if (mode === "original") await colorsFromOriginal(item);
  else {
    await enqueueItemJobs(item, { only: ["cutout"] });
    await applyFinishedJobs([id]);
  }
  return item;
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
      // Switched to "keep photo as is" while the cut-out was running: the result isn't wanted.
      if (!item || item.photoMode === "original") return true;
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
