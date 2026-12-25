// View models for the Check-a-buy pages: candidate + live evaluation + council state.
import { isNull } from "drizzle-orm";
import type { ItemAiStatus } from "@/lib/ai/jobs";
import { getDb } from "@/lib/db/client";
import { wardrobeItems, type CandidateCheck, type CouncilChoice, type CouncilReview, type CouncilRule } from "@/lib/db/schema";
import { evaluateCandidate, type CandidateEvaluation } from "@/lib/engine/candidate";
import { toEngineItem, type BodyMeasurements, type EngineItem } from "@/lib/engine/types";
import { buildDossier, buildMarkdown, type Dossier } from "@/lib/council/brief";
import { planImages, type CouncilImagePlan } from "@/lib/council/images";
import { mergeReviews, type CouncilMerge } from "@/lib/council/merge";
import { listReviews, listRules } from "@/lib/council/store";
import { listDismissals } from "@/lib/invest/store";
import { getProfile, toBodyMeasurements } from "@/lib/profile/store";
import { tasteState } from "@/lib/taste/store";
import { applyFinishedCandidateJobs, candidateAiStatus } from "./pipeline";
import { candidateEngineItem, getCandidate, listCandidates } from "./store";

export interface PieceRef {
  id: string;
  name: string;
  imagePath: string | null;
}

export interface CheckView {
  candidate: CandidateCheck;
  ai: ItemAiStatus;
  reading: boolean;
  evaluation: CandidateEvaluation;
  /** Closet pieces named by the evaluation (looks, rescued, duplicate, alternatives). */
  pieces: Record<string, PieceRef>;
  hasProfile: boolean;
  tasteCount: number;
  reviews: CouncilReview[];
  merge: CouncilMerge;
  choice: CouncilChoice | null;
  rules: CouncilRule[];
}

export interface Context {
  items: EngineItem[];
  body: BodyMeasurements | null;
  taste: Awaited<ReturnType<typeof tasteState>> | null;
  dismissed: Set<string>;
}

export async function evaluationContext(): Promise<Context> {
  const [rows, profile, taste, dismissals] = await Promise.all([
    getDb().select().from(wardrobeItems).where(isNull(wardrobeItems.deletedAt)),
    getProfile(),
    tasteState().catch(() => null),
    listDismissals(),
  ]);
  return { items: rows.map(toEngineItem), body: toBodyMeasurements(profile), taste, dismissed: new Set(dismissals.map((d) => d.key)) };
}

export function evaluate(c: CandidateCheck, ctx: Context): CandidateEvaluation {
  return evaluateCandidate({
    candidate: candidateEngineItem(c),
    items: ctx.items,
    body: ctx.body,
    taste: ctx.taste && ctx.taste.strength > 0 ? { model: ctx.taste.model, strength: ctx.taste.strength } : null,
    priceInr: c.priceInr,
    dismissed: ctx.dismissed,
  });
}

const ACTIVE = new Set(["queued", "running"]);

export async function loadCheck(id: string): Promise<CheckView | null> {
  await applyFinishedCandidateJobs([id]).catch((e: unknown) => console.error("applying check results failed", e instanceof Error ? e.message : e));
  const candidate = await getCandidate(id);
  if (!candidate) return null;
  const [ctx, ai, reviews, rules] = await Promise.all([evaluationContext(), candidateAiStatus([id]), listReviews(id), listRules(id)]);
  // Decided checks show the numbers as they were when you decided.
  const evaluation = candidate.status !== "evaluating" && candidate.result ? candidate.result : evaluate(candidate, ctx);

  const byId = new Map(ctx.items.map((i) => [i.id, i]));
  const wanted = new Set<string>([
    ...evaluation.looks.flatMap((l) => l.itemIds),
    ...evaluation.diff.rescuedItemIds,
    ...(evaluation.diff.duplicateOfId ? [evaluation.diff.duplicateOfId] : []),
    ...evaluation.alternatives.map((a) => a.itemId).filter((x): x is string => Boolean(x)),
  ]);
  const pieces: Record<string, PieceRef> = {};
  for (const pid of wanted) {
    const i = byId.get(pid);
    if (i) pieces[pid] = { id: i.id, name: i.name, imagePath: i.imagePath };
  }

  const status = ai[id] ?? {};
  const tight = evaluation.ease.checks.filter((c) => c.status === "tight").map((c) => c.dim);
  const merge = mergeReviews(
    reviews.map((r) => ({
      id: r.id,
      provider: r.provider,
      verdict: r.verdictConfirmed ? r.verdict : null,
      confidence: r.confidence,
      pros: r.pros,
      risks: r.risks,
      swapSuggestion: r.swapSuggestion,
    })),
    {
      easeScore: evaluation.subscores.ease,
      tightDims: tight,
      duplicateOf: evaluation.diff.duplicateOfId ? (pieces[evaluation.diff.duplicateOfId]?.name ?? "a piece you own") : null,
      outfitDelta: evaluation.diff.outfitDelta,
      finishes: evaluation.diff.finishes,
    },
  );

  return {
    candidate,
    ai: status,
    reading: [status.cutout?.status, status.tag?.status].some((s) => s && ACTIVE.has(s)),
    evaluation,
    pieces,
    hasProfile: ctx.body !== null,
    tasteCount: ctx.taste?.count ?? 0,
    reviews,
    merge,
    choice: candidate.councilChoice,
    rules,
  };
}

export interface CheckListEntry {
  id: string;
  name: string;
  imagePath: string;
  status: CandidateCheck["status"];
  priceInr: number | null;
  suitabilityPct: number | null;
  outfitDelta: number | null;
  createdAt: string;
  promotedItemId: string | null;
}

/** History list. Open checks are scored live; decided ones use their saved result. */
export async function loadChecks(): Promise<CheckListEntry[]> {
  await applyFinishedCandidateJobs().catch(() => 0);
  const rows = await listCandidates();
  const open = rows.filter((r) => r.status === "evaluating");
  const ctx = open.length ? await evaluationContext() : null;
  return rows.map((r) => {
    const e = r.status === "evaluating" && ctx ? evaluate(r, ctx) : r.result;
    return {
      id: r.id,
      name: r.name,
      imagePath: r.cutoutPath ?? r.imagePath,
      status: r.status,
      priceInr: r.priceInr,
      suitabilityPct: e?.suitabilityPct ?? null,
      outfitDelta: e?.diff.outfitDelta ?? null,
      createdAt: r.createdAt.toISOString(),
      promotedItemId: r.promotedItemId,
    };
  });
}

/* ------------------------------ Council packet ------------------------------ */


export interface CouncilPacket {
  markdown: string;
  dossier: Dossier;
  images: { n: number; caption: string }[];
  plans: CouncilImagePlan[];
}

export async function councilPacket(id: string, includeMeasurements: boolean): Promise<CouncilPacket | null> {
  const candidate = await getCandidate(id);
  if (!candidate) return null;
  const ctx = await evaluationContext();
  const evaluation = candidate.status !== "evaluating" && candidate.result ? candidate.result : evaluate(candidate, ctx);
  const items = new Map(ctx.items.map((i) => [i.id, i]));
  const plans = planImages(candidate, evaluation, items);
  const dossier = buildDossier({
    candidate,
    evaluation,
    items,
    body: ctx.body,
    includeMeasurements,
    imageCaptions: plans.map((p) => p.caption),
  });
  return { markdown: buildMarkdown(dossier), dossier, images: plans.map((p, i) => ({ n: i + 1, caption: p.caption })), plans };
}
