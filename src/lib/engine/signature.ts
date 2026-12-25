// Reference signatures: what an inspiration photo is made of, how close a closet look gets
// to it, and the missing piece that would close the gap.
import { colorLabel, type ColorName, type Vibe } from "@/lib/references/vocab";
import { CATEGORY_LABELS, OCCASION_BANDS, type Category, type OccasionBand, type VisualWeight } from "@/lib/wardrobe/taxonomy";
import type { Slot } from "@/lib/wear/vocab";
import type { Lab } from "./color";
import { gapContext, looksWith, usableFor, type GapContext } from "./gaps";
import { STATEMENT_WEIGHTS } from "./slots";
import { styleFeatures, type StylePiece } from "./style-features";
import type { EngineItem } from "./types";

export interface SignaturePiece {
  slot: Slot;
  category: Category;
  subCategory: string | null;
  colorName: ColorName;
  lab: Lab;
  hex: string;
  visualWeight: VisualWeight;
}

export interface StyleSignature {
  pieces: SignaturePiece[];
  vibes: Vibe[];
  occasion: OccasionBand | null;
}

/** How much each slot matters when comparing a look with a reference. */
export const SLOT_WEIGHT: Partial<Record<Slot, number>> = { top: 0.3, bottom: 0.25, shoes: 0.15, layer: 0.15, drape: 0.15, hat: 0.05 };
/** Below this a slot counts as a gap to replicate. */
export const SLOT_GAP = 0.6;

const deltaE = (a: Lab, b: Lab) => Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);
const dominant = (i: EngineItem): Lab | null => i.colors.find((c) => c.role === "dominant")?.lab ?? i.colors[0]?.lab ?? null;
const r2 = (n: number) => Math.round(n * 100) / 100;
const isStatement = (v: VisualWeight | null) => Boolean(v && STATEMENT_WEIGHTS.has(v));

export interface SlotMatch {
  slot: Slot;
  want: SignaturePiece;
  itemId: string | null;
  itemName: string | null;
  score: number;
  deltaE: number | null;
}

export interface SignatureMatch {
  score: number;
  slots: SlotMatch[];
}

/** 0–1 closeness of one closet piece to one reference piece. */
export function pieceSimilarity(want: SignaturePiece, item: EngineItem): { score: number; deltaE: number | null } {
  let category = item.category === want.category ? 1 : 0.4;
  if (item.category === want.category && want.subCategory && item.subCategory && item.subCategory !== want.subCategory) category = 0.8;
  const lab = dominant(item);
  const dE = lab ? deltaE(lab, want.lab) : null;
  const colour = dE === null ? 0.4 : Math.exp(-dE / 25);
  const weight =
    item.visualWeight === want.visualWeight ? 1 : isStatement(item.visualWeight) === isStatement(want.visualWeight) ? 0.7 : 0.3;
  return { score: r2(0.4 * category + 0.45 * colour + 0.15 * weight), deltaE: dE === null ? null : Math.round(dE) };
}

/** How close a look (pieces by slot) gets to a reference, 0–1, with a per-slot breakdown. */
export function signatureSimilarity(sig: StyleSignature, look: Partial<Record<Slot, EngineItem>>): SignatureMatch {
  const slots: SlotMatch[] = [];
  let num = 0;
  let den = 0;
  for (const want of sig.pieces) {
    const w = SLOT_WEIGHT[want.slot];
    if (!w) continue;
    const item = look[want.slot];
    const sim = item ? pieceSimilarity(want, item) : { score: 0, deltaE: null };
    slots.push({ slot: want.slot, want, itemId: item?.id ?? null, itemName: item?.name ?? null, score: sim.score, deltaE: sim.deltaE });
    num += w * sim.score;
    den += w;
  }
  return { score: den ? r2(num / den) : 0, slots };
}

export interface LookMatch extends SignatureMatch {
  pieces: Partial<Record<Slot, EngineItem>>;
}

/**
 * The closet looks closest to a reference. Only valid looks count (same hard rules as
 * the outfit engine), for the reference's occasion when the closet covers it.
 */
export function closestLooks(sig: StyleSignature, items: EngineItem[], limit = 3, ctx: GapContext = gapContext(items)): LookMatch[] {
  const hasOccasion = sig.occasion && (ctx.pairs.get(sig.occasion)?.length ?? 0) > 0;
  const occasions = hasOccasion ? [sig.occasion!] : [...OCCASION_BANDS];
  const wantLayer = sig.pieces.find((p) => p.slot === "layer");
  const wantDrape = sig.pieces.find((p) => p.slot === "drape");
  const extras = (slot: Slot) => ctx.items.filter((i) => i.slot === slot);

  const seen = new Set<string>();
  const out: LookMatch[] = [];
  for (const o of occasions) {
    for (const { top, bottom, shoes } of ctx.pairs.get(o) ?? []) {
      for (const s of shoes) {
        const pieces: Partial<Record<Slot, EngineItem>> = { top, bottom, shoes: s };
        for (const [slot, want] of [["layer", wantLayer], ["drape", wantDrape]] as const) {
          if (!want) continue;
          let best: { item: EngineItem; score: number } | null = null;
          for (const x of extras(slot)) {
            if (!usableFor(x, o) || !ctx.checker.finishes(x, top, bottom, o)) continue;
            const sc = pieceSimilarity(want, x).score;
            if (!best || sc > best.score || (sc === best.score && x.id < best.item.id)) best = { item: x, score: sc };
          }
          if (best) pieces[slot] = best.item;
        }
        const key = Object.values(pieces).map((p) => p!.id).join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ ...signatureSimilarity(sig, pieces), pieces });
      }
    }
  }
  const keyOf = (m: LookMatch) => Object.values(m.pieces).map((p) => p!.id).join("|");
  return out.sort((a, b) => b.score - a.score || keyOf(a).localeCompare(keyOf(b))).slice(0, limit);
}

