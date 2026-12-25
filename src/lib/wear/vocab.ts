// Door-check vocabularies and outfit slots.

export const WEAR_OUTCOMES = ["wore_no_edits", "kept", "swapped_top", "changed_shoes"] as const;
export type WearOutcome = (typeof WEAR_OUTCOMES)[number];
export const WEAR_OUTCOME_LABELS: Record<WearOutcome, string> = {
  wore_no_edits: "Wore it as shown",
  kept: "Kept it, small tweaks",
  swapped_top: "Swapped the top",
  changed_shoes: "Changed the shoes",
};

export const FIT_FEEDBACK = ["just_right", "too_tight", "too_loose", "too_boxy", "too_short", "too_long"] as const;
export type FitFeedback = (typeof FIT_FEEDBACK)[number];
export const FIT_FEEDBACK_LABELS: Record<FitFeedback, string> = {
  just_right: "Just right",
  too_tight: "Too tight",
  too_loose: "Too loose",
  too_boxy: "Too boxy",
  too_short: "Too short",
  too_long: "Too long",
};

export const SLOTS = ["hat", "layer", "top", "drape", "bottom", "shoes", "socks"] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_LABELS: Record<Slot, string> = {
  hat: "Hat",
  layer: "Layer",
  top: "Top",
  drape: "Dupatta",
  bottom: "Bottom",
  shoes: "Shoes",
  socks: "Socks",
};

export const STYLE_WEIGHT_KEYS = ["color", "weather", "fit", "proof", "freshness", "taste", "inspiration"] as const;
export type StyleWeightKey = (typeof STYLE_WEIGHT_KEYS)[number];
export const STYLE_WEIGHT_SOURCES = ["default", "user", "council"] as const;

export const STYLE_WEIGHT_LABELS: Record<StyleWeightKey, string> = {
  color: "Colour",
  weather: "Weather",
  fit: "Fit",
  proof: "Wear history",
  freshness: "Rotation",
  taste: "Your taste",
  inspiration: "Reference",
};
