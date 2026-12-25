// Ghost cards: the staple that would fill an empty slot in today's outfit.
import { evaluateStaple, gapContext, type GapContext } from "@/lib/engine/gaps";
import { STAPLES } from "@/lib/engine/staples";
import type { EngineItem } from "@/lib/engine/types";
import type { OccasionBand } from "@/lib/wardrobe/taxonomy";
import type { Slot } from "@/lib/wear/vocab";

export interface GhostView {
  slot: Slot;
  stapleKey: string;
  name: string;
  hex: string;
  /** New looks for this occasion (core slots) or looks it finishes (layer). */
  looks: number;
  costInr: [number, number];
}

export function ghostsFor(
  items: EngineItem[],
  occasion: OccasionBand,
  slots: Slot[],
  dismissed: ReadonlySet<string>,
  ctx: GapContext = gapContext(items),
): GhostView[] {
  const out: GhostView[] = [];
  for (const slot of slots) {
    let best: GhostView | null = null;
    let bestTie: number[] = [];
    for (const s of STAPLES) {
      if (s.slot !== slot || !s.occasionBands.includes(occasion) || dismissed.has(s.key)) continue;
      const impact = evaluateStaple(s, ctx);
      if (impact.duplicateOf) continue;
      const looks = slot === "layer" || slot === "drape" ? impact.finishes : impact.newLooksByOccasion[occasion];
      // Ties go to the more versatile staple: more looks overall, more rescues, more gaps closed.
      const tie = [looks, impact.newLooks + impact.finishes, impact.rescued.length, impact.closes.length];
      if (!best || compare(tie, bestTie) > 0) {
        best = { slot, stapleKey: s.key, name: s.name, hex: s.colors[0]!.hex, looks, costInr: s.priceInr };
        bestTie = tie;
      }
    }
    if (best && best.looks > 0) out.push(best);
  }
  return out;
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
  return 0;
}
