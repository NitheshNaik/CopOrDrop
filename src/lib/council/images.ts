// Council images: rendered fresh as PNG (sharp drops all metadata on output), so no EXIF/GPS
// or file names ever leave the app. 1 = the garment, 2–4 = the best outfits it would join.
import sharp from "sharp";
import type { CandidateEvaluation } from "@/lib/engine/candidate";
import type { EngineItem } from "@/lib/engine/types";
import { resolveMediaPath } from "@/lib/media/paths";

export const MAX_COUNCIL_IMAGES = 4;
const BEIGE = { r: 240, g: 236, b: 230, alpha: 1 };

export interface CouncilImagePlan {
  caption: string;
  /** Media-relative images to place, in order. */
  sources: string[];
}

export function planImages(
  candidate: { name: string; imagePath: string; cutoutPath: string | null },
  evaluation: CandidateEvaluation,
  items: Map<string, EngineItem>,
): CouncilImagePlan[] {
  const plans: CouncilImagePlan[] = [{ caption: `The garment: ${candidate.name}`, sources: [candidate.cutoutPath ?? candidate.imagePath] }];
  for (const look of evaluation.looks) {
    if (plans.length >= MAX_COUNCIL_IMAGES) break;
    const sources = look.itemIds
      .map((id) => (id === "candidate" ? (candidate.cutoutPath ?? candidate.imagePath) : items.get(id)?.imagePath ?? null))
      .filter((p): p is string => Boolean(p));
    if (sources.length < 2) continue;
    const names = look.itemIds.map((id) => (id === "candidate" ? "this garment" : (items.get(id)?.name ?? "a piece")));
    plans.push({ caption: `Outfit ${plans.length}: ${names.join(" + ")}`, sources });
  }
  return plans;
}

/** Render one plan to PNG: a single garment, or up to 4 pieces on a 2×2 board. */
export async function renderImage(plan: CouncilImagePlan): Promise<Buffer> {
  const files = plan.sources.map((s) => resolveMediaPath(s)).filter((f): f is string => Boolean(f));
  if (files.length === 0) throw new Error("no usable images");
  if (files.length === 1) {
    return sharp(files[0]!).rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).flatten({ background: BEIGE }).png().toBuffer();
  }
  const W = 900;
  const H = 1100;
  const cell = { w: W / 2, h: H / 2 };
  const pad = 24;
  const tiles = await Promise.all(
    files.slice(0, 4).map((f) =>
      sharp(f)
        .rotate()
        .resize(Math.round(cell.w - pad * 2), Math.round(cell.h - pad * 2), { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer(),
    ),
  );
  return sharp({ create: { width: W, height: H, channels: 4, background: BEIGE } })
    .composite(tiles.map((input, i) => ({ input, left: Math.round((i % 2) * cell.w + pad), top: Math.round(Math.floor(i / 2) * cell.h + pad) })))
    .flatten({ background: BEIGE })
    .png()
    .toBuffer();
}
