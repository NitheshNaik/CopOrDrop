import { getCandidate } from "@/lib/candidates/store";
import { getRule } from "@/lib/council/store";
import { isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";

/**
 * A promoted rule as a unit-test fixture: the garment as the engine saw it, the insight,
 * and the setting change. Drop it into src/lib/engine/__fixtures__ to lock the behaviour in.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rule = isUuid(id) ? await getRule(id) : null;
  if (!rule) return new Response("Not found", { status: 404 });
  const c = rule.candidateCheckId ? await getCandidate(rule.candidateCheckId) : null;
  const fixture = {
    _note: "Council insight promoted to a rule. Add an assertion that the scoring moves in the expected direction.",
    insight: rule.insight,
    weight: { key: rule.weightKey, before: rule.before, after: rule.after },
    garment: c
      ? {
          name: c.name,
          category: c.category,
          subCategory: c.subCategory,
          occasionBands: c.occasionBands,
          visualWeight: c.visualWeight,
          colorsLab: c.colorsLab,
          garmentSpecs: c.garmentSpecs,
        }
      : null,
    evaluation: c?.result ? { suitabilityPct: c.result.suitabilityPct, subscores: c.result.subscores, outfitDelta: c.result.diff.outfitDelta } : null,
  };
  return new Response(JSON.stringify(fixture, null, 2) + "\n", {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="council-rule-${rule.weightKey}.json"`,
    },
  });
}
