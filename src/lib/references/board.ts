// Reference board views: each reference with its closest closet look and gap to replicate.
import { isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { wardrobeItems, type StyleReference } from "@/lib/db/schema";
import { gapContext, type GapContext } from "@/lib/engine/gaps";
import { closestLooks, gapsToReplicate, type ReplicaGap, type SignaturePiece } from "@/lib/engine/signature";
import { toEngineItem, type EngineItem } from "@/lib/engine/types";
import type { OccasionBand } from "@/lib/wardrobe/taxonomy";
import type { Slot } from "@/lib/wear/vocab";
import { applyFinishedReferenceJobs, referenceAiStatus, type ReferenceAiState } from "./pipeline";
import { effectiveSignature, getReference, listReferences } from "./store";
import type { Vibe } from "./vocab";

export interface MatchPiece {
  slot: Slot;
  id: string;
  name: string;
  imagePath: string | null;
}

export interface MatchView {
  score: number;
  pieces: MatchPiece[];
  slots: { slot: Slot; want: SignaturePiece; itemName: string | null; score: number }[];
}

export interface ReferenceView {
  id: string;
  label: string;
  imagePath: string;
  cutoutPath: string | null;
  occasionTag: OccasionBand | null;
  weight: number;
  pieces: SignaturePiece[];
  vibes: Vibe[];
  confirmed: boolean;
  ai: { cutout?: ReferenceAiState; reference_tag?: ReferenceAiState };
  matches: MatchView[];
  gaps: ReplicaGap[];
}

async function closetItems(): Promise<EngineItem[]> {
  const rows = await getDb().select().from(wardrobeItems).where(isNull(wardrobeItems.deletedAt));
  return rows.map(toEngineItem);
}

function view(ref: StyleReference, ai: ReferenceView["ai"], items: EngineItem[], ctx: GapContext, limit: number): ReferenceView {
  const sig = effectiveSignature(ref);
  const looks = sig && items.length ? closestLooks(sig, items, limit, ctx) : [];
  const matches: MatchView[] = looks.map((m) => ({
    score: m.score,
    pieces: (Object.entries(m.pieces) as [Slot, EngineItem][]).map(([slot, i]) => ({ slot, id: i.id, name: i.name, imagePath: i.imagePath })),
    slots: m.slots.map((s) => ({ slot: s.slot, want: s.want, itemName: s.itemName, score: s.score })),
  }));
  return {
    id: ref.id,
    label: ref.label,
    imagePath: ref.imagePath,
    cutoutPath: ref.cutoutPath,
    occasionTag: ref.occasionTag,
    weight: ref.weight,
    pieces: sig?.pieces ?? [],
    vibes: ref.signature?.vibes ?? [],
    confirmed: ref.signatureConfirmed,
    ai,
    matches,
    gaps: sig ? gapsToReplicate(sig, looks[0] ?? null, items, ctx) : [],
  };
}

export async function loadBoard(): Promise<{ references: ReferenceView[]; itemCount: number }> {
  await applyFinishedReferenceJobs().catch((e: unknown) => console.error("applying reference results failed", e instanceof Error ? e.message : e));
  const [refs, items] = await Promise.all([listReferences(), closetItems()]);
  const ai = await referenceAiStatus(refs.map((r) => r.id));
  const ctx = gapContext(items);
  return { references: refs.map((r) => view(r, ai[r.id] ?? {}, items, ctx, 1)), itemCount: items.length };
}

export async function loadReference(id: string): Promise<ReferenceView | null> {
  await applyFinishedReferenceJobs().catch(() => 0);
  const [ref, items] = await Promise.all([getReference(id), closetItems()]);
  if (!ref) return null;
  const ai = await referenceAiStatus([ref.id]);
  return view(ref, ai[ref.id] ?? {}, items, gapContext(items), 3);
}
