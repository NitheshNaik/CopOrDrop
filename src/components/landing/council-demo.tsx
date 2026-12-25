"use client";

import { useId, useState } from "react";
import { mergeReviews, type ReviewForMerge } from "@/lib/council/merge";
import { COUNCIL_PROVIDERS, COUNCIL_VERDICTS, PROVIDER_LABELS, type CouncilProvider, type CouncilVerdict } from "@/lib/council/vocab";
import { cn } from "@/lib/utils";

const SHORT: Record<CouncilVerdict, string> = { buy: "Buy", skip: "Skip", tailor_instead: "Tailor instead" };
const CONSENSUS: Record<CouncilVerdict | "split", string> = { buy: "Buy it", skip: "Skip it", tailor_instead: "Tailor instead", split: "Split" };

/**
 * Three replies, pasted back from free chats, merged by the app's own deterministic code
 * (lib/council/merge). The fit guard shows the authority boundary: taste can't beat a tape measure.
 */
export function CouncilDemo() {
  const id = useId();
  const [votes, setVotes] = useState<Record<CouncilProvider, CouncilVerdict | null>>({ claude: "buy", gemini: "buy", chatgpt: "skip" });
  const [tight, setTight] = useState(false);

  const reviews: ReviewForMerge[] = COUNCIL_PROVIDERS.map((p) => ({
    id: p,
    provider: p,
    verdict: votes[p],
    confidence: null,
    pros: [],
    risks: [],
    swapSuggestion: null,
  }));
  const guard = { easeScore: tight ? 20 : 80, tightDims: tight ? ["chest"] : [], duplicateOf: null, outfitDelta: 6, finishes: 0 };
  const m = mergeReviews(reviews, guard);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-12">
      <div className="grid content-start">
        {COUNCIL_PROVIDERS.map((p) => (
          <fieldset key={p} className="grid gap-3 border-b border-border py-4 first:border-t sm:grid-cols-[8rem_1fr] sm:items-center">
            <legend className="sr-only">{PROVIDER_LABELS[p]} says</legend>
            <span aria-hidden className="font-heading text-xl">
              {PROVIDER_LABELS[p]}
            </span>
            <div className="flex flex-wrap gap-2">
              {[...COUNCIL_VERDICTS, null].map((v) => (
                <label
                  key={v ?? "none"}
                  className={cn(
                    "cursor-pointer rounded-none border-2 px-3 py-1.5 text-sm transition-colors duration-[var(--dur-micro)] ease-[steps(1)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                    votes[p] === v ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border hover:border-muted-foreground",
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-${p}`}
                    checked={votes[p] === v}
                    onChange={() => setVotes((s) => ({ ...s, [p]: v }))}
                    className="sr-only"
                  />
                  {v ? SHORT[v] : "No reply yet"}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <label className="mt-5 flex cursor-pointer items-center gap-3 text-sm font-bold">
          <input type="checkbox" checked={tight} onChange={(e) => setTight(e.target.checked)} className="size-5 accent-[var(--lead)]" />
          The fit check says it’s too tight at the chest
        </label>
      </div>

      <div className="grid content-start gap-3 rounded-md border-2 border-t-4 border-border border-t-answer bg-paper-2 p-6" aria-live="polite">
        <p className="text-sm font-bold text-muted-foreground">Consensus</p>
        <p className={cn("font-heading text-4xl", m.consensus === "buy" ? "text-answer" : "text-lead")}>
          {m.consensus ? CONSENSUS[m.consensus] : "Waiting for replies"}
        </p>
        {m.counted > 0 && (
          <p className="flex items-baseline gap-3">
            <span className="figure text-5xl text-answer">{Math.round(m.agreement * 100)}%</span>
            <span className="text-sm font-bold">
              agree, {m.counted} of {COUNCIL_PROVIDERS.length} replies in
            </span>
          </p>
        )}
        {m.dissent.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {m.dissent.map((d) => `${PROVIDER_LABELS[d.provider]} said ${SHORT[d.verdict].toLowerCase()}`).join("; ")}
          </p>
        )}
        {m.guardrails.map((g) => (
          <p key={g} className="border-l-4 border-lead pl-3 text-sm">
            {g}
          </p>
        ))}
      </div>
    </div>
  );
}
