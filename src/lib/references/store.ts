import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { desc, eq } from "drizzle-orm";
import sharp from "sharp";
import { getDb } from "@/lib/db/client";
import { styleReferences, type StyleReference } from "@/lib/db/schema";
import type { StyleSignature } from "@/lib/engine/signature";
import { resolveMediaPath } from "@/lib/media/paths";
import { checkUpload, sha256Hex } from "@/lib/media/upload";
import { buildSignature } from "./tag-schema";
import type { ReferenceMeta, ReferencePatch } from "./validation";

/** Inspiration photos are kept large enough to study, capped to keep the disk lean. */
const MAX_SIDE = 3000;

export const referenceImagePath = (sha: string) => `references/${sha}.jpg`;
/** The worker only writes cut-outs into cutouts/ (a deliberate limit); the prefix keeps them apart from closet items. */
export const referenceCutoutPath = (sha: string) => `cutouts/ref-${sha}.png`;

export type CreateResult =
  | { ok: true; reference: StyleReference; duplicate: boolean }
  | { ok: false; status: number; message: string };

/**
 * Store an inspiration photo: upright, re-encoded as JPEG, so EXIF/GPS never survive.
 * Identical photos (same bytes) return the existing reference.
 */
export async function createReference(bytes: Uint8Array, meta: ReferenceMeta): Promise<CreateResult> {
  const check = checkUpload(bytes);
  if (!check.ok) return { ok: false, status: check.code === "too_large" ? 413 : check.code === "empty" ? 422 : 415, message: check.message };
  const sha = sha256Hex(bytes);
  const db = getDb();
  const [existing] = await db.select().from(styleReferences).where(eq(styleReferences.sha256, sha)).limit(1);
  if (existing) return { ok: true, reference: existing, duplicate: true };

  let clean: Buffer;
  try {
    clean = await sharp(bytes).rotate().resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  } catch {
    return { ok: false, status: 422, message: "That image couldn’t be read." };
  }
  const relative = referenceImagePath(sha);
  const file = resolveMediaPath(relative);
  if (!file) return { ok: false, status: 500, message: "Couldn’t store the photo." };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, clean);
  try {
    const [reference] = await db
      .insert(styleReferences)
      .values({ imagePath: relative, sha256: sha, label: meta.label, occasionTag: meta.occasion_tag, weight: meta.weight })
      .returning();
    return { ok: true, reference: reference!, duplicate: false };
  } catch (err) {
    // A concurrent upload of the same photo won the race: use it.
    const [race] = await db.select().from(styleReferences).where(eq(styleReferences.sha256, sha)).limit(1);
    if (race) return { ok: true, reference: race, duplicate: true };
    await rm(file, { force: true });
    throw err;
  }
}

export async function listReferences(): Promise<StyleReference[]> {
  return getDb().select().from(styleReferences).orderBy(desc(styleReferences.weight), desc(styleReferences.createdAt));
}

export async function getReference(id: string): Promise<StyleReference | null> {
  const [r] = await getDb().select().from(styleReferences).where(eq(styleReferences.id, id)).limit(1);
  return r ?? null;
}

export async function updateReference(id: string, patch: ReferencePatch): Promise<StyleReference | null> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(styleReferences).where(eq(styleReferences.id, id)).for("update");
    if (!row) return null;
    const set: Partial<typeof styleReferences.$inferInsert> = { updatedAt: new Date() };
    if (patch.label !== undefined) set.label = patch.label;
    if (patch.occasion_tag !== undefined) set.occasionTag = patch.occasion_tag;
    if (patch.weight !== undefined) set.weight = patch.weight;
    if (patch.signature) {
      // The user's version is final: re-running the AI will no longer replace it.
      const sig = buildSignature({ ...patch.signature, occasion: null }, row.palette);
      set.signature = sig;
      set.signatureConfirmed = true;
    }
    const [updated] = await tx.update(styleReferences).set(set).where(eq(styleReferences.id, id)).returning();
    return updated ?? null;
  });
}

export async function deleteReference(id: string): Promise<boolean> {
  const [row] = await getDb().delete(styleReferences).where(eq(styleReferences.id, id)).returning();
  if (!row) return false;
  for (const rel of [row.imagePath, row.cutoutPath]) {
    const file = rel ? resolveMediaPath(rel) : null;
    if (file) await rm(file, { force: true });
  }
  return true;
}

/** The signature as used for matching: the reference's own occasion tag wins. */
export function effectiveSignature(row: StyleReference): StyleSignature | null {
  if (!row.signature?.pieces.length) return null;
  return { ...row.signature, occasion: row.occasionTag ?? row.signature.occasion };
}
