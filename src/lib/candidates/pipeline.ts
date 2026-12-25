// Pre-purchase checks through the shared single-worker AI queue: cut-out (colours) and tags.
// Same "user edits are sacred" rules as closet items (planTagApplication).
import { cutoutInput } from "@/lib/ai/garment";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { paletteFromFile, wakeWorker, type ItemAiStatus } from "@/lib/ai/jobs";
import type { PaletteColor } from "@/lib/ai/colors";
import { planTagApplication } from "@/lib/ai/suggestions";
import { tagJsonSchema, tagPrompt, tagResultSchema } from "@/lib/ai/tag-schema";
import { getDb } from "@/lib/db/client";
import { aiJobs, candidateChecks, type AiJob, type AiJobStatus, type CandidateCheck } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";
import { withFitConfidence } from "@/lib/wardrobe/validation";
import { candidateCutoutPath } from "./store";

const ACTIVE: AiJobStatus[] = ["queued", "running"];
const KINDS = ["cutout", "tag"] as const;

export async function enqueueCandidateJobs(c: CandidateCheck): Promise<void> {
  const env = getServerEnv();
  const db = getDb();
  const cutout = candidateCutoutPath(c.imageSha256);
  const planned = [
    // Shop photos are often on a model: keep only the garment (see ai/garment.ts).
    { kind: "cutout" as const, model: env.CUTOUT_MODEL, input: cutoutInput(c.category, c.imagePath, cutout).input },
    {
      kind: "tag" as const,
      model: env.OLLAMA_MODEL,
      input: {
        image_path: c.imagePath,
        prefer_image_path: cutout,
        category: c.category,
        prompt: tagPrompt(c.category, c.name),
        schema: tagJsonSchema(c.category),
      },
    },
  ];
  let queued = false;
  for (const job of planned) {
    const active = await db
      .select({ id: aiJobs.id })
      .from(aiJobs)
      .where(and(eq(aiJobs.candidateId, c.id), eq(aiJobs.kind, job.kind), inArray(aiJobs.status, ACTIVE)))
      .limit(1);
    if (active.length) continue;
    await db.insert(aiJobs).values({ ...job, candidateId: c.id, imageSha256: c.imageSha256 });
    queued = true;
  }
  if (queued) await wakeWorker();
}

async function applyJob(job: AiJob): Promise<boolean> {
  const db = getDb();
  if (!job.candidateId || !job.result) return false;
  let palette: PaletteColor[] = [];
  const cutoutPath = job.kind === "cutout" ? String(job.result.cutout_path ?? "") : "";
  if (cutoutPath) palette = await paletteFromFile(cutoutPath).catch(() => []);
  const parsed = job.kind === "tag" ? tagResultSchema.safeParse((job.result as { data?: unknown }).data) : null;

  return db.transaction(async (tx) => {
    const claimed = await tx
      .update(aiJobs)
      .set({ appliedAt: new Date() })
      .where(and(eq(aiJobs.id, job.id), isNull(aiJobs.appliedAt)))
      .returning({ id: aiJobs.id });
    if (!claimed.length) return false;
    const [c] = await tx.select().from(candidateChecks).where(eq(candidateChecks.id, job.candidateId!)).for("update");
    // Decided checks are frozen: the photo may already belong to a closet item.
    if (!c || c.status !== "evaluating") return true;

    if (job.kind === "cutout") {
      const keepColors = c.userConfirmedFields.includes("colors_lab");
      await tx
        .update(candidateChecks)
        .set({ cutoutPath: cutoutPath || null, ...(keepColors ? {} : { colorsLab: palette }), updatedAt: new Date() })
        .where(eq(candidateChecks.id, c.id));
      return true;
    }
    if (!parsed?.success) {
      await tx.update(aiJobs).set({ status: "failed", error: "the model's reply couldn't be used" }).where(eq(aiJobs.id, job.id));
      return true;
    }
    const { patch, suggestions } = planTagApplication(c, parsed.data, job.model);
    await tx
      .update(candidateChecks)
      .set({
        ...patch,
        ...(patch.garmentSpecs ? { garmentSpecs: withFitConfidence(c.category, patch.garmentSpecs) } : {}),
        occasionBands: (patch.occasionBands ?? c.occasionBands) as CandidateCheck["occasionBands"],
        visualWeight: (patch.visualWeight ?? c.visualWeight) as CandidateCheck["visualWeight"],
        aiSuggestions: suggestions,
        updatedAt: new Date(),
      })
      .where(eq(candidateChecks.id, c.id));
    return true;
  });
}

export async function applyFinishedCandidateJobs(ids?: string[]): Promise<number> {
  const pending = await getDb()
    .select()
    .from(aiJobs)
    .where(
      and(
        eq(aiJobs.status, "succeeded"),
        isNull(aiJobs.appliedAt),
        isNotNull(aiJobs.candidateId),
        inArray(aiJobs.kind, [...KINDS]),
        ...(ids?.length ? [inArray(aiJobs.candidateId, ids)] : []),
      ),
    )
    .orderBy(aiJobs.finishedAt);
  let n = 0;
  for (const job of pending) if (await applyJob(job)) n++;
  return n;
}

export async function candidateAiStatus(ids: string[]): Promise<Record<string, ItemAiStatus>> {
  if (!ids.length) return {};
  const rows = await getDb()
    .selectDistinctOn([aiJobs.candidateId, aiJobs.kind], { id: aiJobs.candidateId, kind: aiJobs.kind, status: aiJobs.status, error: aiJobs.error })
    .from(aiJobs)
    .where(and(inArray(aiJobs.candidateId, ids), inArray(aiJobs.kind, [...KINDS])))
    .orderBy(aiJobs.candidateId, aiJobs.kind, desc(aiJobs.createdAt));
  const out: Record<string, ItemAiStatus> = {};
  for (const r of rows) if (r.id) (out[r.id] ??= {})[r.kind as "cutout" | "tag"] = { status: r.status, error: r.error };
  return out;
}
