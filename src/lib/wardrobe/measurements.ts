import type { Category } from "./taxonomy";

export interface MeasurementField {
  key: string;
  label: string;
  hint: string;
  /** Core measurements drive fit_confidence. */
  core: boolean;
}

const f = (key: string, label: string, hint: string, core = true): MeasurementField => ({ key, label, hint, core });

const CHEST = f("chest_flat", "Chest", "Laid flat, armpit to armpit");
const SHOULDER = f("shoulder", "Shoulder", "Seam to seam across the back");
const LENGTH_TOP = f("length", "Length", "Highest shoulder point to hem");
const SLEEVE = f("sleeve", "Sleeve", "Shoulder seam to cuff");
const WAIST = f("waist_flat", "Waist", "Laid flat, edge to edge");
const SEAT = f("seat_flat", "Seat", "Laid flat, widest point below the waist");
const RISE = f("rise", "Rise", "Crotch seam to top of waistband");
const INSEAM = f("inseam", "Inseam", "Crotch seam to hem");
const LEG_OPENING = f("leg_opening_flat", "Leg opening", "Hem laid flat", false);

export const MEASUREMENT_FIELDS: Record<Category, MeasurementField[]> = {
  shirt: [CHEST, SHOULDER, LENGTH_TOP, SLEEVE],
  tshirt: [CHEST, SHOULDER, LENGTH_TOP, { ...SLEEVE, core: false }],
  kurta: [CHEST, SHOULDER, LENGTH_TOP, SLEEVE, f("hem_flat", "Hem", "Laid flat at the hem", false)],
  nehru_jacket: [CHEST, SHOULDER, LENGTH_TOP],
  outerwear: [CHEST, SHOULDER, LENGTH_TOP, SLEEVE],
  pants: [WAIST, SEAT, RISE, INSEAM, f("thigh_flat", "Thigh", "Laid flat, just below the crotch", false), LEG_OPENING],
  shorts: [WAIST, SEAT, RISE, { ...INSEAM, core: false }],
  ethnic_bottom: [WAIST, SEAT, f("length", "Length", "Waistband to hem"), LEG_OPENING],
  dupatta: [f("length", "Length", "End to end"), f("width", "Width", "Edge to edge")],
  hat: [f("head_circumference", "Head size", "Inner band circumference")],
  shoes: [f("insole_length", "Insole length", "Heel to toe, inside the shoe", false)],
  socks: [],
  accessory: [],
};

/** Categories where fabric stretch + drape are needed for a high-confidence fit. */
export const FABRIC_FIT_CATEGORIES: ReadonlySet<Category> = new Set([
  "shirt",
  "tshirt",
  "kurta",
  "nehru_jacket",
  "outerwear",
  "pants",
  "shorts",
  "ethnic_bottom",
]);

export function measurementKeys(category: Category): string[] {
  return MEASUREMENT_FIELDS[category].map((m) => m.key);
}
