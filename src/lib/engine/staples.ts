// Virtual staples: plain, versatile pieces simulated against the closet to find what to invest in.
// Prices are rough Indian retail bands (INR) for decent mid-range quality, used only for ROI.
import { converter } from "culori";
import type { Category, OccasionBand } from "@/lib/wardrobe/taxonomy";
import { slotFor } from "./slots";
import type { EngineItem } from "./types";

const toLab = converter("lab65");

export interface Staple extends EngineItem {
  /** Stable key, also used for dismissals: "staple:white_sneakers". */
  key: string;
  priceInr: [number, number];
}

interface Def {
  id: string;
  name: string;
  category: Category;
  subCategory?: string;
  hex: string;
  occasions: OccasionBand[];
  fabric: string | null;
  craft?: string;
  weight?: "light" | "mid" | "heavy";
  price: [number, number];
}

const ALL_DAY: OccasionBand[] = ["daily_errand", "casual_hangout"];

const DEFS: Def[] = [
  // Tops
  { id: "white_oxford_shirt", name: "White oxford shirt", category: "shirt", hex: "#f3f3ef", occasions: ["work_smart", ...ALL_DAY], fabric: "cotton", price: [1200, 2500] },
  { id: "light_blue_shirt", name: "Light blue shirt", category: "shirt", hex: "#b9cfe6", occasions: ["work_smart", "casual_hangout"], fabric: "cotton", price: [1200, 2500] },
  { id: "white_tee", name: "White tee", category: "tshirt", hex: "#f5f5f2", occasions: ALL_DAY, fabric: "cotton", weight: "light", price: [400, 1000] },
  { id: "navy_tee", name: "Navy tee", category: "tshirt", hex: "#27304a", occasions: ALL_DAY, fabric: "cotton", weight: "light", price: [400, 1000] },
  { id: "white_cotton_kurta", name: "White cotton kurta", category: "kurta", hex: "#f4f2ea", occasions: ["festive_day", ...ALL_DAY], fabric: "cotton", weight: "light", price: [800, 2000] },
  { id: "beige_linen_kurta", name: "Beige linen kurta", category: "kurta", hex: "#d8c8a8", occasions: ["festive_day", "work_smart", "casual_hangout"], fabric: "linen", weight: "light", price: [1200, 2800] },
  { id: "deep_festive_kurta", name: "Plain deep-maroon silk-blend kurta", category: "kurta", hex: "#6a1f2b", occasions: ["festive_day", "wedding_evening"], fabric: "silk", price: [2500, 6000] },
  // Bottoms
  { id: "navy_chinos", name: "Navy chinos", category: "pants", hex: "#2c3450", occasions: ["work_smart", ...ALL_DAY], fabric: "cotton", price: [1500, 3000] },
  { id: "beige_chinos", name: "Beige chinos", category: "pants", hex: "#cdb991", occasions: ["work_smart", ...ALL_DAY], fabric: "cotton", price: [1500, 3000] },
  { id: "dark_indigo_jeans", name: "Dark indigo jeans", category: "pants", hex: "#2b3a5c", occasions: ALL_DAY, fabric: "denim", price: [1500, 3500] },
  { id: "charcoal_trousers", name: "Charcoal trousers", category: "pants", hex: "#3c3d40", occasions: ["work_smart", "wedding_evening"], fabric: "wool blend", price: [1800, 3500] },
  { id: "white_pyjama", name: "White cotton pyjama", category: "ethnic_bottom", subCategory: "pyjama", hex: "#f4f2ea", occasions: ["festive_day", "wedding_evening", ...ALL_DAY], fabric: "cotton", price: [500, 1200] },
  { id: "navy_shorts", name: "Navy shorts", category: "shorts", hex: "#2c3450", occasions: ALL_DAY, fabric: "cotton", price: [700, 1500] },
  // Shoes
  { id: "white_sneakers", name: "White leather sneakers", category: "shoes", subCategory: "sneakers", hex: "#f2f2ee", occasions: ["work_smart", ...ALL_DAY], fabric: null, price: [2000, 5000] },
  { id: "tan_loafers", name: "Tan loafers", category: "shoes", subCategory: "loafers", hex: "#9a6a3f", occasions: ["work_smart", "casual_hangout", "festive_day"], fabric: null, price: [2500, 5000] },
  { id: "brown_kolhapuris", name: "Brown kolhapuris", category: "shoes", subCategory: "sandals_juttis_kolhapuris", craft: "kolhapuri leather", hex: "#7a4f2e", occasions: ["festive_day", ...ALL_DAY], fabric: null, price: [800, 2000] },
  { id: "ivory_juttis", name: "Ivory juttis", category: "shoes", subCategory: "sandals_juttis_kolhapuris", craft: "jutti", hex: "#ece3cc", occasions: ["festive_day", "wedding_evening"], fabric: null, price: [1000, 3000] },
  { id: "black_oxfords", name: "Black leather oxfords", category: "shoes", subCategory: "formal_leather", hex: "#1c1c1e", occasions: ["work_smart", "wedding_evening"], fabric: null, price: [3000, 7000] },
  { id: "rubber_floaters", name: "Rubber floaters", category: "shoes", subCategory: "sandals_juttis_kolhapuris", craft: "rubber floater", hex: "#2a2a2c", occasions: ALL_DAY, fabric: null, price: [600, 1500] },
  // Layers and drape
  { id: "navy_nehru_jacket", name: "Navy Nehru jacket", category: "nehru_jacket", hex: "#25304d", occasions: ["festive_day", "wedding_evening", "work_smart"], fabric: "cotton blend", price: [2000, 4500] },
  { id: "olive_overshirt", name: "Olive overshirt", category: "outerwear", hex: "#5d6340", occasions: ["casual_hangout", "daily_errand", "work_smart"], fabric: "cotton", weight: "mid", price: [1800, 3500] },
  { id: "rust_dupatta", name: "Plain rust stole / dupatta", category: "dupatta", hex: "#a5502c", occasions: ["festive_day", "wedding_evening"], fabric: "cotton silk", price: [600, 1500] },
];

function build(d: Def): Staple {
  const lab = toLab(d.hex)!;
  return {
    key: `staple:${d.id}`,
    id: `staple:${d.id}`,
    name: d.name,
    category: d.category,
    subCategory: d.subCategory ?? null,
    slot: slotFor(d.category),
    occasionBands: d.occasions,
    visualWeight: "plain",
    craftOrigin: d.craft ?? null,
    fabricPrimary: d.fabric,
    weightTier: d.weight ?? "mid",
    stretch: null,
    drape: null,
    colors: [{ role: "dominant", hex: d.hex, lab: { l: round1(lab.l), a: round1(lab.a), b: round1(lab.b) }, share: 1 }],
    measurements: {},
    wearCount: 0,
    lastWornAt: null,
    wearTestStatus: "core_staple",
    tailoringNote: null,
    imagePath: null,
    priceInr: d.price,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export const STAPLES: readonly Staple[] = DEFS.map(build);

export const midPrice = (p: [number, number]) => (p[0] + p[1]) / 2;
