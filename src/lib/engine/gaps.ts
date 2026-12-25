// Deterministic wardrobe gap analysis: how many real looks the closet makes, which pieces are
// orphaned (in no look at all) and what a virtual staple would unlock if it were added.
import { OCCASION_BANDS, OCCASION_LABELS, type OccasionBand } from "@/lib/wardrobe/taxonomy";
import type { Slot } from "@/lib/wear/vocab";
import { colorHarmony, isNeutral, type Lab } from "./color";
import { formality, maxStatementPieces, pairingPenalty, pairingRejection, slotBlockedReason, STATEMENT_WEIGHTS } from "./slots";
import type { Staple } from "./staples";
import type { EngineItem } from "./types";
import { rainSensitiveShoe } from "./weather";

/** Colour harmony below this reads as a clash, so the look doesn't count. */
export const COLOR_OK = 0.5;
/** CIE76 distance under which two same-category pieces count as "the same colour". */
export const SIMILAR_DELTA_E = 15;
const EVERYDAY: OccasionBand[] = ["daily_errand", "casual_hangout"];
const ALWAYS_FUNCTIONAL = new Set<OccasionBand>(["daily_errand", "casual_hangout", "work_smart"]);

export type CoreSlot = "top" | "bottom" | "shoes";
export type FailCause = "no_partner" | "pairing" | "statement" | "formality" | "colour";

export interface Orphan {
  id: string;
  name: string;
  slot: Slot;
  cause: FailCause;
  reason: string;
}

export interface Coverage {
  /** Distinct top + bottom + shoes outfits that work for at least one occasion. */
  totalLooks: number;
  looks: Record<OccasionBand, number>;
  /** Looks that survive a downpour: rain-safe shoes and no trailing palazzo. */
  rainReadyLooks: Record<OccasionBand, number>;
  slotCounts: Record<OccasionBand, Record<CoreSlot | "layer" | "drape", number>>;
  palette: { neutral: number; accent: number };
  /** Looks each piece is part of; for layers and dupattas, the looks they can finish. */
  usage: Record<string, number>;
  orphans: Orphan[];
  /** Pieces with no occasion set: they're counted for every occasion. */
  untagged: number;
}

export function usableFor(item: EngineItem, occasion: OccasionBand): boolean {
  if (!item.slot || item.wearTestStatus === "archived") return false;
  return item.occasionBands.length === 0 || item.occasionBands.includes(occasion);
}

const dominant = (i: EngineItem): Lab | null => i.colors.find((c) => c.role === "dominant")?.lab ?? i.colors[0]?.lab ?? null;
const statements = (...xs: (EngineItem | undefined)[]) => xs.filter((x) => x?.visualWeight && STATEMENT_WEIGHTS.has(x.visualWeight)).length;

/** Shared caches so repeated checks of the same pair stay cheap. */
class Checker {
  private colour = new Map<string, number>();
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
    if (statements(top, bottom) > maxStatementPieces(occasion)) return "statement";
    if (pairingRejection({ top, bottom })) return "pairing";
    if (this.harmony([["top", top], ["bottom", bottom]]) < COLOR_OK) return "colour";
    return null;
  }
  /** Why the shoes fail with an already-valid pair, or null. */
  shoes(top: EngineItem, bottom: EngineItem, shoes: EngineItem, occasion: OccasionBand): FailCause | null {
    if (statements(top, bottom, shoes) > maxStatementPieces(occasion)) return "statement";
    if (pairingPenalty({ top, bottom, shoes })) return "formality";
    return null;
  }
  /** Can this layer or dupatta finish the look? */
  finishes(extra: EngineItem, top: EngineItem, bottom: EngineItem, occasion: OccasionBand): boolean {
    const slot = extra.slot!;
    if (slotBlockedReason(slot, { topCategory: top.category, shoeSubCategory: null, occasion })) return false;
    if (statements(top, bottom, extra) > maxStatementPieces(occasion)) return false;
    return this.harmony([["top", top], ["bottom", bottom], [slot, extra]]) >= COLOR_OK;
  }
}

