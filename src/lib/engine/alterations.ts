// Alteration ROI: compare buying a staple, tailoring what you own and dyeing an orphan.
// Every number comes from the gap engine; costs are rough Indian price bands in INR.
import { OCCASION_LABELS } from "@/lib/wardrobe/taxonomy";
import type { Lab } from "./color";
import { converter } from "culori";
import { evaluateStaple, looksWith, type GapContext } from "./gaps";
import { easeChecks, fitScore, tailoringSuggestions, type EaseCheck, type TailoringSuggestion } from "./proportions";
import { midPrice, STAPLES, type Staple } from "./staples";
import type { BodyMeasurements, EngineItem } from "./types";

const toLab = converter("lab65");

export type OptionKind = "buy" | "tailor" | "dye";
export type Effort = "low" | "medium" | "high";

export interface InvestOption {
  /** Also the dismissal key: staple:<id>, tailor:<itemId>, dye:<itemId>. */
  key: string;
  kind: OptionKind;
  title: string;
  detail: string[];
  itemId: string | null;
  staple: Staple | null;
  costInr: [number, number];
  effort: Effort;
  newLooks: number;
  /** Looks a layer or dupatta can finish. */
  finishes: number;
  rescued: string[];
  closes: string[];
  /** Looks that get a better fit (tailoring). */
  improvedLooks: number;
  fitGain: number | null;
  value: number;
  /** Value per ₹1,000 at the middle of the price band. */
  valuePer1000: number;
  functional: boolean;
}

/** How much each outcome is worth, in "new look" units. */
export const VALUE = { look: 1, finish: 0.4, rescue: 3, functionalGap: 8, niceGap: 2, fitLook: 0.5 } as const;

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function optionValue(o: { newLooks: number; finishes: number; rescued: string[]; closes: string[]; improvedLooks: number; fitGain: number | null }, ctx: GapContext) {
  const gapValue = o.closes.reduce((v, k) => v + (ctx.gaps.find((g) => g.key === k)?.functional ? VALUE.functionalGap : VALUE.niceGap), 0);
  const fit = o.fitGain ? VALUE.fitLook * o.improvedLooks * o.fitGain + o.fitGain : 0;
  return round2(VALUE.look * o.newLooks + VALUE.finish * o.finishes + VALUE.rescue * o.rescued.length + gapValue + fit);
}

function finish(o: Omit<InvestOption, "value" | "valuePer1000" | "functional">, ctx: GapContext): InvestOption {
  const value = optionValue(o, ctx);
  return {
    ...o,
    value,
    valuePer1000: round2(value / (midPrice(o.costInr) / 1000)),
    functional: o.closes.some((k) => ctx.gaps.find((g) => g.key === k)?.functional),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const listWords = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? ""));

/* -------------------------------- Buy -------------------------------- */

export function buyOptions(ctx: GapContext, dismissed: ReadonlySet<string> = new Set()): InvestOption[] {
  const out: InvestOption[] = [];
  for (const staple of STAPLES) {
    if (dismissed.has(staple.key)) continue;
    const impact = evaluateStaple(staple, ctx);
    if (impact.duplicateOf) continue;
    if (!impact.newLooks && !impact.finishes && !impact.closes.length) continue;
    // Counts live in the badges; the detail says what changes in words.
    const detail: string[] = [];
    const closed = impact.closes.map((k) => ctx.gaps.find((x) => x.key === k)).filter((g) => g !== undefined);
    const occasions = closed.filter((g) => g.kind === "occasion" && g.occasion).map((g) => OCCASION_LABELS[g.occasion!].toLowerCase());
    if (occasions.length) detail.push(`First complete look for ${listWords(occasions)}`);
    for (const g of closed.filter((g) => g.kind !== "occasion")) detail.push(`Fixes: ${g.text.charAt(0).toLowerCase()}${g.text.slice(1)}`);
    if (impact.rescued.length) {
      const names = impact.rescued.map((id) => ctx.items.find((i) => i.id === id)?.name ?? "a piece");
      detail.push(`Gives ${listWords(names)} something to pair with`);
    }
    if (!detail.length && impact.finishes) {
      detail.push(`Goes over ${plural(impact.partners, "piece")} you already own as a ${staple.slot === "drape" ? "dupatta" : "layer"}`);
    }
    if (!detail.length) detail.push(`Pairs with ${plural(impact.partners, "piece")} you already own`);
    out.push(
      finish(
        {
          key: staple.key,
          kind: "buy",
          title: staple.name,
          detail,
          itemId: null,
          staple,
          costInr: staple.priceInr,
          effort: "low",
          newLooks: impact.newLooks,
          finishes: impact.finishes,
          rescued: impact.rescued,
          closes: impact.closes,
          improvedLooks: 0,
          fitGain: null,
        },
        ctx,
      ),
    );
  }
  return out;
}

