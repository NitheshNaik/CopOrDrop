import { isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { styleReferences, styleWeights, wardrobeItems } from "@/lib/db/schema";
import { buildProofIndex } from "@/lib/engine/proof-of-wear";
import { solve, type Reason, type ScoredOutfit } from "@/lib/engine/solver";
import { toEngineItem, type EngineItem } from "@/lib/engine/types";
import { EVENING_COOLS, summarize, type WeatherSummary } from "@/lib/engine/weather";
import { resolveWeights } from "@/lib/engine/weights";
import { ghostsFor, type GhostView } from "@/lib/invest/ghosts";
import { listDismissals } from "@/lib/invest/store";
import { activeScopedRules } from "@/lib/council/store";
import { effectiveSignature } from "@/lib/references/store";
import { tasteState, type TasteState } from "@/lib/taste/store";
import { getProfile, toBodyMeasurements } from "@/lib/profile/store";
import type { OccasionBand } from "@/lib/wardrobe/taxonomy";
import { homeWeather } from "@/lib/weather/store";
import type { WeatherReading } from "@/lib/weather/types";
import { loggedWears } from "@/lib/wear/store";
import type { Slot, StyleWeightKey } from "@/lib/wear/vocab";
import { dominantHex } from "@/lib/ui/swatch";

/** How many ranked looks the Outfits page gets (paged six at a time). */
export const OUTFIT_LIMIT = 24;

export interface PieceView {
  id: string;
  name: string;
  category: EngineItem["category"];
  subCategory: string | null;
  imagePath: string | null;
  /** Dominant colour, for the swatch-tinted tile. */
  hex: string | null;
  trial: boolean;
}

export interface OutfitView {
  key: string;
  score: number;
  pieces: Partial<Record<Slot, PieceView>>;
  breakdown: Record<StyleWeightKey, number | null>;
  reasons: Reason[];
  flags: string[];
  untried: boolean;
  stretch: boolean;
}

export interface WeatherView {
  status: WeatherReading["status"];
  fetchedAt: string | null;
  locationLabel: string | null;
  summary: WeatherSummary | null;
}

export interface InspirationOption {
  id: string;
  label: string;
  imagePath: string;
  weight: number;
}

export interface GenerateResult {
  outfits: OutfitView[];
  missingSlots: Slot[];
  /** Staples that would fill empty slots: shown as ghost cards. */
  ghosts: GhostView[];
  candidates: Partial<Record<Slot, PieceView[]>>;
  weather: WeatherView;
  hasProfile: boolean;
  logCount: number;
  itemCount: number;
  /** References with a usable signature, for the "Inspired by" picker. */
  inspirations: InspirationOption[];
  inspiredBy: string | null;
  taste: { count: number; strength: number };
}

export interface GenerateRequest {
  occasion: OccasionBand;
  ignoreWeather: boolean;
  locks?: Partial<Record<Slot, string | null>>;
  inspiredBy?: string | null;
}

const piece = (i: EngineItem): PieceView => ({
  id: i.id,
  name: i.name,
  category: i.category,
  subCategory: i.subCategory,
  imagePath: i.imagePath,
  hex: dominantHex(i.colors),
  trial: i.wearTestStatus === "trial_30d",
});

function view(o: ScoredOutfit, stretch: boolean): OutfitView {
  const pieces: Partial<Record<Slot, PieceView>> = {};
  for (const [slot, item] of Object.entries(o.pieces) as [Slot, EngineItem][]) pieces[slot] = piece(item);
  return { key: o.key, score: o.score, pieces, breakdown: o.breakdown, reasons: o.reasons, flags: o.flags, untried: o.untried, stretch };
}

export async function generateOutfits(req: GenerateRequest, now = new Date()): Promise<GenerateResult> {
  const db = getDb();
  const [rows, profile, weightRows, logs, dismissals, refs, taste, scopedRules] = await Promise.all([
    db.select().from(wardrobeItems).where(isNull(wardrobeItems.deletedAt)),
    getProfile(),
    db.select({ key: styleWeights.key, value: styleWeights.value }).from(styleWeights),
    loggedWears(),
    listDismissals(),
    db.select().from(styleReferences),
    tasteState().catch((): TasteState | null => null),
    activeScopedRules(),
  ]);
  const usableRefs = refs.filter((r) => effectiveSignature(r));
  const chosen = req.inspiredBy ? usableRefs.find((r) => r.id === req.inspiredBy) : undefined;
  const chosenSig = chosen ? effectiveSignature(chosen) : null;
  const reading = await homeWeather(profile, now);
  const summary = reading.snapshot ? summarize(reading.snapshot, now) : null;
  const items = rows.map(toEngineItem);
  const body = toBodyMeasurements(profile);

  const result = solve({
    // Enough varied looks for a few pages of "Other looks" (the page shows six at a time).
    limit: OUTFIT_LIMIT,
    items,
    occasion: req.occasion,
    weather: summary,
    ignoreWeather: req.ignoreWeather,
    body,
    proof: buildProofIndex(logs),
    weights: resolveWeights(weightRows),
    scopedRules,
    locks: req.locks,
    now,
    taste: taste && taste.strength > 0 ? { model: taste.model, strength: taste.strength } : null,
    // A muted reference still steers when picked explicitly, at normal strength.
    inspiration: chosen && chosenSig ? { signature: chosenSig, weight: chosen.weight || 1, label: chosen.label } : null,
  });

  // Ghost cards: empty core slots, plus a layer when the evening cools and none is owned.
  const ghostSlots: Slot[] = [...result.missingSlots];
  const coolEvening = summary && !req.ignoreWeather && (summary.dayFeelsC < 18 || summary.dayToEveningDelta >= EVENING_COOLS);
  if (coolEvening && !result.candidates.layer?.length) ghostSlots.push("layer");
  const ghosts = ghostSlots.length ? ghostsFor(items, req.occasion, ghostSlots, new Set(dismissals.map((d) => d.key))) : [];

  const byId = new Map(items.map((i) => [i.id, i]));
  const candidates: Partial<Record<Slot, PieceView[]>> = {};
  for (const [slot, ids] of Object.entries(result.candidates) as [Slot, string[]][]) {
    candidates[slot] = ids.map((id) => piece(byId.get(id)!));
  }

  return {
    outfits: [...result.outfits.map((o) => view(o, false)), ...(result.stretch ? [view(result.stretch, true)] : [])],
    missingSlots: result.missingSlots,
    ghosts,
    candidates,
    weather: { status: reading.status, fetchedAt: reading.fetchedAt, locationLabel: reading.locationLabel, summary },
    hasProfile: body !== null,
    logCount: logs.length,
    itemCount: items.length,
    inspirations: usableRefs
      .sort((a, b) => b.weight - a.weight || b.createdAt.getTime() - a.createdAt.getTime())
      .map((r) => ({ id: r.id, label: r.label, imagePath: r.imagePath, weight: r.weight })),
    inspiredBy: chosen ? chosen.id : null,
    taste: { count: taste?.count ?? 0, strength: taste?.strength ?? 0 },
  };
}
