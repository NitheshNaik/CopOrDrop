// What counts as a wearable look. One definition, shared by the outfit solver (what it
// recommends) and the gap / pre-purchase engines (what they count), so "+N outfits" always
// means outfits the Outfits page would actually suggest.
import type { OccasionBand } from "@/lib/wardrobe/taxonomy";
import type { Slot } from "@/lib/wear/vocab";
import { colorHarmony } from "./color";
import { maxStatementPieces, pairingPenalty, pairingRejection, slotBlockedReason, STATEMENT_WEIGHTS } from "./slots";
import type { EngineItem } from "./types";

/** Colour harmony below this reads as a clash, so the look doesn't count. */
export const COLOR_OK = 0.5;

/**
 * Occasions an item with no occasion set may be used for. Untagged pieces are treated as
 * everyday clothes, never as wildcards: an untagged T-shirt must not turn up at a wedding.
 */
export const UNTAGGED_OCCASIONS: ReadonlySet<OccasionBand> = new Set(["daily_errand", "casual_hangout"]);

export type FailCause = "no_partner" | "pairing" | "statement" | "formality" | "colour";

export function usableFor(item: EngineItem, occasion: OccasionBand): boolean {
  if (!item.slot || item.wearTestStatus === "archived") return false;
  return item.occasionBands.length === 0 ? UNTAGGED_OCCASIONS.has(occasion) : item.occasionBands.includes(occasion);
}

export const statementCount = (...xs: (EngineItem | null | undefined)[]) =>
  xs.filter((x) => x?.visualWeight && STATEMENT_WEIGHTS.has(x.visualWeight)).length;

/** Hard look rules with a colour cache, so repeated checks of the same pair stay cheap. */
export class LookChecker {
  private colour = new Map<string, number>();

  /** Colour harmony of the pieces, judged without personal colouring so counts stay stable. */
  harmony(pieces: [Slot, EngineItem][]): number {
    const key = pieces.map(([s, p]) => `${s}:${p.id}`).join("|");
    let v = this.colour.get(key);
    if (v === undefined) {
      v = colorHarmony(pieces.map(([slot, p]) => ({ slot, name: p.name, colors: p.colors }))).score;
      this.colour.set(key, v);
    }
    return v;
  }

  /** Why top + bottom fail on their own, or null. */
  pair(top: EngineItem, bottom: EngineItem, occasion: OccasionBand): FailCause | null {
    if (statementCount(top, bottom) > maxStatementPieces(occasion)) return "statement";
    if (pairingRejection({ top, bottom })) return "pairing";
    if (this.harmony([["top", top], ["bottom", bottom]]) < COLOR_OK) return "colour";
    return null;
  }

  /** Why the shoes fail with an already-valid pair, or null. */
  shoes(top: EngineItem, bottom: EngineItem, shoes: EngineItem, occasion: OccasionBand): FailCause | null {
    if (statementCount(top, bottom, shoes) > maxStatementPieces(occasion)) return "statement";
    if (pairingPenalty({ top, bottom, shoes })) return "formality";
    return null;
  }

  /** Why top + bottom + shoes is not a valid look, or null. Missing pieces skip their checks. */
  look(top: EngineItem | null | undefined, bottom: EngineItem | null | undefined, shoes: EngineItem | null | undefined, occasion: OccasionBand): FailCause | null {
    if (top && bottom) {
      const p = this.pair(top, bottom, occasion);
      if (p) return p;
      if (shoes) return this.shoes(top, bottom, shoes, occasion);
      return null;
    }
    if (statementCount(top, bottom, shoes) > maxStatementPieces(occasion)) return "statement";
    if (pairingPenalty({ top, bottom, shoes })) return "formality";
    return null;
  }

  /** Can this layer or dupatta finish the look? */
  finishes(extra: EngineItem, top: EngineItem, bottom: EngineItem, occasion: OccasionBand): boolean {
    const slot = extra.slot!;
    if (slotBlockedReason(slot, { topCategory: top.category, shoeSubCategory: null, occasion })) return false;
    if (statementCount(top, bottom, extra) > maxStatementPieces(occasion)) return false;
    return this.harmony([["top", top], ["bottom", bottom], [slot, extra]]) >= COLOR_OK;
  }
}