/* ------------------------------- Tailor ------------------------------ */

const TAILOR_COST: Record<string, { cost: [number, number]; effort: Effort }> = {
  "shorten:inseam": { cost: [150, 300], effort: "low" },
  "shorten:sleeve": { cost: [250, 500], effort: "low" },
  take_in: { cost: [250, 500], effort: "low" },
  let_out: { cost: [200, 400], effort: "low" },
  lengthen: { cost: [200, 400], effort: "medium" },
};

function costFor(s: TailoringSuggestion) {
  return TAILOR_COST[`${s.action}:${s.dim}`] ?? TAILOR_COST[s.action] ?? null;
}

const EFFORT_ORDER: Effort[] = ["low", "medium", "high"];

export interface TailorPlan {
  item: EngineItem;
  checks: EaseCheck[];
  fixable: TailoringSuggestion[];
  unfixable: TailoringSuggestion[];
  cost: [number, number];
  effort: Effort;
  fitBefore: number | null;
  fitAfter: number | null;
}

export function tailorPlan(item: EngineItem, body: BodyMeasurements): TailorPlan | null {
  const checks = easeChecks(item, body);
  const suggestions = tailoringSuggestions(item, checks);
  if (!suggestions.length) return null;
  const fixable = suggestions.filter((s) => costFor(s));
  const unfixable = suggestions.filter((s) => !costFor(s));
  const fixedDims = new Set(fixable.map((s) => s.dim));
  const after = checks.map((c) => (fixedDims.has(c.dim) ? { ...c, status: "ok" as const } : c));
  const cost = fixable.reduce<[number, number]>((acc, s) => [acc[0] + costFor(s)!.cost[0], acc[1] + costFor(s)!.cost[1]], [0, 0]);
  const effort = fixable.reduce<Effort>((e, s) => (EFFORT_ORDER.indexOf(costFor(s)!.effort) > EFFORT_ORDER.indexOf(e) ? costFor(s)!.effort : e), "low");
  return { item, checks, fixable, unfixable, cost, effort, fitBefore: fitScore(checks), fitAfter: fitScore(after) };
}

export function tailorOptions(ctx: GapContext, body: BodyMeasurements | null, dismissed: ReadonlySet<string> = new Set()): InvestOption[] {
  if (!body) return [];
  const out: InvestOption[] = [];
  for (const item of ctx.items) {
    const key = `tailor:${item.id}`;
    if (dismissed.has(key)) continue;
    const plan = tailorPlan(item, body);
    if (!plan || !plan.fixable.length) continue;
    const gain = round2((plan.fitAfter ?? 0) - (plan.fitBefore ?? 0));
    if (gain <= 0) continue;
    const usage = ctx.coverage.usage[item.id] ?? 0;
    out.push(
      finish(
        {
          key,
          kind: "tailor",
          title: `Tailor ${item.name}`,
          detail: [...plan.fixable.map((s) => s.text), usage ? `Better fit in ${plural(usage, "look")}` : "Not in any look yet, so the payoff is small"],
          itemId: item.id,
          staple: null,
          costInr: plan.cost,
          effort: plan.effort,
          newLooks: 0,
          finishes: 0,
          rescued: [],
          closes: [],
          improvedLooks: usage,
          fitGain: gain,
        },
        ctx,
      ),
    );
  }
  return out;
}

/* --------------------------------- Dye -------------------------------- */

export const DYE_COST: [number, number] = [300, 600];
const NATURAL = /\b(cotton|linen|khadi|hemp|mul)\b/i;
const DYE_TARGETS: { name: string; hex: string }[] = [
  { name: "navy", hex: "#26304a" },
  { name: "charcoal", hex: "#3a3b3e" },
  { name: "olive", hex: "#4b5032" },
];

/** Solid natural-fabric pieces that are not already dark and barely get worn in looks. */
export function dyeable(item: EngineItem, usage: number): boolean {
  if (item.slot !== "top" && item.slot !== "bottom" && item.slot !== "layer") return false;
  if (item.visualWeight && item.visualWeight !== "plain" && item.visualWeight !== "subtle_weave") return false;
  if (!NATURAL.test(`${item.fabricPrimary ?? ""} ${item.craftOrigin ?? ""}`)) return false;
  const lab = item.colors[0]?.lab;
  return Boolean(lab && lab.l > 35 && usage < 3);
}

