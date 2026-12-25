// Single source of truth for wardrobe vocabularies (DB enums, validation, UI labels).

export const CATEGORIES = [
  "shirt",
  "tshirt",
  "pants",
  "shorts",
  "outerwear",
  "shoes",
  "socks",
  "hat",
  "accessory",
  "kurta",
  "dupatta",
  "ethnic_bottom",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  shirt: "Shirt",
  tshirt: "T-shirt",
  pants: "Pants",
  shorts: "Shorts",
  outerwear: "Outerwear",
  shoes: "Shoes",
  socks: "Socks",
  hat: "Hat",
  accessory: "Accessory",
  kurta: "Kurta",
  dupatta: "Dupatta",
  ethnic_bottom: "Ethnic bottom",
};

export const CATEGORY_GROUPS: { label: string; categories: Category[] }[] = [
  { label: "Western", categories: ["shirt", "tshirt", "pants", "shorts", "outerwear"] },
  { label: "Indian & fusion", categories: ["kurta", "dupatta", "ethnic_bottom"] },
  { label: "Footwear & extras", categories: ["shoes", "socks", "hat", "accessory"] },
];

/** Categories with a closed sub-category list. Others accept short free text. */
export const SUB_CATEGORIES: Partial<Record<Category, readonly string[]>> = {
  pants: ["trousers", "jeans", "chinos", "joggers"],
  kurta: ["long_kurta", "short_kurta"],
  ethnic_bottom: ["pyjama", "palazzo", "dhoti_tapered"],
  shoes: ["sneakers", "loafers", "formal_leather", "sandals_juttis_kolhapuris", "boots"],
};

export const SUB_CATEGORY_LABELS: Record<string, string> = {
  trousers: "Trousers",
  jeans: "Jeans",
  chinos: "Chinos",
  joggers: "Joggers",
  long_kurta: "Long kurta",
  short_kurta: "Short kurta",
  pyjama: "Pyjama",
  palazzo: "Palazzo",
  dhoti_tapered: "Tapered dhoti",
  sneakers: "Sneakers",
  loafers: "Loafers",
  formal_leather: "Formal leather",
  sandals_juttis_kolhapuris: "Sandals, juttis & kolhapuris",
  boots: "Boots",
};

/** How a model tells the two kurta lengths apart (AI tagging prompts). */
export const KURTA_LENGTH_HINT = "long_kurta ends at the knee or below, short_kurta ends at the hip or mid-thigh";

/** Label for a sub-category: known ones from the list, free text with underscores shown as spaces. */
export function subCategoryLabel(value: string): string {
  return SUB_CATEGORY_LABELS[value] ?? value.replace(/_/g, " ");
}

export const OCCASION_BANDS = [
  "daily_errand",
  "work_smart",
  "casual_hangout",
  "festive_day",
  "wedding_evening",
] as const;
export type OccasionBand = (typeof OCCASION_BANDS)[number];

export const OCCASION_LABELS: Record<OccasionBand, string> = {
  daily_errand: "Daily errand",
  work_smart: "Work smart",
  casual_hangout: "Casual hangout",
  festive_day: "Festive day",
  wedding_evening: "Wedding evening",
};

export const VISUAL_WEIGHTS = ["plain", "subtle_weave", "block_print", "embroidery", "metallic_border"] as const;
export type VisualWeight = (typeof VISUAL_WEIGHTS)[number];

export const VISUAL_WEIGHT_LABELS: Record<VisualWeight, string> = {
  plain: "Plain",
  subtle_weave: "Subtle weave",
  block_print: "Block print",
  embroidery: "Embroidery",
  metallic_border: "Metallic border",
};

export const CRAFT_ORIGIN_SUGGESTIONS = [
  "cotton",
  "linen",
  "khadi",
  "ikat",
  "chanderi",
  "silk",
  "wool",
  "denim",
  "leather",
] as const;

export const WEAR_TEST_STATUSES = ["trial_30d", "core_staple", "archived"] as const;

/**
 * How a garment's photo is shown and read. "cutout": the background (and wearer) is removed by
 * the AI worker. "original": the photo is used as uploaded, for photos already cropped clean.
 */
export const PHOTO_MODES = ["cutout", "original"] as const;
export type PhotoMode = (typeof PHOTO_MODES)[number];
export const PHOTO_MODE_LABELS: Record<PhotoMode, string> = {
  cutout: "Remove background",
  original: "Keep photo as is",
};
export function isPhotoMode(v: unknown): v is PhotoMode {
  return typeof v === "string" && (PHOTO_MODES as readonly string[]).includes(v);
}
export type WearTestStatus = (typeof WEAR_TEST_STATUSES)[number];

export const WEAR_TEST_LABELS: Record<WearTestStatus, string> = {
  trial_30d: "30-day trial",
  core_staple: "Core staple",
  archived: "Archived",
};

export const WEIGHT_TIERS = ["light", "mid", "heavy"] as const;
export const STRETCH_LEVELS = ["none", "slight", "moderate", "high"] as const;
export const DRAPES = ["structured", "medium", "fluid"] as const;
export const SHRINKAGE_RISKS = ["low", "medium", "high"] as const;
export const FIT_CONFIDENCES = ["low", "medium", "high"] as const;
export type FitConfidence = (typeof FIT_CONFIDENCES)[number];

export const FABRIC_OPTION_LABELS = {
  weight_tier: { light: "Light", mid: "Mid-weight", heavy: "Heavy" },
  stretch: { none: "No stretch", slight: "Slight", moderate: "Moderate", high: "High" },
  drape: { structured: "Structured", medium: "Medium", fluid: "Fluid" },
  shrinkage_risk: { low: "Low", medium: "Medium", high: "High" },
} as const;

export const SIZE_SYSTEMS = ["UK", "EU", "US"] as const;

export function isCategory(v: unknown): v is Category {
  return typeof v === "string" && (CATEGORIES as readonly string[]).includes(v);
}
