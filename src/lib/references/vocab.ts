// Fixed vocabularies for reference signatures. The vision model picks from these lists;
// code turns colour names into CIELAB, so nothing numeric comes from the model.

/** Named garment colours with a representative sRGB hex. */
export const COLOR_NAMES = {
  white: "#f4f4f1",
  off_white: "#ece7da",
  cream: "#e9dfc6",
  beige: "#d6c4a3",
  khaki: "#bba77c",
  tan: "#b0804f",
  camel: "#c19a6b",
  brown: "#6f4a2f",
  chocolate: "#43291c",
  black: "#1b1b1d",
  charcoal: "#3a3b3f",
  grey: "#8a8b8e",
  light_grey: "#c9cacc",
  navy: "#232c48",
  indigo: "#2e3a6e",
  denim_blue: "#4a6a95",
  sky_blue: "#9cc2e5",
  teal: "#1f6f70",
  olive: "#5e6038",
  sage: "#9cab8a",
  bottle_green: "#1f4b37",
  mint: "#b7e0c6",
  mustard: "#c99a2e",
  yellow: "#e8c83a",
  rust: "#a4502b",
  orange: "#e07a2c",
  terracotta: "#b8603f",
  maroon: "#5e1c26",
  burgundy: "#6d1f35",
  red: "#c0282d",
  pink: "#e48aa8",
  blush: "#efc5c0",
  lavender: "#b9a6d6",
  purple: "#5d3a7a",
  gold: "#c8a24a",
  silver: "#b9bcc0",
} as const satisfies Record<string, string>;

export type ColorName = keyof typeof COLOR_NAMES;
export const COLOR_NAME_LIST = Object.keys(COLOR_NAMES) as ColorName[];

export const colorLabel = (c: ColorName) => c.replace(/_/g, " ");

export const VIBES = [
  "minimal",
  "classic",
  "smart_casual",
  "streetwear",
  "relaxed",
  "sporty",
  "ethnic_traditional",
  "indo_western",
  "festive",
  "monochrome",
  "tonal",
  "earthy",
  "bold_colour",
  "pastel",
  "layered",
  "textured",
] as const;
export type Vibe = (typeof VIBES)[number];

export const VIBE_LABELS: Record<Vibe, string> = {
  minimal: "Minimal",
  classic: "Classic",
  smart_casual: "Smart casual",
  streetwear: "Streetwear",
  relaxed: "Relaxed",
  sporty: "Sporty",
  ethnic_traditional: "Traditional",
  indo_western: "Indo-Western",
  festive: "Festive",
  monochrome: "Monochrome",
  tonal: "Tonal",
  earthy: "Earthy",
  bold_colour: "Bold colour",
  pastel: "Pastel",
  layered: "Layered",
  textured: "Textured",
};

/** Reference weight: muted pins are kept but ignored; favourites count 1.5×. */
export const REFERENCE_WEIGHTS = [0, 1, 1.5] as const;
export type ReferenceWeight = (typeof REFERENCE_WEIGHTS)[number];
export const REFERENCE_WEIGHT_LABELS: Record<string, string> = { "0": "Muted", "1": "Normal", "1.5": "Favourite" };