const rainSafe = (bottom: EngineItem, shoes: EngineItem) => !rainSensitiveShoe(shoes) && bottom.subCategory !== "palazzo";
const zeroes = () => Object.fromEntries(OCCASION_BANDS.map((o) => [o, 0])) as Record<OccasionBand, number>;

interface Bundle {
  checker: Checker;
  /** Valid (top, bottom) pairs per occasion with the shoes that complete them. */
  pairs: Map<OccasionBand, { top: EngineItem; bottom: EngineItem; shoes: EngineItem[] }[]>;
}

function bySlot(items: EngineItem[], occasion: OccasionBand, slot: Slot) {
  return items.filter((i) => i.slot === slot && usableFor(i, occasion));
}

function enumerate(items: EngineItem[], checker: Checker): Bundle {
  const pairs = new Map<OccasionBand, { top: EngineItem; bottom: EngineItem; shoes: EngineItem[] }[]>();
  for (const occasion of OCCASION_BANDS) {
    const list: { top: EngineItem; bottom: EngineItem; shoes: EngineItem[] }[] = [];
    const shoes = bySlot(items, occasion, "shoes");
    for (const top of bySlot(items, occasion, "top")) {
      for (const bottom of bySlot(items, occasion, "bottom")) {
        if (checker.pair(top, bottom, occasion)) continue;
        const ok = shoes.filter((s) => !checker.shoes(top, bottom, s, occasion));
        if (ok.length) list.push({ top, bottom, shoes: ok });
      }
    }
    pairs.set(occasion, list);
  }
  return { checker, pairs };
}

export function analyzeCoverage(allItems: EngineItem[]): Coverage {
  const items = allItems.filter((i) => i.slot && i.wearTestStatus !== "archived");
  const checker = new Checker();
  return coverageFrom(items, checker, enumerate(items, checker).pairs);
}

function coverageFrom(items: EngineItem[], checker: Checker, pairs: Bundle["pairs"]): Coverage {
  const looks = zeroes();
  const rainReadyLooks = zeroes();
  const distinct = new Set<string>();
  const usageSets = new Map<string, Set<string>>();
  const addUse = (id: string, key: string) => {
    let s = usageSets.get(id);
    if (!s) usageSets.set(id, (s = new Set()));
    s.add(key);
  };

  for (const [occasion, list] of pairs) {
    for (const { top, bottom, shoes } of list) {
      looks[occasion] += shoes.length;
      for (const s of shoes) {
        const key = `${top.id}|${bottom.id}|${s.id}`;
        distinct.add(key);
        addUse(top.id, key);
        addUse(bottom.id, key);
        addUse(s.id, key);
        if (rainSafe(bottom, s)) rainReadyLooks[occasion]++;
      }
    }
  }
  // Layers and dupattas: the looks they can finish.
  for (const extra of items.filter((i) => i.slot === "layer" || i.slot === "drape")) {
    for (const [occasion, list] of pairs) {
      if (!usableFor(extra, occasion)) continue;
      for (const { top, bottom, shoes } of list) {
        if (!checker.finishes(extra, top, bottom, occasion)) continue;
        for (const s of shoes) addUse(extra.id, `${top.id}|${bottom.id}|${s.id}`);
      }
    }
  }

  const usage: Record<string, number> = {};
  for (const i of items) usage[i.id] = usageSets.get(i.id)?.size ?? 0;

  const slotCounts = Object.fromEntries(
    OCCASION_BANDS.map((o) => [
      o,
      Object.fromEntries((["top", "bottom", "shoes", "layer", "drape"] as const).map((s) => [s, bySlot(items, o, s).length])),
    ]),
  ) as Coverage["slotCounts"];

  let neutral = 0;
  let accent = 0;
  for (const i of items) {
    if (i.slot !== "top" && i.slot !== "bottom" && i.slot !== "layer") continue;
    const lab = dominant(i);
    if (!lab) continue;
    if (isNeutral(lab)) neutral++;
    else accent++;
  }

  const orphans = items
    .filter((i) => (["top", "bottom", "shoes", "layer", "drape"] as Slot[]).includes(i.slot!) && usage[i.id] === 0)
    .map((i) => explainOrphan(i, items, checker, pairs))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    totalLooks: distinct.size,
    looks,
    rainReadyLooks,
    slotCounts,
    palette: { neutral, accent },
    usage,
    orphans,
    untagged: items.filter((i) => i.occasionBands.length === 0).length,
  };
}

