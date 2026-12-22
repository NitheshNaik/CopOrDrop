import { access } from "node:fs/promises";
import { NextResponse } from "next/server";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { resolveMediaPath } from "@/lib/media/paths";
import { exportFileSchema, planImport } from "@/lib/wardrobe/export";
import { existingIdsAndLiveShas, insertImported, isUniqueViolation } from "@/lib/wardrobe/mutations";

export const dynamic = "force-dynamic";

const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

async function photoExists(relative: string): Promise<boolean> {
  const file = resolveMediaPath(relative);
  if (!file) return false;
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, MAX_IMPORT_BYTES, "Import files must be 20 MB or smaller.");
  if (blocked) return blocked;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "That isn’t a valid JSON file." }, { status: 400, headers: noStore });
  }
  const parsed = exportFileSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "This file isn’t a CopOrDrop wardrobe export (version 1)." },
      { status: 422, headers: noStore },
    );
  }

  const file = parsed.data;
  const existing = await existingIdsAndLiveShas(
    file.items.map((i) => i.id),
    file.items.map((i) => i.image_sha256),
  );
  const plan = planImport(file, existing.ids, existing.shas);

  let imported: number;
  try {
    imported = await insertImported(plan.toInsert);
  } catch (e) {
    if (isUniqueViolation(e)) {
      return NextResponse.json(
        { error: "The closet changed during the import. Nothing was imported; try again." },
        { status: 409, headers: noStore },
      );
    }
    throw e;
  }

  const missing = await Promise.all(plan.toInsert.map((i) => photoExists(i.original_image_path)));
  return NextResponse.json(
    {
      imported,
      skippedExisting: plan.skippedExisting.length,
      skippedDuplicatePhoto: plan.skippedDuplicatePhoto.length,
      invalid: plan.invalid.length,
      missingPhotos: missing.filter((ok) => !ok).length,
    },
    { headers: noStore },
  );
}
