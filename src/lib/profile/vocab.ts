// Body-profile vocabularies. Proportion insights are styling heuristics, never body judgement.

export const FIT_PREFERENCES = ["tailored", "relaxed", "boxy", "editorial"] as const;
export type FitPreference = (typeof FIT_PREFERENCES)[number];
export const FIT_PREFERENCE_LABELS: Record<FitPreference, string> = {
  tailored: "Tailored",
  relaxed: "Relaxed",
  boxy: "Boxy",
  editorial: "Editorial",
};

export const UNDERTONES = ["warm", "cool", "neutral", "olive", "not_sure"] as const;
export type Undertone = (typeof UNDERTONES)[number];
export const UNDERTONE_LABELS: Record<Undertone, string> = {
  warm: "Warm",
  cool: "Cool",
  neutral: "Neutral",
  olive: "Olive",
  not_sure: "Not sure",
};

export const CONTRAST_LEVELS = ["low", "medium", "high"] as const;
export type ContrastLevel = (typeof CONTRAST_LEVELS)[number];
export const CONTRAST_LABELS: Record<ContrastLevel, string> = {
  low: "Low (hair, skin and eyes close in depth)",
  medium: "Medium",
  high: "High (e.g. dark hair, light skin)",
};

export const FACIAL_HAIR = ["clean_shaven", "stubble", "beard", "moustache"] as const;
export type FacialHair = (typeof FACIAL_HAIR)[number];
export const FACIAL_HAIR_LABELS: Record<FacialHair, string> = {
  clean_shaven: "Clean-shaven",
  stubble: "Stubble",
  beard: "Beard",
  moustache: "Moustache",
};

export interface BodyField {
  key: "height_cm" | "chest_cm" | "waist_cm" | "hip_seat_cm" | "shoulder_width_cm" | "inseam_cm" | "neck_cm" | "arm_length_cm";
  label: string;
  hint: string;
  required: boolean;
}

export const BODY_FIELDS: BodyField[] = [
  { key: "height_cm", label: "Height", hint: "Barefoot, standing straight", required: true },
  { key: "chest_cm", label: "Chest", hint: "Around the fullest part, under the arms", required: true },
  { key: "waist_cm", label: "Waist", hint: "Where you wear your trousers", required: true },
  { key: "hip_seat_cm", label: "Hip / seat", hint: "Around the widest part of the seat", required: true },
  { key: "shoulder_width_cm", label: "Shoulder width", hint: "Shoulder point to shoulder point, across the back", required: true },
  { key: "inseam_cm", label: "Inseam", hint: "Crotch to ankle bone", required: false },
  { key: "neck_cm", label: "Neck", hint: "Around the base of the neck", required: false },
  { key: "arm_length_cm", label: "Arm length", hint: "Shoulder point to wrist bone", required: false },
];
