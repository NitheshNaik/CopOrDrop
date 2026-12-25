// Slot-based outfit generator. Hard rules reject; everything else is a weighted soft score.
// Deterministic: same inputs → same ranked outfits (ties broken by item id).
//
// The score is outfit *quality* (colour, weather, fit, wear history, taste, reference). Rotation
// (how recently pieces were worn) is not quality: it only nudges the order of the list, so a
// favourite worn yesterday keeps its score and simply sits lower today.
import type { OccasionBand } from "@/lib/wardrobe/taxonomy";
import { SLOT_LABELS, type Slot, type StyleWeightKey } from "@/lib/wear/vocab";
import { FIT_FEEDBACK_LABELS } from "@/lib/wear/vocab";
import { colorHarmony } from "./color";
import { easeChecks, fitScore, trustedFit, verticalBalance } from "./proportions";
import { outfitProof, pairKey, type ProofIndex } from "./proof-of-wear";
import { LookChecker, usableFor } from "./look";
import { maxStatementPieces, pairingBonus, pairingPenalty, pairingRejection, slotBlockedReason, STATEMENT_WEIGHTS } from "./slots";
import type { BodyMeasurements, EngineItem } from "./types";
import { itemWeatherScore, rainSensitiveShoe, RAIN_LIKELY, type WeatherNote, type WeatherSummary } from "./weather";
import { signatureSimilarity, type StyleSignature } from "./signature";
import { piecesFromItems, styleFeatures } from "./style-features";
import { tasteReason, tasteScore, type TasteModel } from "./taste";
import { DEFAULT_WEIGHTS, weightsFor, type ScopedRule, type Weights } from "./weights";

export interface SolveInput {
  items: EngineItem[];
  occasion: OccasionBand;
  weather: WeatherSummary | null;
  ignoreWeather: boolean;
  body: BodyMeasurements | null;
  proof: ProofIndex;
  weights: Weights;
  /** Promoted council rules: each changes a weight only for looks in its scope. */
  scopedRules?: readonly ScopedRule[];
  /** Item id = use exactly this piece; null = keep the slot empty. */
  locks?: Partial<Record<Slot, string | null>>;
  now: Date;
  limit?: number;
  /** Learned taste and how much it may count (0–1, grows with swipes). */
  taste?: { model: TasteModel; strength: number } | null;
  /** "Inspired by" a pinned reference; weight 0 (muted) – 1.5 (favourite). */
  inspiration?: { signature: StyleSignature; weight: number; label: string } | null;
}

/** Pieces the weather strongly penalises or that fit badly: taste and inspiration may not promote them. */
export const GUARD_WEATHER = -0.5;
export const GUARD_FIT = 0.4;
export const MAX_REFERENCE_WEIGHT = 1.5;

export interface Reason {
  kind: StyleWeightKey | "rule";
  tone: "plus" | "minus" | "info";
  text: string;
}

export interface ScoredOutfit {
  key: string;
  pieces: Partial<Record<Slot, EngineItem>>;
  /** 0–100. */
  score: number;
  breakdown: Record<StyleWeightKey, number | null>;
  reasons: Reason[];
  flags: string[];
  untried: boolean;
  /** Order nudge from rotation, in score points (not part of the score). */
  rotation: number;
}

export interface SolveResult {
  outfits: ScoredOutfit[];
  /** Best well-scoring combination never worn before, if not already listed. */
  stretch: ScoredOutfit | null;
  /** Core slots with nothing suitable for this occasion. */
  missingSlots: Slot[];
  /** Eligible piece ids per slot, best first: drives the swap control. */
  candidates: Partial<Record<Slot, string[]>>;
}