const CAUSE_TEXT: Record<Exclude<FailCause, "no_partner" | "pairing">, string> = {
  statement: "Every pairing ends up with too many statement pieces; it needs plainer partners",
  formality: "The shoes you have are too dressy or too casual for it",
  colour: "It clashes with every possible partner; a neutral would give it a home",
};

function explainOrphan(item: EngineItem, items: EngineItem[], checker: Checker, pairs: Bundle["pairs"]): Orphan {
  const base = { id: item.id, name: item.name, slot: item.slot! };
  const occasions = OCCASION_BANDS.filter((o) => usableFor(item, o));
  const named = occasions.map((o) => OCCASION_LABELS[o].toLowerCase()).join(", ");

  if (item.slot === "layer" || item.slot === "drape") {
    const anyLook = occasions.some((o) => (pairs.get(o)?.length ?? 0) > 0);
    if (!anyLook) return { ...base, cause: "no_partner", reason: `There are no complete looks for ${named} to wear it over` };
    if (item.slot === "drape" && !occasions.some((o) => pairs.get(o)?.some((p) => p.top.category === "kurta"))) {
      return { ...base, cause: "pairing", reason: "A dupatta needs a kurta look for the same occasion" };
    }
    return { ...base, cause: "colour", reason: CAUSE_TEXT.colour };
  }

  const counts = new Map<FailCause, number>();
  const bump = (c: FailCause) => counts.set(c, (counts.get(c) ?? 0) + 1);
  let pairingText: string | null = null;
  const missing = new Set<Slot>();

  for (const o of occasions) {
    const tops = item.slot === "top" ? [item] : bySlot(items, o, "top");
    const bottoms = item.slot === "bottom" ? [item] : bySlot(items, o, "bottom");
    const shoes = item.slot === "shoes" ? [item] : bySlot(items, o, "shoes");
    if (!tops.length) missing.add("top");
    if (!bottoms.length) missing.add("bottom");
    if (!shoes.length) missing.add("shoes");
    for (const t of tops) {
      for (const b of bottoms) {
        const pc = checker.pair(t, b, o);
        if (pc) {
          bump(pc);
          if (pc === "pairing") pairingText ??= pairingRejection({ top: t, bottom: b });
          continue;
        }
        for (const s of shoes) {
          const sc = checker.shoes(t, b, s, o);
          if (sc) bump(sc);
        }
      }
    }
  }
  if (!counts.size) {
    const what = [...missing].map((s) => (s === "shoes" ? "shoes" : `a ${s}`)).join(" or ");
    return {
      ...base,
      cause: "no_partner",
      reason: occasions.length ? `Nothing to wear it with: no ${what || "partner"} tagged for ${named}` : "It isn't tagged for any occasion",
    };
  }
  const [cause] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
  if (cause === "pairing") return { ...base, cause, reason: pairingText ?? "It doesn't pair with what you have" };
  return { ...base, cause, reason: CAUSE_TEXT[cause as keyof typeof CAUSE_TEXT] };
}

/* ------------------------------------------------------------------ */
/* Gaps                                                                */
/* ------------------------------------------------------------------ */

export interface Gap {
  key: string;
  kind: "occasion" | "rain" | "layer" | "variety" | "palette";
  occasion?: OccasionBand;
  /** Functional gaps stop you dressing for real life; the rest are nice-to-haves. */
  functional: boolean;
  text: string;
}

