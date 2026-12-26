import { constants } from "node:fs";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, isNull } from "drizzle-orm";
import sharp from "sharp";
import { cutoutPathFor, enqueueItemJobs, paletteFromFile } from "@/lib/ai/jobs";
import { untouchedAiPaths } from "@/lib/ai/suggestions";
import { getDb } from "@/lib/db/client";
import { candidateChecks, wardrobeItems, type CandidateCheck, type WardrobeItem } from "@/lib/db/schema";
import type { CandidateEvaluation } from "@/lib/engine/candidate";
import { toEngineItem, type EngineItem } from "@/lib/engine/types";
import { resolveMediaPath } from "@/lib/media/paths";
import { checkUpload, originalPathFor, sha256Hex } from "@/lib/media/upload";
import { confirmedFieldPaths, mergeConfirmed, withFitConfidence, type ItemFields } from "@/lib/wardrobe/validation";
import type { CandidateFields } from "./validation";

const MAX_SIDE = 2400;
export const candidateImagePath = (sha: string, ext: "jpg" | "png" = "jpg") => `candidates/${sha}.${ext}`;
/** The worker only writes into cutouts/; the prefix keeps checks apart from closet items. */
export const candidateCutoutPath = (sha: string) => `cutouts/cand-${sha}.png`;

function columns(f: ItemFields) {
  return {
    name: f.name,
    category: f.category,
    subCategory: f.sub_category,
    occasionBands: f.occasion_bands,
    visualWeight: f.visual_weight,
    craftOrigin: f.craft_origin,
    garmentSpecs: withFitConfidence(f.category, f.garment_specs),
  };
}

export type CreateResult =
  | { ok: true; candidate: CandidateCheck; duplicate: boolean }
  | { ok: false; status: number; errors: Record<string, string>; ownedItemId?: string };

export async function createCandidate(bytes: Uint8Array, input: CandidateFields): Promise<CreateResult> {
  const check = checkUpload(bytes);
  if (!check.ok) return { ok: false, status: check.code === "too_large" ? 413 : check.code === "empty" ? 422 : 415, errors: { photo: check.message } };
  const sha = sha256Hex(bytes);
  const db = getDb();
  const [owned] = await db
    .select({ id: wardrobeItems.id })
    .from(wardrobeItems)
    .where(and(eq(wardrobeItems.imageSha256, sha), isNull(wardrobeItems.deletedAt)))
    .limit(1);
  if (owned) return { ok: false, status: 409, errors: { photo: "This photo is already a garment in your closet." }, ownedItemId: owned.id };
  const [open] = await db
    .select()
    .from(candidateChecks)
    .where(and(eq(candidateChecks.imageSha256, sha), eq(candidateChecks.status, "evaluating")))
    .limit(1);
  if (open) return { ok: true, candidate: open, duplicate: true };

  let clean: Buffer;
  let ext: "jpg" | "png";
  try {
    // Upright and re-encoded: EXIF/GPS never survive, so nothing private reaches a council packet.
    // A transparent photo stays transparent (JPEG would turn its clear background black).
    ext = (await sharp(bytes).stats()).isOpaque ? "jpg" : "png";
    const upright = sharp(bytes).rotate().resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true });
    clean = await (ext === "png" ? upright.png() : upright.jpeg({ quality: 90 })).toBuffer();
  } catch {
    return { ok: false, status: 422, errors: { photo: "That image couldn’t be read." } };
  }
  const relative = candidateImagePath(sha, ext);
  const file = resolveMediaPath(relative);
  if (!file) return { ok: false, status: 500, errors: { _form: "Couldn’t store the photo." } };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, clean);
  try {
    const [row] = await db
      .insert(candidateChecks)
      .values({
        ...columns(input.fields),
        imagePath: relative,
        imageSha256: sha,
        priceInr: input.priceInr,
        productUrl: input.productUrl ?? null,
        userConfirmedFields: confirmedFieldPaths(input.fields),
      })
      .returning();
    return { ok: true, candidate: row!, duplicate: false };
  } catch (err) {
    const [race] = await db
      .select()
      .from(candidateChecks)
      .where(and(eq(candidateChecks.imageSha256, sha), eq(candidateChecks.status, "evaluating")))
      .limit(1);
    if (race) return { ok: true, candidate: race, duplicate: true };
    throw err;
  }
}

