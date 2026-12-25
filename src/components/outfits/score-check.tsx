import { MIN_DECISIONS } from "@/lib/engine/calibration";
import type { ScoreCheck as ScoreCheckData } from "@/lib/outfits/score-check";

const TEXT: Record<ScoreCheckData["verdict"], string> = {
  not_enough: "",
  agrees: "The scores match your choices: trust the ranking.",
  mixed: "The scores half-match your choices: treat the ranking as a shortlist, not an answer.",
  disagrees: "The scores mostly disagree with your choices: lean on outfits you’ve already worn and kept over the ranking.",
};

/** How often the outfit you wore outscored the one you turned down at the door. */
export function ScoreCheck({ check }: { check: ScoreCheckData }) {
  if (check.count === 0) return null;
  return (
    <section aria-labelledby="score-check-heading" className="grid gap-1 border-t border-border pt-6 text-sm">
      <h2 id="score-check-heading" className="font-medium">
        Do the scores match you?
      </h2>
      {check.verdict === "not_enough" ? (
        <p className="text-muted-foreground">
          <span className="tabular-nums">{check.count}</span> of {MIN_DECISIONS} door swaps logged. After {MIN_DECISIONS}, this shows whether the outfit
          you chose usually outscored the one you turned down.
        </p>
      ) : (
        <p className="text-muted-foreground">
          In <span className="tabular-nums">{check.agreed}</span> of <span className="tabular-nums">{check.count}</span> swaps at the door, the outfit you
          wore scored at least as high as the one suggested. {TEXT[check.verdict]}
        </p>
      )}
    </section>
  );
}
