import { desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { styleReferences, tasteSwipes, wardrobeItems } from "@/lib/db/schema";
import { gapContext } from "@/lib/engine/gaps";
import { signatureFeatures } from "@/lib/engine/signature";
import { FEATURE_VERSION, piecesFromItems, styleFeatures } from "@/lib/engine/style-features";
import { explainTaste, fitTaste, tasteStrength, type TasteModel, type TasteTrait } from "@/lib/engine/taste";
import { toEngineItem, type EngineItem } from "@/lib/engine/types";
import { effectiveSignature } from "@/lib/references/store";
import type { Slot } from "@/lib/wear/vocab";
import { buildDeck, pairKey } from "./deck";
import { lookRef, parseRef } from "./refs";

export interface TasteState {
  model: TasteModel;
  count: number;
  strength: number;
  traits: TasteTrait[];
}

export async function tasteState(): Promise<TasteState> {
  const rows = await getDb()
    .select({ w: tasteSwipes.winnerFeatures, l: tasteSwipes.loserFeatures })
    .from(tasteSwipes)
    .where(eq(tasteSwipes.featureVersion, FEATURE_VERSION));
  const model = fitTaste(rows.map((r) => ({ winner: r.w, loser: r.l })));
  return { model, count: model.count, strength: tasteStrength(model.count), traits: explainTaste(model) };
}

async function liveItems(ids: string[]): Promise<EngineItem[]> {
  if (!ids.length) return [];
  const rows = await getDb().select().from(wardrobeItems).where(inArray(wardrobeItems.id, ids));
  return rows.filter((r) => !r.deletedAt).map(toEngineItem);
}

/** Features for a swipe ref, computed here from stored data (never trusted from the client). */
async function featuresFor(ref: string): Promise<number[] | null> {
  const p = parseRef(ref);
  if (!p) return null;
  if (p.kind === "ref") {
    const [row] = await getDb().select().from(styleReferences).where(eq(styleReferences.id, p.id)).limit(1);
    const sig = row ? effectiveSignature(row) : null;
    return sig ? signatureFeatures(sig) : null;
  }
  const items = await liveItems([p.top, p.bottom, p.shoes]);
  const want: [string, Slot][] = [[p.top, "top"], [p.bottom, "bottom"], [p.shoes, "shoes"]];
  const ok = want.every(([id, slot]) => items.find((i) => i.id === id)?.slot === slot);
  return ok ? styleFeatures(piecesFromItems(items)) : null;
}

export async function recordSwipe(winner: string, loser: string): Promise<boolean> {
  const [w, l] = await Promise.all([featuresFor(winner), featuresFor(loser)]);
  if (!w || !l) return false;
  await getDb().insert(tasteSwipes).values({ winnerRef: winner, loserRef: loser, winnerFeatures: w, loserFeatures: l, featureVersion: FEATURE_VERSION });
  return true;
}

export async function undoLastSwipe(): Promise<boolean> {
  const db = getDb();
  const [last] = await db.select({ id: tasteSwipes.id }).from(tasteSwipes).orderBy(desc(tasteSwipes.createdAt)).limit(1);
  if (!last) return false;
  await db.delete(tasteSwipes).where(eq(tasteSwipes.id, last.id));
  return true;
}

export async function resetSwipes(): Promise<number> {
  const rows = await getDb().delete(tasteSwipes).returning({ id: tasteSwipes.id });
  return rows.length;
}

export interface DeckItem {
  ref: string;
  features: number[];
  kind: "look" | "ref";
  label: string;
  pieces: { slot: Slot; name: string; imagePath: string | null }[];
  imagePath: string | null;
}

/** Closet looks to compare, plus references once there are at least this many. */
export const MIN_REFERENCES_IN_DECK = 4;
const POOL_LOOKS = 240;
export const DECK_SIZE = 20;

export async function loadDeck(now = new Date()): Promise<{ pairs: { a: DeckItem; b: DeckItem }[]; state: TasteState }> {
  const db = getDb();
  const [rows, refs, swiped, state] = await Promise.all([
    db.select().from(wardrobeItems).where(isNull(wardrobeItems.deletedAt)),
    db.select().from(styleReferences),
    db.select({ w: tasteSwipes.winnerRef, l: tasteSwipes.loserRef }).from(tasteSwipes),
    tasteState(),
  ]);
  const items = rows.map(toEngineItem);
  const ctx = gapContext(items);

  const looks = new Map<string, DeckItem>();
  for (const list of ctx.pairs.values()) {
    for (const { top, bottom, shoes } of list) {
      for (const s of shoes) {
        const ref = lookRef(top.id, bottom.id, s.id);
        if (looks.has(ref)) continue;
        const pieces = [top, bottom, s];
        looks.set(ref, {
          ref,
          features: styleFeatures(piecesFromItems(pieces)),
          kind: "look",
          label: `${top.name} with ${bottom.name}`,
          pieces: pieces.map((p) => ({ slot: p.slot!, name: p.name, imagePath: p.imagePath })),
          imagePath: null,
        });
      }
    }
  }
  // Keep the pool bounded on big closets, choosing evenly rather than the first N.
  const all = [...looks.values()].sort((a, b) => a.ref.localeCompare(b.ref));
  const step = Math.max(1, Math.ceil(all.length / POOL_LOOKS));
  const pool: DeckItem[] = all.filter((_, i) => i % step === 0);

  const usable = refs.filter((r) => r.weight > 0 && effectiveSignature(r));
  if (usable.length >= MIN_REFERENCES_IN_DECK) {
    for (const r of usable) {
      pool.push({
        ref: `ref:${r.id}`,
        features: signatureFeatures(effectiveSignature(r)!),
        kind: "ref",
        label: r.label,
        pieces: [],
        imagePath: r.imagePath,
      });
    }
  }
  const seen = new Set(swiped.map((s) => pairKey(s.w, s.l)));
  const seed = state.count * 7919 + Math.floor(now.getTime() / 86_400_000);
  return { pairs: buildDeck(pool, { model: state.model, seen, size: DECK_SIZE, seed }), state };
}