export interface ReplicaGap {
  slot: Slot;
  want: SignaturePiece;
  /** "a rust kurta" */
  description: string;
  /** Closest owned stand-in, if any. */
  closest: string | null;
  /** New looks a piece like this would unlock in the current closet. */
  unlocks: number;
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

/** Everyday noun for a piece, and whether it's plural ("trousers", "sneakers"). */
const NOUNS: Partial<Record<Category, [string, boolean]>> = {
  shirt: ["shirt", false],
  tshirt: ["tee", false],
  pants: ["trousers", true],
  shorts: ["shorts", true],
  outerwear: ["jacket or overshirt", false],
  kurta: ["kurta", false],
  nehru_jacket: ["Nehru jacket", false],
  dupatta: ["dupatta", false],
  hat: ["cap or hat", false],
  socks: ["socks", true],
};
const SUB_NOUNS: Record<string, [string, boolean]> = {
  sneakers: ["sneakers", true],
  loafers: ["loafers", true],
  formal_leather: ["formal shoes", true],
  sandals_juttis_kolhapuris: ["sandals, juttis or kolhapuris", true],
  boots: ["boots", true],
  pyjama: ["pyjama", false],
  palazzo: ["palazzo", false],
  dhoti_tapered: ["tapered dhoti", false],
};

export function describePiece(p: SignaturePiece): string {
  const colour = colorLabel(p.colorName);
  const [noun, plural] =
    (p.subCategory ? SUB_NOUNS[p.subCategory] : undefined) ??
    NOUNS[p.category] ??
    (p.category === "shoes" ? ["shoes", true] : [CATEGORY_LABELS[p.category].toLowerCase(), false]);
  return plural ? `${colour} ${noun}` : `${article(colour)} ${colour} ${noun}`;
}

/** When the closet makes no complete look, the closest owned piece per slot (validity ignored). */
export function closestPieces(sig: StyleSignature, items: EngineItem[]): SignatureMatch {
  const pieces: Partial<Record<Slot, EngineItem>> = {};
  for (const want of sig.pieces) {
    let best: { item: EngineItem; score: number } | null = null;
    for (const i of items) {
      if (i.slot !== want.slot || i.wearTestStatus === "archived") continue;
      const sc = pieceSimilarity(want, i).score;
      if (!best || sc > best.score || (sc === best.score && i.id < best.item.id)) best = { item: i, score: sc };
    }
    if (best) pieces[want.slot] = best.item;
  }
  return signatureSimilarity(sig, pieces);
}

/** Slots the best match can't cover well, as concrete pieces to look for. */
export function gapsToReplicate(sig: StyleSignature, bestLook: LookMatch | null, items: EngineItem[], ctx: GapContext = gapContext(items)): ReplicaGap[] {
  const best: SignatureMatch = bestLook ?? closestPieces(sig, ctx.items);
  const gaps: ReplicaGap[] = [];
  for (const want of sig.pieces) {
    if (!SLOT_WEIGHT[want.slot]) continue;
    const m = best?.slots.find((s) => s.slot === want.slot);
    if (m && m.score >= SLOT_GAP) continue;
    const virtual: EngineItem = {
      id: `ref-gap:${want.slot}`,
      name: describePiece(want),
      category: want.category,
      subCategory: want.subCategory,
      slot: want.slot,
      occasionBands: sig.occasion ? [sig.occasion] : [],
      visualWeight: want.visualWeight,
      craftOrigin: null,
      fabricPrimary: null,
      weightTier: null,
      stretch: null,
      drape: null,
      colors: [{ role: "dominant", hex: want.hex, lab: want.lab, share: 1 }],
      measurements: {},
      wearCount: 0,
      lastWornAt: null,
      wearTestStatus: "core_staple",
      tailoringNote: null,
      imagePath: null,
    };
    gaps.push({
      slot: want.slot,
      want,
      description: describePiece(want),
      closest: m?.itemName ?? null,
      unlocks: looksWith(virtual, ctx).total,
    });
  }
  return gaps;
}

export function signatureFeatures(sig: StyleSignature): number[] {
  const pieces: StylePiece[] = sig.pieces.map((p) => ({
    slot: p.slot,
    category: p.category,
    subCategory: p.subCategory,
    lab: p.lab,
    visualWeight: p.visualWeight,
  }));
  return styleFeatures(pieces);
}
