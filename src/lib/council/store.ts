import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { candidateChecks, councilReviews, councilRules, styleWeights, type CouncilChoice, type CouncilReview, type CouncilRule } from "@/lib/db/schema";
import { resolveWeights, type ScopedRule } from "@/lib/engine/weights";
import type { Category, OccasionBand } from "@/lib/wardrobe/taxonomy";
import type { StyleWeightKey } from "@/lib/wear/vocab";
import { parseReply } from "./parse";
import type { CouncilProvider, CouncilVerdict } from "./vocab";

export async function listReviews(candidateId: string): Promise<CouncilReview[]> {
  return getDb().select().from(councilReviews).where(eq(councilReviews.candidateCheckId, candidateId)).orderBy(councilReviews.provider);
}

/** Paste (or re-paste) a reply. The verdict counts only if read from JSON/keywords or confirmed later. */
export async function saveReview(candidateId: string, provider: CouncilProvider, text: string): Promise<CouncilReview | null> {
  const db = getDb();
  const [check] = await db.select({ id: candidateChecks.id }).from(candidateChecks).where(eq(candidateChecks.id, candidateId)).limit(1);
  if (!check) return null;
  const p = parseReply(text);
  const values = {
    rawText: text,
    parseMethod: p.method,
    verdict: p.verdict,
    // Keyword guesses must be confirmed by a person before they count.
    verdictConfirmed: p.method === "json",
    confidence: p.confidence,
    pros: p.pros,
    risks: p.risks,
    swapSuggestion: p.swapSuggestion,
    notes: p.notes,
    createdAt: new Date(),
  };
  const [row] = await db
    .insert(councilReviews)
    .values({ candidateCheckId: candidateId, provider, ...values })
    .onConflictDoUpdate({ target: [councilReviews.candidateCheckId, councilReviews.provider], set: values })
    .returning();
  return row ?? null;
}

export async function confirmVerdict(id: string, verdict: CouncilVerdict): Promise<CouncilReview | null> {
  const [row] = await getDb()
    .update(councilReviews)
    .set({ verdict, verdictConfirmed: true, parseMethod: "user" })
    .where(eq(councilReviews.id, id))
    .returning();
  return row ?? null;
}

export async function deleteReview(id: string): Promise<boolean> {
  const rows = await getDb().delete(councilReviews).where(eq(councilReviews.id, id)).returning({ id: councilReviews.id });
  return rows.length > 0;
}

export async function setChoice(candidateId: string, choice: CouncilChoice): Promise<boolean> {
  const rows = await getDb()
    .update(candidateChecks)
    .set({ councilChoice: choice, updatedAt: new Date() })
    .where(eq(candidateChecks.id, candidateId))
    .returning({ id: candidateChecks.id });
  return rows.length > 0;
}

/* ------------------------------ Rule promotion ------------------------------ */

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function currentWeight(key: StyleWeightKey): Promise<{ value: number; source: CouncilRule["previousSource"] }> {
  const rows = await getDb().select().from(styleWeights);
  const row = rows.find((r) => r.key === key);
  return { value: resolveWeights(rows)[key], source: row?.source ?? null };
}

export function nextWeight(before: number, delta: number): number {
  return round2(Math.min(1, Math.max(0, before + delta)));
}

/**
 * Apply a reviewed council insight as a small scoring change for looks in its scope only
 * (a category, an occasion, or both). The global weights are left alone.
 */
export async function promoteRule(input: {
  candidateId: string | null;
  insight: string;
  key: StyleWeightKey;
  delta: number;
  category: Category | null;
  occasion: OccasionBand | null;
}): Promise<CouncilRule> {
  if (!input.category && !input.occasion) throw new Error("A council rule needs a scope");
  const db = getDb();
  const before = resolveWeights(await db.select().from(styleWeights))[input.key];
  const [rule] = await db
    .insert(councilRules)
    .values({
      candidateCheckId: input.candidateId,
      insight: input.insight,
      weightKey: input.key,
      before,
      after: nextWeight(before, input.delta),
      scoped: true,
      scopeCategory: input.category,
      scopeOccasion: input.occasion,
    })
    .returning();
  return rule!;
}

/** Scoped rules in force, for the outfit engine. */
export async function activeScopedRules(): Promise<ScopedRule[]> {
  const rows = await getDb()
    .select()
    .from(councilRules)
    .where(and(eq(councilRules.scoped, true), isNull(councilRules.revertedAt)))
    .orderBy(councilRules.appliedAt);
  return rows.map(toScopedRule);
}

export function toScopedRule(r: Pick<CouncilRule, "weightKey" | "before" | "after" | "scopeCategory" | "scopeOccasion">): ScopedRule {
  return { key: r.weightKey as StyleWeightKey, delta: Math.round((r.after - r.before) * 100) / 100, category: r.scopeCategory, occasion: r.scopeOccasion };
}

export type UndoResult = { ok: true } | { ok: false; status: number; error: string };

/** Undo the newest change to a setting; older ones must wait until newer ones are undone. */
export async function undoRule(id: string): Promise<UndoResult> {
  return getDb().transaction(async (tx) => {
    const [rule] = await tx.select().from(councilRules).where(eq(councilRules.id, id)).for("update");
    if (!rule) return { ok: false, status: 404, error: "Rule not found" };
    if (rule.revertedAt) return { ok: false, status: 409, error: "Already undone" };
    if (rule.scoped) {
      await tx.update(councilRules).set({ revertedAt: new Date() }).where(eq(councilRules.id, id));
      return { ok: true };
    }
    // Older unscoped rules changed the global weight: restore it, newest first.
    const [newest] = await tx
      .select({ id: councilRules.id })
      .from(councilRules)
      .where(and(eq(councilRules.weightKey, rule.weightKey), eq(councilRules.scoped, false), isNull(councilRules.revertedAt)))
      .orderBy(desc(councilRules.appliedAt))
      .limit(1);
    if (newest?.id !== rule.id) return { ok: false, status: 409, error: "A newer change to this setting exists. Undo that one first." };
    if (rule.previousSource === null) await tx.delete(styleWeights).where(eq(styleWeights.key, rule.weightKey));
    else
      await tx
        .update(styleWeights)
        .set({ value: rule.before, source: rule.previousSource, note: rule.previousNote, updatedAt: new Date() })
        .where(eq(styleWeights.key, rule.weightKey));
    await tx.update(councilRules).set({ revertedAt: new Date() }).where(eq(councilRules.id, id));
    return { ok: true };
  });
}

export async function listRules(candidateId?: string): Promise<CouncilRule[]> {
  const q = getDb().select().from(councilRules);
  return (candidateId ? q.where(eq(councilRules.candidateCheckId, candidateId)) : q).orderBy(desc(councilRules.appliedAt));
}

export async function getRule(id: string): Promise<CouncilRule | null> {
  const [r] = await getDb().select().from(councilRules).where(eq(councilRules.id, id)).limit(1);
  return r ?? null;
}
