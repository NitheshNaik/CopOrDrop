// Which worn clothing the cut-out keeps when a photo shows someone wearing the garment.
// The worker intersects the general cut-out with this clothing mask, so the wearer (skin,
// hair, the rest of the outfit) drops out and only the item is left. Must match
// GARMENT_PARTS in worker/app/jobs/cutout.py.
import type { Category } from "@/lib/wardrobe/taxonomy";

export type GarmentPart = "upper" | "lower" | "long_top" | "any";

const PART: Record<Category, GarmentPart | null> = {
  shirt: "upper",
  tshirt: "upper",
  outerwear: "upper",
  kurta: "long_top",
  pants: "lower",
  shorts: "lower",
  ethnic_bottom: "lower",
  dupatta: "any",
  // The clothing model doesn't know these: keep the plain cut-out.
  shoes: null,
  socks: null,
  hat: null,
  accessory: null,
};

export function garmentFor(category: Category): GarmentPart | null {
  return PART[category];
}

/** Cut-out job input for a garment photo, plus the memo key that tells apart old whole-person cut-outs. */
/**
 * Version of the cut-out's framing. The worker now crops every cut-out tightly to the garment;
 * cut-outs made before that kept the photo's whole frame, so they must not be reused.
 */
export const CUTOUT_CROP = "tight";

export function cutoutInput(category: Category, imagePath: string, outputPath: string) {
  const garment = garmentFor(category);
  return {
    input: { image_path: imagePath, output_path: outputPath, crop: CUTOUT_CROP, ...(garment ? { garment } : {}) },
    memoKey: { crop: CUTOUT_CROP, ...(garment ? { garment } : {}) } as Record<string, string>,
  };
}