export function dyeOptions(ctx: GapContext, dismissed: ReadonlySet<string> = new Set()): InvestOption[] {
  const out: InvestOption[] = [];
  for (const item of ctx.items) {
    const key = `dye:${item.id}`;
    const usage = ctx.coverage.usage[item.id] ?? 0;
    if (dismissed.has(key) || !dyeable(item, usage)) continue;
    let best: { name: string; total: number } | null = null;
    for (const t of DYE_TARGETS) {
      const lab = toLab(t.hex)!;
      const dyed: EngineItem = {
        ...item,
        id: `${item.id}#dye-${t.name}`,
        colors: [{ role: "dominant", hex: t.hex, lab: { l: lab.l, a: lab.a, b: lab.b } as Lab, share: 1 }],
      };
      const { total } = looksWith(dyed, ctx);
      if (!best || total > best.total) best = { name: t.name, total };
    }
    if (!best || best.total <= usage) continue;
    const gained = best.total - usage;
    const rescued = usage === 0 ? [item.id] : [];
    out.push(
      finish(
        {
          key,
          kind: "dye",
          title: `Dye ${item.name} ${best.name}`,
          detail: [
            `A darker ${best.name} puts it in ${plural(best.total, "look")} (now ${usage})`,
            "Works best on undyed or light cotton, linen and khadi; expect slight shrinkage",
          ],
          itemId: item.id,
          staple: null,
          costInr: DYE_COST,
          effort: "medium",
          newLooks: item.slot === "layer" ? 0 : gained,
          finishes: item.slot === "layer" ? gained : 0,
          rescued,
          closes: [],
          improvedLooks: 0,
          fitGain: null,
        },
        ctx,
      ),
    );
  }
  return out;
}

/* ------------------------------- Ranking ------------------------------ */

/** Functional gaps first, then impact discounted by the square root of cost. */
export function rankOptions(options: InvestOption[]): InvestOption[] {
  const priority = (o: InvestOption) => o.value / Math.sqrt(midPrice(o.costInr) / 1000);
  return [...options].sort(
    (a, b) => Number(b.functional) - Number(a.functional) || priority(b) - priority(a) || a.key.localeCompare(b.key),
  );
}

/* --------------------------- Tailor vs. buy --------------------------- */

export interface TailorVsBuy {
  itemId: string;
  name: string;
  issues: string[];
  tailor: { cost: [number, number]; effort: Effort; steps: string[] } | null;
  replace: { name: string; cost: [number, number] } | null;
  verdict: "tailor" | "replace" | "tailor_or_replace";
  why: string;
  looks: number;
  /** Layers and dupattas: "looks" are looks it can be worn over. */
  layer: boolean;
}

const labDistance = (a: Lab, b: Lab) => Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);

/** The staple closest to an owned piece: what you'd buy to replace it. */
export function replacementFor(item: EngineItem): Staple | null {
  const lab = item.colors[0]?.lab;
  const same = STAPLES.filter((s) => s.category === item.category && (!item.subCategory || !s.subCategory || s.subCategory === item.subCategory));
  if (!same.length) return null;
  if (!lab) return same[0]!;
  return [...same].sort((a, b) => labDistance(a.colors[0]!.lab, lab) - labDistance(b.colors[0]!.lab, lab))[0]!;
}

export function tailorVsBuy(ctx: GapContext, body: BodyMeasurements | null): TailorVsBuy[] {
  if (!body) return [];
  const out: TailorVsBuy[] = [];
  for (const item of ctx.items) {
    const plan = tailorPlan(item, body);
    if (!plan) continue;
    const staple = replacementFor(item);
    const replace = staple ? { name: staple.name, cost: staple.priceInr } : null;
    const tailor = plan.fixable.length ? { cost: plan.cost, effort: plan.effort, steps: plan.fixable.map((s) => s.text) } : null;
    let verdict: TailorVsBuy["verdict"];
    let why: string;
    if (plan.unfixable.length) {
      verdict = "replace";
      why = `${plan.unfixable[0]!.text}. A tailor can't fix that well.`;
      if (tailor) {
        verdict = "tailor_or_replace";
        why += " The other changes are cheap if you want to keep it for now.";
      }
    } else if (!replace || midPrice(plan.cost) <= 0.3 * midPrice(replace.cost)) {
      verdict = "tailor";
      why = replace
        ? `Tailoring costs about ${Math.round((midPrice(plan.cost) / midPrice(replace.cost)) * 100)}% of a replacement.`
        : "Tailoring is the only option for this piece.";
    } else {
      verdict = "tailor_or_replace";
      why = "Tailoring costs a good share of a new one; replace it if it's also worn out.";
    }
    out.push({
      itemId: item.id,
      name: item.name,
      issues: [...plan.fixable, ...plan.unfixable].map((s) => s.text),
      tailor,
      replace,
      verdict,
      why,
      looks: ctx.coverage.usage[item.id] ?? 0,
      layer: item.slot === "layer" || item.slot === "drape",
    });
  }
  return out.sort((a, b) => b.looks - a.looks || a.name.localeCompare(b.name));
}