const CORE: Slot[] = ["top", "bottom", "shoes"];
/** Tops and bottoms considered for pairing: generous, because colour is judged on pairs, not pieces. */
const PAIR_PIECE_K = 60;
/** Best top + bottom pairs (by colour and piece quality) carried into the shoe search. */
const PAIR_K = 60;
const CORE_K = 12;
const OPTIONAL_K = 4;
const KEEP_CORES = 40;
const FESTIVE = new Set<OccasionBand>(["festive_day", "wedding_evening"]);
const LAYER_OCCASIONS = new Set<OccasionBand>(["work_smart", "festive_day", "wedding_evening"]);
const DAY_MS = 86_400_000;
/** Rotation shifts the order by at most ± this many points at the default rotation weight. */
export const ROTATION_POINTS = 4;

interface Unary {
  item: EngineItem;
  weather: number | null;
  weatherNotes: WeatherNote[];
  fit: number | null;
  fitNotes: Reason[];
  freshness: number;
  freshNote: Reason | null;
  rank: number;
}

/** Slots whose fabric weight decides how they wear in heat or cold. */
const FABRIC_SLOTS = new Set<Slot>(["top", "bottom", "layer", "drape"]);

function listNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function daysSince(iso: string | null, now: Date): number | null {
  return iso ? Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS) : null;
}

