// Builds the privacy-safe council packet: a Markdown brief for pasting into free AI chats and
// a matching dossier.json. No ids, file paths, hashes, dates or EXIF; raw body measurements only
// when the user opts in. The app's numbers are stated as facts the council shouldn't recompute.
import type { CandidateCheck } from "@/lib/db/schema";
import type { CandidateEvaluation } from "@/lib/engine/candidate";
import type { BodyMeasurements, EngineItem } from "@/lib/engine/types";
import { FIT_PREFERENCE_LABELS } from "@/lib/profile/vocab";
import { namedLab } from "@/lib/references/tag-schema";
import { COLOR_NAME_LIST, colorLabel, type ColorName } from "@/lib/references/vocab";
import { MEASUREMENT_FIELDS } from "@/lib/wardrobe/measurements";
import { CATEGORY_LABELS, OCCASION_BANDS, OCCASION_LABELS, subCategoryLabel, VISUAL_WEIGHT_LABELS } from "@/lib/wardrobe/taxonomy";
import { COUNCIL_VERDICTS } from "./vocab";

export const DOSSIER_VERSION = 1;
const NAME_MAX = 60;

export interface BriefInput {
  candidate: Pick<CandidateCheck, "name" | "category" | "subCategory" | "occasionBands" | "visualWeight" | "craftOrigin" | "colorsLab" | "garmentSpecs" | "priceInr">;
  evaluation: CandidateEvaluation;
  /** Closet pieces by id, for naming outfits and rescued pieces. */
  items: Map<string, EngineItem>;
  body: BodyMeasurements | null;
  includeMeasurements: boolean;
  imageCaptions: string[];
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clip = (s: string) => (s.length > NAME_MAX ? `${s.slice(0, NAME_MAX - 1)}…` : s);
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function nearestColorName(lab: { l: number; a: number; b: number }): ColorName {
  let best: ColorName = "grey";
  let bestD = Infinity;
  for (const n of COLOR_NAME_LIST) {
    const c = namedLab(n);
    const d = Math.hypot(c.l - lab.l, c.a - lab.a, c.b - lab.b);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

function colourWords(c: BriefInput["candidate"]): string[] {
  return c.colorsLab.slice(0, 3).map((p) => `${colorLabel(nearestColorName(p.lab))} (${p.hex})`);
}

function lookName(ids: string[], items: Map<string, EngineItem>, candidateName: string) {
  return ids.map((id) => (id === "candidate" ? `${clip(candidateName)} (this one)` : clip(items.get(id)?.name ?? "a piece"))).join(" + ");
}

export function buildDossier(input: BriefInput) {
  const { candidate: c, evaluation: e, items, body } = input;
  const fields = MEASUREMENT_FIELDS[c.category];
  const measurements = Object.fromEntries(
    Object.entries(c.garmentSpecs.measurements_cm ?? {}).map(([k, v]) => {
      const label = fields.find((f) => f.key === k)?.label.toLowerCase() ?? k.replace(/_/g, " ");
      return [k.endsWith("_flat") && !label.includes("flat") ? `${label} (flat)` : label, v];
    }),
  );
  const fabric = c.garmentSpecs.fabric ?? {};
  return {
    version: DOSSIER_VERSION,
    garment: {
      name: clip(c.name),
      category: CATEGORY_LABELS[c.category],
      type: c.subCategory ? sentence(subCategoryLabel(c.subCategory)) : null,
      colours: colourWords(c),
      pattern: c.visualWeight ? VISUAL_WEIGHT_LABELS[c.visualWeight] : null,
      craft: c.craftOrigin,
      fabric: { primary: fabric.primary ?? null, weight: fabric.weight_tier ?? null, stretch: fabric.stretch ?? null, drape: fabric.drape ?? null },
      occasions: c.occasionBands.map((o) => OCCASION_LABELS[o]),
      price_inr: c.priceInr,
      measurements_cm: measurements,
      measurement_note: Object.keys(c.garmentSpecs.measurements_cm ?? {}).some((k) => k.endsWith("_flat"))
        ? "Widths marked “flat” are measured across the laid-flat garment, so double them for the circumference."
        : "",
    },
    fit: {
      ease_cm: e.ease.checks.map((x) => ({ dimension: x.dim, ease: x.ease, verdict: x.status === "ok" ? "comfortable" : x.status })),
      tailoring: e.ease.tailoring.map((t) => t.text),
      fit_preference: body ? FIT_PREFERENCE_LABELS[body.fitPreference] : null,
      ...(input.includeMeasurements && body
        ? { body_cm: { height: body.heightCm, chest: body.chestCm, waist: body.waistCm, hip_seat: body.hipSeatCm, shoulder: body.shoulderWidthCm } }
        : {}),
    },
    closet_impact: {
      pieces_before: e.diff.itemsBefore,
      outfits_before: e.diff.looksBefore,
      outfits_after: e.diff.looksAfter,
      new_outfits: e.diff.outfitDelta,
      finishes_looks: e.diff.finishes,
      by_occasion: Object.fromEntries(OCCASION_BANDS.map((o) => [OCCASION_LABELS[o], e.diff.byOccasion[o]])),
      rain_ready_outfits: { before: e.diff.rainReadyBefore, after: e.diff.rainReadyAfter },
      finally_pairs: e.diff.rescuedItemIds.map((id) => clip(items.get(id)?.name ?? "a piece")),
      very_similar_owned: e.diff.duplicateOfId ? clip(items.get(e.diff.duplicateOfId)?.name ?? "a piece") : null,
      closes_gaps: e.diff.closesGaps.map((g) => g.text),
    },
    best_outfits: e.looks.slice(0, 3).map((l) => ({ pieces: lookName(l.itemIds, items, c.name), occasion: OCCASION_LABELS[l.occasion] })),
    app_verdict: {
      suitability_pct: e.suitabilityPct,
      confidence: e.confidence,
      caveats: e.caveats,
      subscores: e.subscores,
      cheaper_routes: e.alternatives.map((a) => ({ option: a.title, kind: a.kind, cost_inr: a.costInr })),
    },
    images: input.imageCaptions,
    reply_format: {
      verdict: COUNCIL_VERDICTS.join(" | "),
      confidence: "0-100",
      pros: ["short point"],
      risks: ["short point"],
      swap_suggestion: "string or null",
      notes: { drape: "string", fabric: "string", cultural_fit: "string" },
    },
  };
}

export type Dossier = ReturnType<typeof buildDossier>;

export function buildMarkdown(d: Dossier): string {
  const g = d.garment;
  const lines: string[] = [];
  const meas = Object.entries(g.measurements_cm).map(([k, v]) => `${k} ${v}`).join(", ");
  lines.push(`# Should I buy this? ${g.name}`, "");
  lines.push(
    "I’m deciding whether to buy a garment and I’m asking three AI stylists separately. I dress in Indian, Western and Indo-Western clothes.",
    "Please judge **taste, drape, fabric and cultural fit**. My wardrobe app has already done the maths below (outfit counts, colour harmony, garment-to-body ease): treat those numbers as facts and don’t recompute them.",
    "",
    "## The garment",
    `- ${[g.type ?? g.category, g.pattern, g.craft].filter(Boolean).join(" · ")}`,
    `- Colours: ${g.colours.join(", ") || "not read yet"}`,
    `- Fabric: ${[g.fabric.primary, g.fabric.weight && `${g.fabric.weight} weight`, g.fabric.stretch && `stretch: ${g.fabric.stretch}`, g.fabric.drape && `drape: ${g.fabric.drape}`].filter(Boolean).join(", ") || "unknown"}`,
    `- For: ${g.occasions.join(", ") || "not set"}`,
  );
  if (g.price_inr !== null) lines.push(`- Price: ${inr.format(g.price_inr)}`);
  if (meas) lines.push(`- Measurements (cm): ${meas}.${g.measurement_note ? ` ${g.measurement_note}` : ""}`);

  lines.push("", "## Fit against my body");
  if (d.fit.ease_cm.length) for (const x of d.fit.ease_cm) lines.push(`- ${x.dimension}: ${x.ease > 0 ? "+" : ""}${x.ease} cm ease, ${x.verdict}`);
  else lines.push("- Not checked (no measurements).");
  if (d.fit.tailoring.length) lines.push(`- Tailoring that would help: ${d.fit.tailoring.join("; ")}`);
  if (d.fit.fit_preference) lines.push(`- I prefer a ${d.fit.fit_preference.toLowerCase()} fit.`);
  if ("body_cm" in d.fit && d.fit.body_cm) {
    const b = d.fit.body_cm;
    lines.push(`- My measurements (cm): height ${b.height ?? "?"}, chest ${b.chest ?? "?"}, waist ${b.waist ?? "?"}, hip/seat ${b.hip_seat ?? "?"}, shoulder ${b.shoulder ?? "?"}`);
  }

  const ci = d.closet_impact;
  lines.push("", "## What it does for my closet");
  lines.push(`- ${ci.pieces_before} pieces today, making ${ci.outfits_before} complete outfits. With this: ${ci.outfits_after} (+${ci.new_outfits}).`);
  if (ci.finishes_looks) lines.push(`- As a layer it can finish ${ci.finishes_looks} outfits.`);
  const occ = Object.entries(ci.by_occasion).filter(([, v]) => v.after !== v.before);
  if (occ.length) lines.push(`- By occasion: ${occ.map(([k, v]) => `${k} ${v.before} → ${v.after}`).join(", ")}`);
  if (ci.rain_ready_outfits.after !== ci.rain_ready_outfits.before) lines.push(`- Rain-ready outfits: ${ci.rain_ready_outfits.before} → ${ci.rain_ready_outfits.after}`);
  if (ci.finally_pairs.length) lines.push(`- Pieces that would finally have something to pair with: ${ci.finally_pairs.join(", ")}`);
  if (ci.very_similar_owned) lines.push(`- I already own something very similar: ${ci.very_similar_owned}`);
  if (ci.closes_gaps.length) lines.push(`- Gaps it closes: ${ci.closes_gaps.join("; ")}`);

  if (d.best_outfits.length) {
    lines.push("", "## Best outfits it would join");
    d.best_outfits.forEach((o, i) => lines.push(`${i + 1}. ${o.pieces} (${o.occasion})`));
  }

  const v = d.app_verdict;
  lines.push("", "## The app’s numbers", `- Suitability ${v.suitability_pct}% (confidence: ${v.confidence})`);
  for (const c of v.caveats) lines.push(`- Note: ${c}`);
  if (v.cheaper_routes.length) lines.push(`- Other routes the app found: ${v.cheaper_routes.map((r) => `${r.option} (${inr.format(r.cost_inr[0])}–${inr.format(r.cost_inr[1])})`).join("; ")}`);

  if (d.images.length) {
    lines.push("", "## Images attached");
    d.images.forEach((c, i) => lines.push(`${i + 1}. ${c}`));
  }

  lines.push(
    "",
    "## How to reply",
    "Give your honest opinion in plain words first (a few short paragraphs). Then end with exactly one JSON block in this shape:",
    "",
    "```json",
    JSON.stringify(
      {
        verdict: "buy | skip | tailor_instead",
        confidence: 70,
        pros: ["short point", "short point"],
        risks: ["short point"],
        swap_suggestion: "a better alternative, or null",
        notes: { drape: "…", fabric: "…", cultural_fit: "…" },
      },
      null,
      2,
    ),
    "```",
    "",
    "Use “tailor_instead” if altering something I already own would do the job better than buying.",
  );
  return lines.join("\n");
}
