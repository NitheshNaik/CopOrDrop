// Slot mapping and Indian + Western slot rules.
import type { Category, OccasionBand } from "@/lib/wardrobe/taxonomy";
import type { Slot } from "@/lib/wear/vocab";

const SLOT_OF: Record<Category, Slot | null> = {
  hat: "hat",
  outerwear: "layer",
  shirt: "top",
  tshirt: "top",
  kurta: "top",
  dupatta: "drape",
  pants: "bottom",
  shorts: "bottom",
  ethnic_bottom: "bottom",
  shoes: "shoes",
  socks: "socks",
  accessory: null,
};

export function slotFor(category: Category): Slot | null {
  return SLOT_OF[category];
}

export const CORE_SLOTS: readonly Slot[] = ["top", "bottom", "shoes"];
export const OPTIONAL_SLOTS: readonly Slot[] = ["layer", "drape", "socks", "hat"];

const FESTIVE: ReadonlySet<OccasionBand> = new Set(["festive_day", "wedding_evening"]);
const CLOSED_SHOES = new Set(["sneakers", "formal_leather", "boots"]);

export interface SlotContext {
  topCategory: Category | null;
  shoeSubCategory: string | null;
  occasion: OccasionBand;
}

/**
 * Why a slot is not allowed in this outfit, or null if it is.
 * Never force Western-only slots (hat, socks) onto kurtas, sandals/juttis or festive wear.
 */
export function slotBlockedReason(slot: Slot, ctx: SlotContext): string | null {
  if (slot === "hat" || slot === "socks") {
    const what = slot === "hat" ? "A hat" : "Socks";
    if (ctx.topCategory === "kurta") return `${what} doesn't belong with a kurta`;
    if (ctx.shoeSubCategory === "sandals_juttis_kolhapuris") return `${what} doesn't belong with sandals or juttis`;
    if (FESTIVE.has(ctx.occasion)) return `${what} doesn't belong in festive wear`;
  }
  if (slot === "socks" && ctx.shoeSubCategory && !CLOSED_SHOES.has(ctx.shoeSubCategory)) {
    return "These shoes are usually worn without visible socks";
  }
  if (slot === "drape" && ctx.topCategory !== "kurta") return "A dupatta goes with a kurta";
  return null;
}

export interface PairingPieces {
  top?: { category: Category; subCategory?: string | null } | null;
  bottom?: { category: Category; subCategory: string | null } | null;
  shoes?: { subCategory: string | null; craftOrigin?: string | null; name?: string } | null;
}

/** Combinations that don't work in Indian + Western dressing, or null if fine. */
export function pairingRejection(p: PairingPieces): string | null {
  if (p.top?.category === "kurta" && p.bottom?.category === "shorts") return "A kurta doesn't go with shorts";
  if (p.bottom?.category === "ethnic_bottom" && p.top && p.top.category !== "kurta") {
    return "Pyjamas, dhotis and palazzos go with a kurta";
  }
  return null;
}

/** Rough formality, 0 (very casual) to 3 (formal / festive). */
export function formality(item: { category: Category; subCategory: string | null; craftOrigin?: string | null; name?: string }): number | null {
  switch (item.category) {
    case "shorts":
      return 0;
    case "tshirt":
      return 1;
    case "shirt":
    case "pants":
    case "kurta":
    case "ethnic_bottom":
      return 2;
    case "shoes": {
      const text = `${item.craftOrigin ?? ""} ${item.name ?? ""}`.toLowerCase();
      if (item.subCategory === "formal_leather") return 3;
      if (item.subCategory === "loafers" || item.subCategory === "boots") return 2;
      if (item.subCategory === "sneakers") return 1;
      if (item.subCategory === "sandals_juttis_kolhapuris") {
        if (/\b(jutti|mojari)\b/.test(text)) return 3;
        if (/\b(rubber|floater|slide|flip)\b/.test(text)) return 0;
        return 1; // kolhapuris, leather sandals
      }
      return null;
    }
    default:
      return null;
  }
}

/** Soft pairing penalties in score points, with a reason. */
export function pairingPenalty(p: PairingPieces): { points: number; reason: string } | null {
  if (p.top?.category === "kurta" && (p.shoes?.subCategory === "formal_leather" || p.shoes?.subCategory === "boots")) {
    return { points: 8, reason: "Formal leather shoes read stiff with a kurta; juttis, kolhapuris or loafers sit better" };
  }
  const clothes = [p.top, p.bottom].map((x) => (x ? formality({ subCategory: null, ...x }) : null)).filter((x): x is number => x !== null);
  const shoe = p.shoes ? formality({ category: "shoes", ...p.shoes }) : null;
  if (shoe !== null && clothes.length) {
    const gap = shoe - Math.max(...clothes);
    const low = shoe - Math.min(...clothes);
    if (gap >= 2) return { points: 5, reason: "The shoes are dressier than the rest of the outfit" };
    if (low <= -2) return { points: 5, reason: "The shoes are more casual than the rest of the outfit" };
  }
  return null;
}

/** Everyday bands where a short kurta over Western trousers is the easy Indo-Western look. */
const EVERYDAY: ReadonlySet<OccasionBand> = new Set(["daily_errand", "casual_hangout", "work_smart"]);

/**
 * Soft pairing bonuses in score points, by kurta length and occasion.
 * A short kurta (hip or mid-thigh) sits well over jeans and chinos day to day;
 * a long kurta (knee or below) is the festive line over pyjamas, dhotis and palazzos.
 */
export function pairingBonus(p: PairingPieces, occasion: OccasionBand): { points: number; reason: string } | null {
  if (p.top?.category !== "kurta" || !p.bottom) return null;
  const sub = p.top.subCategory;
  if (sub === "short_kurta" && p.bottom.category === "pants" && EVERYDAY.has(occasion)) {
    return { points: 4, reason: "A short kurta over trousers is the easy Indo-Western pairing" };
  }
  if (sub === "long_kurta" && p.bottom.category === "ethnic_bottom" && FESTIVE.has(occasion)) {
    return { points: 4, reason: "A long kurta over an ethnic bottom is the classic festive line" };
  }
  return null;
}

/** Statement pieces: these compete for attention. */
export const STATEMENT_WEIGHTS = new Set(["block_print", "embroidery", "metallic_border"]);

/** At most 1 statement piece day-to-day, 2 for festive and wedding looks. */
export function maxStatementPieces(occasion: OccasionBand): number {
  return FESTIVE.has(occasion) ? 2 : 1;
}