function unaryFor(item: EngineItem, input: SolveInput): Unary {
  const useWeather = input.weather && !input.ignoreWeather;
  const w = useWeather ? itemWeatherScore(item, input.weather!) : null;

  const fitNotes: Reason[] = [];
  let fit: number | null = null;
  if (input.body) {
    const checks = easeChecks(item, input.body);
    fit = trustedFit(fitScore(checks), item.fitConfidence);
    for (const c of checks) {
      if (c.status !== "ok") {
        fitNotes.push({
          kind: "fit",
          tone: "minus",
          text: `${item.name}: ${c.dim} is ${c.status} for your ${input.body.fitPreference} preference (${signed(c.ease)} cm ease)`,
        });
      }
    }
    const ok = checks.find((c) => c.status === "ok" && (c.dim === "chest" || c.dim === "seat"));
    if (ok) {
      fitNotes.push({
        kind: "fit",
        tone: "plus",
        text: `${item.name}: ${signed(ok.ease)} cm ${ok.dim} ease suits your ${input.body.fitPreference} preference`,
      });
    }
  }
  const feedback = input.proof.latestFeedback.get(item.id);
  if (feedback && feedback !== "just_right") {
    fit = Math.min(fit ?? 0.7, 0.4);
    fitNotes.push({ kind: "fit", tone: "minus", text: `Last time you said ${item.name} was ${FIT_FEEDBACK_LABELS[feedback].toLowerCase()}` });
  }

  const days = daysSince(item.lastWornAt, input.now);
  let freshness = days === null ? 0.8 : days < 1 ? 0 : Math.min(1, days / 7);
  let freshNote: Reason | null = null;
  if (item.wearTestStatus === "trial_30d") {
    freshness = Math.min(1, freshness + 0.15);
    freshNote = { kind: "freshness", tone: "plus", text: `${item.name} is on its 30-day trial: wearing it helps decide` };
  } else if (days === null) {
    freshNote = { kind: "freshness", tone: "plus", text: `First outing for ${item.name}` };
  } else if (days >= 14) {
    freshNote = { kind: "freshness", tone: "plus", text: `${item.name} hasn't been out in ${days} days` };
  } else if (days < 2) {
    freshNote = { kind: "freshness", tone: "minus", text: `${item.name} was worn ${days === 0 ? "today" : "yesterday"}` };
  }

  // Quality only; rotation breaks ties (see byRank).
  const parts: [number, number][] = [];
  if (w) parts.push([input.weights.weather, (w.score + 1) / 2]);
  if (fit !== null) parts.push([input.weights.fit, fit]);
  const den = parts.reduce((s, [wt]) => s + wt, 0);
  const rank = den ? parts.reduce((s, [wt, v]) => s + wt * v, 0) / den : 0.5;

  return { item, weather: w?.score ?? null, weatherNotes: w?.notes ?? [], fit, fitNotes, freshness, freshNote, rank };
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const byRank = (a: Unary, b: Unary) => b.rank - a.rank || b.freshness - a.freshness || a.item.id.localeCompare(b.item.id);

function statementCount(pieces: (EngineItem | null | undefined)[]): number {
  return pieces.filter((p) => p?.visualWeight && STATEMENT_WEIGHTS.has(p.visualWeight)).length;
}

/** Order nudge in points: + for pieces rested a week, − for pieces worn today. */
function rotationNudge(outfit: ScoredOutfit, weights: Weights): number {
  const f = outfit.breakdown.freshness;
  if (f === null) return 0;
  const scale = DEFAULT_WEIGHTS.freshness ? weights.freshness / DEFAULT_WEIGHTS.freshness : 0;
  return Math.round(ROTATION_POINTS * scale * (f - 0.5) * 2 * 10) / 10;
}

export function solve(input: SolveInput): SolveResult {
  const limit = input.limit ?? 5;
  const locks = input.locks ?? {};
  const unary = new Map<string, Unary>();
  const bySlot = new Map<Slot, Unary[]>();

  for (const item of input.items) {
    const lockedHere = item.slot && locks[item.slot] === item.id;
    if (!lockedHere && !usableFor(item, input.occasion)) continue;
    if (!item.slot) continue;
    const u = unaryFor(item, input);
    unary.set(item.id, u);
    bySlot.set(item.slot, [...(bySlot.get(item.slot) ?? []), u]);
  }
  for (const list of bySlot.values()) list.sort(byRank);

  const candidates: Partial<Record<Slot, string[]>> = {};
  for (const [slot, list] of bySlot) candidates[slot] = list.map((u) => u.item.id);

  /** Options for a slot: the locked piece, an empty slot, or the top-K candidates. */
  const options = (slot: Slot, k: number): (Unary | null)[] => {
    if (slot in locks) {
      const id = locks[slot];
      return [id ? (unary.get(id) ?? null) : null];
    }
    const list = (bySlot.get(slot) ?? []).slice(0, k);
    return list.length ? list : [null];
  };

  const missingSlots = CORE.filter((s) => !(s in locks) && !bySlot.get(s)?.length);
  const maxStatements = maxStatementPieces(input.occasion);

  // 1. Core combinations. Pairs first: every top × bottom is judged on colour as well as piece
  //    quality, so a perfect colour match isn't cut just because its pieces ranked low alone.
  //    Then the best pairs meet the shoes. Looks that break a hard look rule (look.ts, the same
  //    rules the gap counts use) are only used when nothing valid exists.
  const checker = new LookChecker();
  type Core = { top: Unary | null; bottom: Unary | null; shoes: Unary | null; partial: number; valid: boolean };
  type Pair = { top: Unary | null; bottom: Unary | null; quick: number };
  const pairs: Pair[] = [];
  for (const top of options("top", PAIR_PIECE_K)) {
    for (const bottom of options("bottom", PAIR_PIECE_K)) {
      if (statementCount([top?.item, bottom?.item]) > maxStatements) continue;
      if (pairingRejection({ top: top?.item, bottom: bottom?.item })) continue;
      const colour =
        top && bottom
          ? checker.harmony([
              ["top", top.item],
              ["bottom", bottom.item],
            ])
          : 0.5;
      const pieceRank = ((top?.rank ?? 0.5) + (bottom?.rank ?? 0.5)) / 2;
      pairs.push({ top, bottom, quick: 0.5 * colour + 0.5 * pieceRank });
    }
  }
  pairs.sort((a, b) => b.quick - a.quick || pairKeyOf(a).localeCompare(pairKeyOf(b)));
  const cores: Core[] = [];
  for (const { top, bottom } of pairs.slice(0, PAIR_K)) {
    for (const shoes of options("shoes", CORE_K)) {
      if (statementCount([top?.item, bottom?.item, shoes?.item]) > maxStatements) continue;
      const pieces = { top: top?.item, bottom: bottom?.item, shoes: shoes?.item };
      const valid = checker.look(top?.item, bottom?.item, shoes?.item, input.occasion) === null;
      cores.push({ top, bottom, shoes, partial: scoreOutfit(pieces, input, unary).score, valid });
    }
  }
  const anyValid = cores.some((c) => c.valid);
  const usable = anyValid ? cores.filter((c) => c.valid) : cores;
  usable.sort((a, b) => b.partial - a.partial || keyOf(a).localeCompare(keyOf(b)));

  // 2. Extend each kept core with optional slots, choosing what improves the score.
  const full: ScoredOutfit[] = [];
  for (const core of usable.slice(0, KEEP_CORES)) {
    let pieces: Partial<Record<Slot, EngineItem>> = compact({ top: core.top?.item, bottom: core.bottom?.item, shoes: core.shoes?.item });
    const ctx = () => ({
      topCategory: pieces.top?.category ?? null,
      shoeSubCategory: pieces.shoes?.subCategory ?? null,
      occasion: input.occasion,
    });
    for (const slot of ["layer", "drape", "socks", "hat"] as Slot[]) {
      if (slotBlockedReason(slot, ctx()) && !(slot in locks && locks[slot])) continue;
      if (!(slot in locks) && !wantsOptional(slot, input)) continue;
      // Locked pieces are always used; a layer is used when the weather calls for one;
      // any other optional piece must earn its place by raising the score.
      const required = slot in locks || (slot === "layer" && weatherNeedsLayer(input));
      let best = required ? null : scoreOutfit(pieces, input, unary);
      let choice: EngineItem | null = null;
      for (const opt of options(slot, OPTIONAL_K)) {
        if (!opt) continue;
        const trial = { ...pieces, [slot]: opt.item };
        if (statementCount(Object.values(trial)) > maxStatements) continue;
        const s = scoreOutfit(trial, input, unary);
        if (best === null || s.score > best.score + (required ? 0 : 0.5)) {
          best = s;
          choice = opt.item;
        }
      }
      if (choice) pieces = { ...pieces, [slot]: choice };
    }
    const scored = scoreOutfit(pieces, input, unary);
    if (!core.valid) scored.flags.push("Nothing you own makes a look that passes every rule here; this is the closest");
    full.push(scored);
  }

  // 3. Pick a varied top list: penalise repeating the same top or bottom; rotation nudges the order.
  for (const o of full) o.rotation = rotationNudge(o, input.weights);
  const order = (o: ScoredOutfit) => o.score + o.rotation;
  const pool = [...full].sort((a, b) => order(b) - order(a) || a.key.localeCompare(b.key));
  const picked: ScoredOutfit[] = [];
  const used = new Map<string, number>();
  while (picked.length < limit && pool.length) {
    let bestIdx = 0;
    let bestVal = -Infinity;
    pool.forEach((o, i) => {
      const repeats = (["top", "bottom"] as Slot[]).reduce((n, s) => n + (used.get(o.pieces[s]?.id ?? "") ?? 0), 0);
      const shoeRepeats = used.get(o.pieces.shoes?.id ?? "") ?? 0;
      const val = order(o) - 6 * repeats - 2 * shoeRepeats;
      if (val > bestVal) {
        bestVal = val;
        bestIdx = i;
      }
    });
    const [o] = pool.splice(bestIdx, 1);
    picked.push(o!);
    for (const s of ["top", "bottom", "shoes"] as Slot[]) {
      const id = o!.pieces[s]?.id;
      if (id) used.set(id, (used.get(id) ?? 0) + 1);
    }
  }

  picked.sort((a, b) => order(b) - order(a) || a.key.localeCompare(b.key));
  const bestScore = picked[0]?.score ?? 0;
  // "Untried" only means something once there is wear history to compare against.
  const stretch = input.proof.logCount > 0 ? (pool.find((o) => o.untried && o.score >= bestScore * 0.8 && !picked.some((p) => p.key === o.key)) ?? null) : null;

  return { outfits: picked, stretch, missingSlots, candidates };
}

function weatherNeedsLayer(input: SolveInput): boolean {
  const w = input.weather && !input.ignoreWeather ? input.weather : null;
  return w !== null && (w.dayFeelsC < 18 || w.dayToEveningDelta >= 6);
}

function wantsOptional(slot: Slot, input: SolveInput): boolean {
  const w = input.weather && !input.ignoreWeather ? input.weather : null;
  switch (slot) {
    case "layer":
      return LAYER_OCCASIONS.has(input.occasion) || (w !== null && (w.dayFeelsC < 18 || w.dayToEveningDelta >= 6));
    case "drape":
      return FESTIVE.has(input.occasion);
    case "socks":
      return true;
    case "hat":
      return w !== null && w.dayFeelsC >= 30 && w.precipProb < 30 && !FESTIVE.has(input.occasion);
    default:
      return false;
  }
}

function compact(p: Partial<Record<Slot, EngineItem | undefined>>): Partial<Record<Slot, EngineItem>> {
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v)) as Partial<Record<Slot, EngineItem>>;
}