export async function listCandidates(): Promise<CandidateCheck[]> {
  return getDb().select().from(candidateChecks).orderBy(desc(candidateChecks.createdAt)).limit(200);
}

export async function getCandidate(id: string): Promise<CandidateCheck | null> {
  const [row] = await getDb().select().from(candidateChecks).where(eq(candidateChecks.id, id)).limit(1);
  return row ?? null;
}

/** Edit while evaluating. Fields the user saves become confirmed, exactly as for closet items. */
export async function updateCandidate(id: string, input: CandidateFields): Promise<CandidateCheck | null | "decided"> {
  // "Keep photo as is": colours come from the photo itself, unless the user set them.
  const before = input.photoMode === "original" ? await getCandidate(id) : null;
  const palette = before && before.photoMode !== "original" ? await paletteFromFile(before.imagePath).catch(() => null) : null;
  return getDb().transaction(async (tx) => {
    const [cur] = await tx.select().from(candidateChecks).where(eq(candidateChecks.id, id)).for("update");
    if (!cur) return null;
    if (cur.status !== "evaluating") return "decided";
    const cols = columns(input.fields);
    const untouched = new Set(untouchedAiPaths(cur, cols));
    const confirmed = confirmedFieldPaths(input.fields).filter((p) => !untouched.has(p));
    const s = cur.aiSuggestions;
    const keepColors = cur.userConfirmedFields.includes("colors_lab");
    const [row] = await tx
      .update(candidateChecks)
      .set({
        ...cols,
        priceInr: input.priceInr,
        ...(input.productUrl !== undefined ? { productUrl: input.productUrl } : {}),
        ...(input.photoMode ? { photoMode: input.photoMode } : {}),
        ...(input.photoMode === "original" ? { cutoutPath: null, ...(palette && !keepColors ? { colorsLab: palette } : {}) } : {}),
        userConfirmedFields: mergeConfirmed(cur.userConfirmedFields, confirmed),
        aiSuggestions: s ? { ...s, filled: Object.fromEntries(Object.entries(s.filled).filter(([p]) => untouched.has(p))) } : null,
        updatedAt: new Date(),
      })
      .where(eq(candidateChecks.id, id))
      .returning();
    return row ?? null;
  });
}

async function removeFiles(...relatives: (string | null)[]) {
  for (const rel of relatives) {
    const file = rel ? resolveMediaPath(rel) : null;
    if (file) await rm(file, { force: true });
  }
}

/** Delete a check. A promoted check's photo now belongs to the closet item, so it stays. */
export async function deleteCandidate(id: string): Promise<boolean> {
  const [row] = await getDb().delete(candidateChecks).where(eq(candidateChecks.id, id)).returning();
  if (!row) return false;
  if (row.status !== "promoted") await removeFiles(row.imagePath, candidateCutoutPath(row.imageSha256));
  return true;
}

