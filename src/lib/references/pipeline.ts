// Reference photos through the shared single-worker AI queue: cut-out (palette), then signature.
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { paletteFromFile, wakeWorker } from "@/lib/ai/jobs";
import type { PaletteColor } from "@/lib/ai/colors";
import { getDb } from "@/lib/db/client";
import { aiJobs, styleReferences, type AiJob, type AiJobStatus, type StyleReference } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";
import { referenceCutoutPath } from "./store";
import { buildSignature, referenceJsonSchema, referencePrompt, referenceResultSchema } from "./tag-schema";

const ACTIVE: AiJobStatus[] = ["queued", "running"];
const KINDS = ["cutout", "reference_tag"] as const;

export interface ReferenceAiState {
  status: AiJobStatus;
  error: string | null;
}

export async function enqueueReferenceJobs(ref: StyleReference): Promise<void> {
  const env = getServerEnv();
  const db = getDb();
  const cutout = referenceCutoutPath(ref.sha256);
  const planned = [
    { kind: "cutout" as const, model: env.CUTOUT_MODEL, input: { image_path: ref.imagePath, output_path: cutout } },
    {
      kind: "reference_tag" as const,
      model: env.OLLAMA_MODEL,
      input: { image_path: ref.imagePath, prefer_image_path: cutout, prompt: referencePrompt(), schema: referenceJsonSchema() },
    },
  ];
  let queued = false;
  for (const job of planned) {
    const active = await db
      .select({ id: aiJobs.id })
      .from(aiJobs)
      .where(and(eq(aiJobs.referenceId, ref.id), eq(aiJobs.kind, job.kind), inArray(aiJobs.status, ACTIVE)))
      .limit(1);
    if (active.length) continue;
    await db.insert(aiJobs).values({ ...job, referenceId: ref.id, imageSha256: ref.sha256 });
    queued = true;
  }
  if (queued) await wakeWorker();
}

async function applyJob(job: AiJob): Promise<boolean> {
  const db = getDb();
  if (!job.referenceId || !job.result) return false;
  let palette: PaletteColor[] | null = null;
  if (job.kind === "cutout") {
    const p = String(job.result.cutout_path ?? "");
    palette = p ? await paletteFromFile(p).catch(() => []) : [];
  }
  return db.transaction(async (tx) => {
    const claimed = await tx
      .update(aiJobs)
      .set({ appliedAt: new Date() })
      .where(and(eq(aiJobs.id, job.id), isNull(aiJobs.appliedAt)))
      .returning({ id: aiJobs.id });
    if (!claimed.length) return false;
    const [ref] = await tx.select().from(styleReferences).where(eq(styleReferences.id, job.referenceId!)).for("update");
    if (!ref) return true;

    if (job.kind === "cutout") {
      const cutoutPath = String(job.result!.cutout_path ?? "") || null;
      const set: Partial<StyleReference> = { cutoutPath, palette: palette ?? [], updatedAt: new Date() };
      // Re-snap an AI signature to the real palette; a confirmed (user) signature keeps its colours.
      if (ref.signature && !ref.signatureConfirmed && palette?.length) {
        set.signature = resnap(ref, palette);
      }
      await tx.update(styleReferences).set(set).where(eq(styleReferences.id, ref.id));
      return true;
    }

    const parsed = referenceResultSchema.safeParse((job.result as { data?: unknown }).data);
    if (!parsed.success) {
      await tx.update(aiJobs).set({ status: "failed", error: "the model's reply couldn't be used" }).where(eq(aiJobs.id, job.id));
      return true;
    }
    if (ref.signatureConfirmed) return true; // user edits are sacred
    await tx
      .update(styleReferences)
      .set({
        signature: buildSignature(parsed.data, ref.palette),
        occasionTag: ref.occasionTag ?? parsed.data.occasion,
        updatedAt: new Date(),
      })
      .where(eq(styleReferences.id, ref.id));
    return true;
  });
}

function resnap(ref: StyleReference, palette: PaletteColor[]) {
  const sig = ref.signature!;
  return buildSignature(
    {
      garments: sig.pieces.map((p) => ({ category: p.category, sub_category: p.subCategory, color: p.colorName, visual_weight: p.visualWeight })),
      vibes: sig.vibes,
      occasion: sig.occasion,
    },
    palette,
  );
}

/** Copy finished worker results onto references. Idempotent. */
export async function applyFinishedReferenceJobs(): Promise<number> {
  const pending = await getDb()
    .select()
    .from(aiJobs)
    .where(and(eq(aiJobs.status, "succeeded"), isNull(aiJobs.appliedAt), isNotNull(aiJobs.referenceId), inArray(aiJobs.kind, [...KINDS])))
    .orderBy(aiJobs.finishedAt);
  let n = 0;
  for (const job of pending) if (await applyJob(job)) n++;
  return n;
}

/** Latest job state per reference and kind, in one query. */
export async function referenceAiStatus(ids: string[]): Promise<Record<string, Partial<Record<(typeof KINDS)[number], ReferenceAiState>>>> {
  if (!ids.length) return {};
  const rows = await getDb()
    .selectDistinctOn([aiJobs.referenceId, aiJobs.kind], { referenceId: aiJobs.referenceId, kind: aiJobs.kind, status: aiJobs.status, error: aiJobs.error })
    .from(aiJobs)
    .where(and(inArray(aiJobs.referenceId, ids), inArray(aiJobs.kind, [...KINDS])))
    .orderBy(aiJobs.referenceId, aiJobs.kind, desc(aiJobs.createdAt));
  const out: Record<string, Partial<Record<(typeof KINDS)[number], ReferenceAiState>>> = {};
  for (const r of rows) {
    if (!r.referenceId) continue;
    (out[r.referenceId] ??= {})[r.kind as (typeof KINDS)[number]] = { status: r.status, error: r.error };
  }
  return out;
}