const SLOT_ORDER: Slot[] = ["hat", "layer", "top", "drape", "bottom", "shoes", "socks"];

function pairKeyOf(p: { top: Unary | null; bottom: Unary | null }): string {
  return `${p.top?.item.id ?? "-"}+${p.bottom?.item.id ?? "-"}`;
}

function keyOf(p: { top: Unary | null; bottom: Unary | null; shoes: Unary | null }): string {
  return [p.top?.item.id, p.bottom?.item.id, p.shoes?.item.id].map((x) => x ?? "-").join("+");
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Score a concrete outfit; also used to re-score a fully locked (swapped) outfit. */
export function scoreOutfit(pieces: Partial<Record<Slot, EngineItem | undefined>>, input: SolveInput, unary: Map<string, Unary>): ScoredOutfit {
  const clean = compact(pieces);
  const slots = SLOT_ORDER.filter((s) => clean[s]);
  const items = slots.map((s) => clean[s]!);
  const us = items.map((i) => unary.get(i.id) ?? unaryFor(i, input));
  const reasons: Reason[] = [];
  const flags: string[] = [];

  const color = colorHarmony(
    slots.map((s) => ({ slot: s, name: clean[s]!.name, colors: clean[s]!.colors })),
    { undertone: input.body?.undertone, contrastLevel: input.body?.contrastLevel ?? null },
  );
  for (const n of color.notes) reasons.push({ kind: "color", tone: color.score >= 0.6 ? "plus" : "minus", text: n });

  const weatherVals = us.map((u) => u.weather).filter((v): v is number => v !== null);
  const weather = weatherVals.length ? (mean(weatherVals)! + 1) / 2 : null;
  for (const u of us) {
    for (const n of u.weatherNotes) {
      reasons.push({ kind: "weather", tone: n.kind === "bonus" ? "plus" : "minus", text: `${u.item.name}: ${n.text}` });
    }
  }

  const fitVals = us.map((u) => u.fit).filter((v): v is number => v !== null);
  const top = clean.top;
  const topLength = top?.measurements["length"];
  if (input.body?.heightCm && top && topLength) {
    const balance = verticalBalance(input.body.heightCm, topLength);
    fitVals.push(balance);
    if (balance >= 0.7) reasons.push({ kind: "fit", tone: "plus", text: `${top.name}'s length splits your frame in pleasing thirds` });
  }
  const fit = mean(fitVals);
  for (const u of us) reasons.push(...u.fitNotes);

  const proofR = outfitProof(
    items.map((i) => i.id),
    input.proof,
    { top: clean.top?.id, bottom: clean.bottom?.id },
  );
  if (proofR.coreWornCount > 0) {
    reasons.push({
      kind: "proof",
      tone: "plus",
      text: `You've worn ${clean.top!.name} with ${clean.bottom!.name} ${proofR.coreWornCount === 1 ? "once" : `${proofR.coreWornCount} times`}`,
    });
  } else if (proofR.rejectedBefore) {
    reasons.push({ kind: "proof", tone: "minus", text: "You've swapped pieces out of this pairing before" });
  } else if (proofR.untried && input.proof.logCount > 0) {
    reasons.push({ kind: "proof", tone: "info", text: "A combination you haven't tried yet" });
  }
  const proof = input.proof.logCount > 0 ? proofR.score : null;
  // Proof-of-wear priority: a top + bottom you've actually worn (and not swapped away) beats simulation.
  const corePair = clean.top && clean.bottom ? (input.proof.pairs.get(pairKey(clean.top.id, clean.bottom.id)) ?? 0) : 0;
  const formulaBonus = corePair > 0 ? Math.min(9, 3 * proofR.coreWornCount) : 0;

  const freshness = mean(us.map((u) => u.freshness));
  for (const u of us) if (u.freshNote) reasons.push(u.freshNote);

  const statements = items.filter((i) => i.visualWeight && STATEMENT_WEIGHTS.has(i.visualWeight));
  if (statements.length === 1) reasons.push({ kind: "rule", tone: "plus", text: `One statement piece (${statements[0]!.name}) leads; the rest supports it` });
  if (statements.length === 2) reasons.push({ kind: "rule", tone: "info", text: `Two statement pieces: festive enough to carry both` });

  const penalty = pairingPenalty({ top: clean.top, bottom: clean.bottom, shoes: clean.shoes });
  if (penalty) reasons.push({ kind: "rule", tone: "minus", text: penalty.reason });
  const bonus = pairingBonus({ top: clean.top, bottom: clean.bottom }, input.occasion);
  if (bonus) reasons.push({ kind: "rule", tone: "plus", text: bonus.reason });
  // Shoes that get ruined in likely rain are close to a hard no (still soft: weather can be ignored).
  const w = input.weather && !input.ignoreWeather ? input.weather : null;
  const rainPenalty = w && w.precipProb >= RAIN_LIKELY && clean.shoes && rainSensitiveShoe(clean.shoes) ? 8 : 0;

  for (const i of items) {
    if (i.tailoringNote) flags.push(`${i.name}: tailoring pending (${i.tailoringNote})`);
    if (i.occasionBands.length === 0) flags.push(`${i.name} has no occasions set yet`);
  }

  // Say what went unscored, so a middling bar is never a mystery ("Neutral or not scored" in Why this works).
  if (w) {
    const silent = slots.filter((sl, k) => FABRIC_SLOTS.has(sl) && clean[sl]!.weightTier === null && us[k]!.weatherNotes.length === 0);
    if (silent.length) {
      reasons.push({ kind: "weather", tone: "info", text: `Weather can't judge ${listNames(silent.map((sl) => clean[sl]!.name))}: no fabric weight set` });
    }
    const neutral = slots.filter((sl, k) => FABRIC_SLOTS.has(sl) && clean[sl]!.weightTier !== null && us[k]!.weatherNotes.length === 0);
    if (neutral.length) {
      reasons.push({
        kind: "weather",
        tone: "info",
        text: `${listNames(neutral.map((sl) => clean[sl]!.name))}: fabric weight neither helps nor hurts at ${w.dayFeelsC}°C feels-like`,
      });
    }
  }
  if (fit === null) {
    reasons.push({
      kind: "fit",
      tone: "info",
      text: input.body ? "Fit isn't scored: these pieces have no garment measurements yet" : "Fit isn't scored: add your body measurements in Profile",
    });
  }
  if (input.proof.logCount === 0) reasons.push({ kind: "proof", tone: "info", text: "No door logs yet, so wear history can't back this look" });

  // Taste and inspiration are soft nudges, never guardrail overrides: if any piece is strongly
  // wrong for the weather or fits badly, they are capped at neutral so they can't lift it.
  const guarded = us.some((u) => (u.weather !== null && u.weather <= GUARD_WEATHER) || (u.fit !== null && u.fit < GUARD_FIT));
  const capped = (v: number) => (guarded ? Math.min(v, 0.5) : v);

  let taste: number | null = null;
  const tasteStrengthNow = input.taste?.strength ?? 0;
  if (input.taste && tasteStrengthNow > 0 && items.length >= 2) {
    const feats = styleFeatures(piecesFromItems(items));
    taste = capped(tasteScore(input.taste.model, feats));
    const why = tasteReason(input.taste.model, feats);
    if (why && ((why.tone === "plus" && taste >= 0.6) || (why.tone === "minus" && taste <= 0.4))) {
      reasons.push({ kind: "taste", tone: why.tone, text: why.text });
    }
  }

  let inspiration: number | null = null;
  const inspWeight = Math.min(MAX_REFERENCE_WEIGHT, Math.max(0, input.inspiration?.weight ?? 0));
  if (input.inspiration && inspWeight > 0) {
    const match = signatureSimilarity(input.inspiration.signature, clean);
    inspiration = capped(match.score);
    const pct = Math.round(match.score * 100);
    reasons.push({
      kind: "inspiration",
      tone: match.score >= 0.6 ? "plus" : "info",
      text: `${pct}% like “${input.inspiration.label}”`,
    });
    if (guarded && match.score > 0.5) {
      reasons.push({ kind: "inspiration", tone: "info", text: "Weather or fit comes first, so the reference can't lift this look further" });
    }
  }

  const r2 = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100);
  const breakdown: Record<StyleWeightKey, number | null> = {
    color: items.length >= 2 ? color.score : null,
    weather: r2(weather),
    fit: r2(fit),
    proof,
    freshness: r2(freshness),
    taste: r2(taste),
    inspiration: r2(inspiration),
  };
  const lookWeights = weightsFor(input.weights, input.scopedRules ?? [], { occasion: input.occasion, categories: new Set(items.map((i) => i.category)) });
  const effective: Weights = {
    ...lookWeights,
    taste: lookWeights.taste * tasteStrengthNow,
    inspiration: lookWeights.inspiration * (inspWeight / MAX_REFERENCE_WEIGHT),
  };
  let num = 0;
  let den = 0;
  for (const [k, v] of Object.entries(breakdown) as [StyleWeightKey, number | null][]) {
    // Rotation is reported but isn't quality: it only nudges the order (see rotationNudge).
    if (k === "freshness" || v === null || effective[k] === 0) continue;
    num += effective[k] * v;
    den += effective[k];
  }
  const untaggedPenalty = items.filter((i) => i.occasionBands.length === 0).length * 2;
  const raw = den ? (num / den) * 100 + formulaBonus + (bonus?.points ?? 0) - untaggedPenalty - (penalty?.points ?? 0) - rainPenalty : 0;
  const score = Math.max(0, Math.min(100, Math.round(raw * 10) / 10));

  return {
    key: slots.map((s) => `${s}:${clean[s]!.id}`).join("|"),
    pieces: clean,
    score,
    breakdown,
    reasons: dedupe(reasons),
    flags,
    // A genuinely fresh combination: never worn together, and nothing in it was swapped away before.
    untried: proofR.untried && !proofR.rejectedBefore,
    rotation: 0,
  };
}

function dedupe(rs: Reason[]): Reason[] {
  const seen = new Set<string>();
  return rs.filter((r) => (seen.has(r.text) ? false : (seen.add(r.text), true)));
}

export function slotLabel(slot: Slot): string {
  return SLOT_LABELS[slot];
}