export async function passCandidate(id: string, snapshot: CandidateEvaluation | null): Promise<CandidateCheck | null | "decided"> {
  return getDb().transaction(async (tx) => {
    const [cur] = await tx.select().from(candidateChecks).where(eq(candidateChecks.id, id)).for("update");
    if (!cur) return null;
    if (cur.status !== "evaluating") return "decided";
    const [row] = await tx
      .update(candidateChecks)
      .set({ status: "passed", result: snapshot, decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(candidateChecks.id, id))
      .returning();
    return row ?? null;
  });
}

export type PromoteResult = { ok: true; item: WardrobeItem } | { ok: false; status: number; error: string; ownedItemId?: string };

/**
 * "Move to closet": the check becomes a real garment on a 30-day wear test. The photo and
 * cut-out move into the closet's folders; every field (and which ones you confirmed) carries over.
 */
export async function promoteCandidate(id: string, snapshot: CandidateEvaluation | null): Promise<PromoteResult> {
  const db = getDb();
  const cur = await getCandidate(id);
  if (!cur) return { ok: false, status: 404, error: "Check not found" };
  if (cur.status !== "evaluating") return { ok: false, status: 409, error: "This check has already been decided." };

  const original = originalPathFor(cur.imageSha256, cur.imagePath.endsWith(".png") ? { mime: "image/png", ext: "png" } : { mime: "image/jpeg", ext: "jpg" });
  const cutout = cur.cutoutPath ? cutoutPathFor(cur.imageSha256) : null;
  const copies: [string, string][] = [[cur.imagePath, original], ...(cur.cutoutPath && cutout ? [[cur.cutoutPath, cutout] as [string, string]] : [])];
  // Never overwrite: a deleted (restorable) item may already own these files.
  const created: string[] = [];
  for (const [from, to] of copies) {
    const src = resolveMediaPath(from);
    const dst = resolveMediaPath(to);
    if (!src || !dst) return { ok: false, status: 500, error: "Couldn’t move the photo." };
    await mkdir(path.dirname(dst), { recursive: true });
    try {
      await copyFile(src, dst, constants.COPYFILE_EXCL);
      created.push(to);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }

  const outcome = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(candidateChecks).where(eq(candidateChecks.id, id)).for("update");
    if (!row || row.status !== "evaluating") return { ok: false as const, status: 409, error: "This check has already been decided." };
    const [owned] = await tx
      .select({ id: wardrobeItems.id })
      .from(wardrobeItems)
      .where(and(eq(wardrobeItems.imageSha256, row.imageSha256), isNull(wardrobeItems.deletedAt)))
      .limit(1);
    if (owned) return { ok: false as const, status: 409, error: "This photo is already a garment in your closet.", ownedItemId: owned.id };
    const [item] = await tx
      .insert(wardrobeItems)
      .values({
        name: row.name,
        category: row.category,
        subCategory: row.subCategory,
        occasionBands: row.occasionBands,
        visualWeight: row.visualWeight,
        craftOrigin: row.craftOrigin,
        colorsLab: row.colorsLab,
        originalImagePath: original,
        cutoutImagePath: cutout,
        photoMode: cur.photoMode,
        imageSha256: row.imageSha256,
        garmentSpecs: row.garmentSpecs,
        userConfirmedFields: row.userConfirmedFields,
        userConfirmedTags: true,
        aiSuggestions: row.aiSuggestions,
        wearTestStatus: "trial_30d",
      })
      .returning();
    await tx
      .update(candidateChecks)
      .set({
        status: "promoted",
        result: snapshot,
        promotedItemId: item!.id,
        imagePath: original,
        cutoutPath: cutout,
        decidedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(candidateChecks.id, id));
    return { ok: true as const, item: item! };
  });

  if (!outcome.ok) {
    await removeFiles(...created);
    return outcome;
  }
  await removeFiles(...copies.map(([from]) => from), candidateCutoutPath(cur.imageSha256));
  // No cut-out yet (still reading, or failed): let the closet pipeline finish the job.
  // A photo kept as is only needs its cropped copy, unless the AI hasn't tagged it yet.
  const tagged = cur.photoMode === "original" && cur.aiSuggestions !== null;
  if (!cutout) await enqueueItemJobs(outcome.item, tagged ? { only: ["cutout"] } : {}).catch(() => undefined);
  return outcome;
}

/** The check as an engine item, so the closet engines can score it without it being owned. */
export function candidateEngineItem(c: CandidateCheck): EngineItem {
  return toEngineItem({
    id: c.id,
    name: c.name,
    category: c.category,
    subCategory: c.subCategory,
    occasionBands: c.occasionBands,
    visualWeight: c.visualWeight,
    craftOrigin: c.craftOrigin,
    colorsLab: c.colorsLab,
    garmentSpecs: c.garmentSpecs,
    wearCount: 0,
    lastWornAt: null,
    wearTestStatus: "trial_30d",
    tailoringNote: null,
    cutoutImagePath: c.cutoutPath,
    originalImagePath: c.imagePath,
  });
}