const LOW_VARIETY = 4;

export function findGaps(items: EngineItem[], c: Coverage): Gap[] {
  const gaps: Gap[] = [];
  for (const o of OCCASION_BANDS) {
    const tagged = items.some((i) => i.occasionBands.includes(o));
    const label = OCCASION_LABELS[o].toLowerCase();
    if (c.looks[o] === 0) {
      const empty = (["top", "bottom", "shoes"] as const).filter((s) => c.slotCounts[o][s] === 0);
      const detail = empty.length ? `: no ${empty.map((s) => (s === "shoes" ? "shoes" : `${s}s`)).join(" or ")} for it` : "";
      gaps.push({
        key: `occasion:${o}`,
        kind: "occasion",
        occasion: o,
        functional: ALWAYS_FUNCTIONAL.has(o) || tagged,
        text: `No complete look for ${label}${detail}`,
      });
    } else if (c.looks[o] < LOW_VARIETY) {
      gaps.push({
        key: `variety:${o}`,
        kind: "variety",
        occasion: o,
        functional: false,
        text: `Only ${c.looks[o]} look${c.looks[o] === 1 ? "" : "s"} for ${label}`,
      });
    }
  }
  const everydayLooks = EVERYDAY.reduce((n, o) => n + c.looks[o], 0);
  const everydayRain = EVERYDAY.reduce((n, o) => n + c.rainReadyLooks[o], 0);
  if (everydayLooks > 0 && everydayRain === 0) {
    gaps.push({ key: "rain", kind: "rain", functional: true, text: "No monsoon-proof everyday look: every pair of everyday shoes would suffer in rain" });
  }
  if (!items.some((i) => i.slot === "layer" && i.wearTestStatus !== "archived")) {
    gaps.push({ key: "layer", kind: "layer", functional: true, text: "No layer for cool evenings or cold AC offices" });
  }
  const { neutral, accent } = c.palette;
  if (neutral + accent >= 4) {
    if (accent === 0) gaps.push({ key: "palette:accent", kind: "palette", functional: false, text: "All neutrals: one colour accent would add life" });
    else if (neutral / (neutral + accent) < 0.4) {
      gaps.push({ key: "palette:neutral", kind: "palette", functional: false, text: "Few neutral anchors: colourful pieces have little to pair with" });
    }
  }
  return gaps;
}

/* ------------------------------------------------------------------ */
/* Staple simulation                                                   */
/* ------------------------------------------------------------------ */

export interface StapleImpact {
  staple: Staple;
  /** New distinct looks the staple is part of. */
  newLooks: number;
  newLooksByOccasion: Record<OccasionBand, number>;
  /** For layers and dupattas: looks it can finish. */
  finishes: number;
  /** Orphaned pieces that would finally be in a look. */
  rescued: string[];
  /** Owned pieces it would be worn with. */
  partners: number;
  /** Gap keys this staple closes. */
  closes: string[];
  /** Owned piece it duplicates (same kind and colour), if any. */
  duplicateOf: string | null;
}

const isDenim = (i: EngineItem) => /\b(denim|jeans?)\b/i.test(`${i.fabricPrimary ?? ""} ${i.subCategory ?? ""} ${i.name}`);
const deltaE = (a: Lab, b: Lab) => Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);

export function similarOwned(items: EngineItem[], candidate: EngineItem): EngineItem | null {
  const lab = dominant(candidate);
  if (!lab) return null;
  for (const i of items) {
    if (i.wearTestStatus === "archived" || i.category !== candidate.category) continue;
    // Unknown type on either side isn't evidence of a difference.
    if (candidate.subCategory && i.subCategory && i.subCategory !== candidate.subCategory) continue;
    if (candidate.category === "shoes" && formality(i) !== formality(candidate)) continue;
    if (isDenim(i) !== isDenim(candidate)) continue;
    const other = dominant(i);
    if (other && deltaE(lab, other) < SIMILAR_DELTA_E) return i;
  }
  return null;
}

export interface GapContext {
  items: EngineItem[];
  coverage: Coverage;
  gaps: Gap[];
  checker: Checker;
  pairs: Bundle["pairs"];
}

export function gapContext(allItems: EngineItem[]): GapContext {
  const items = allItems.filter((i) => i.slot && i.wearTestStatus !== "archived");
  const checker = new Checker();
  const { pairs } = enumerate(items, checker);
  const coverage = coverageFrom(items, checker, pairs);
  return { items, coverage, gaps: findGaps(items, coverage), checker, pairs };
}

/** Looks a hypothetical piece would be part of, given the rest of the closet. */
export function looksWith(piece: EngineItem, ctx: Pick<GapContext, "items" | "checker" | "pairs">) {
  const { items, checker, pairs } = ctx;
  const byOccasion = zeroes();
  const partners = new Set<string>();
  let rainReady = 0;
  let total = 0;
  const seen = new Set<string>();
  for (const o of OCCASION_BANDS) {
    if (!usableFor(piece, o)) continue;
    if (piece.slot === "layer" || piece.slot === "drape") {
      for (const { top, bottom, shoes } of pairs.get(o) ?? []) {
        if (!checker.finishes(piece, top, bottom, o)) continue;
        partners.add(top.id);
        partners.add(bottom.id);
        for (const s of shoes) {
          const key = `${top.id}|${bottom.id}|${s.id}`;
          if (!seen.has(key)) {
            seen.add(key);
            total++;
          }
          byOccasion[o]++;
        }
      }
      continue;
    }
    const others = items.filter((i) => i.id !== piece.id);
    const tops = piece.slot === "top" ? [piece] : bySlot(others, o, "top");
    const bottoms = piece.slot === "bottom" ? [piece] : bySlot(others, o, "bottom");
    const shoes = piece.slot === "shoes" ? [piece] : bySlot(others, o, "shoes");
    for (const t of tops) {
      for (const b of bottoms) {
        if (checker.pair(t, b, o)) continue;
        for (const s of shoes) {
          if (checker.shoes(t, b, s, o)) continue;
          const key = `${t.id}|${b.id}|${s.id}`;
          byOccasion[o]++;
          if (!seen.has(key)) {
            seen.add(key);
            total++;
            if (rainSafe(b, s)) rainReady++;
          }
          for (const p of [t, b, s]) if (p.id !== piece.id) partners.add(p.id);
        }
      }
    }
  }
  return { total, byOccasion, partners, rainReady };
}

export function evaluateStaple(staple: Staple, ctx: GapContext): StapleImpact {
  const w = looksWith(staple, ctx);
  const core = staple.slot === "top" || staple.slot === "bottom" || staple.slot === "shoes";
  const orphanIds = new Set(ctx.coverage.orphans.map((o) => o.id));
  const rescued = core ? [...w.partners].filter((id) => orphanIds.has(id)).sort() : [];

  const closes: string[] = [];
  for (const g of ctx.gaps) {
    if (g.kind === "occasion" && g.occasion && core && w.byOccasion[g.occasion] > 0) closes.push(g.key);
    if (g.kind === "rain" && core && w.rainReady > 0 && EVERYDAY.some((o) => w.byOccasion[o] > 0)) closes.push(g.key);
    if (g.kind === "layer" && staple.slot === "layer" && w.total > 0) closes.push(g.key);
    if (g.kind === "variety" && g.occasion && core && w.byOccasion[g.occasion] >= LOW_VARIETY - ctx.coverage.looks[g.occasion]) closes.push(g.key);
  }
  return {
    staple,
    newLooks: core ? w.total : 0,
    newLooksByOccasion: core ? w.byOccasion : zeroes(),
    finishes: core ? 0 : w.total,
    rescued,
    partners: w.partners.size,
    closes,
    duplicateOf: similarOwned(ctx.items, staple)?.id ?? null,
  };
}
