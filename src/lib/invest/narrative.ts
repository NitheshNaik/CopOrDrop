// Deterministic template narrative for the Invest Next report. No model involved.
import { OCCASION_BANDS, OCCASION_LABELS } from "@/lib/wardrobe/taxonomy";
import type { Gap } from "@/lib/engine/gaps";
import { formatInrRange, plural } from "./format";
import type { InvestReport, OptionView } from "./report";

export interface Narrative {
  headline: string;
  lines: string[];
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** One sentence on why an option is worth it, built only from its numbers. */
export function whyLine(o: OptionView, gapOf: (key: string) => Gap | null): string {
  const parts: string[] = [];
  const essential = o.closes.map(gapOf).find((g) => g?.functional);
  if (essential) parts.push(`fixes “${lower(essential.text)}”`);
  if (o.newLooks) parts.push(`adds ${plural(o.newLooks, "look")}`);
  if (o.finishes) parts.push(`finishes ${plural(o.finishes, "look")}`);
  if (o.rescued.length) parts.push(`rescues ${plural(o.rescued.length, "orphaned piece")}`);
  if (o.kind === "tailor" && o.improvedLooks) parts.push(`better fit in ${plural(o.improvedLooks, "look")}`);
  if (!parts.length) parts.push("a small improvement");
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]!;
  return `${o.title} (${formatInrRange(o.costInr)}): ${list}.`;
}

export function narrate(r: Omit<InvestReport, "narrative">): Narrative {
  if (r.itemCount === 0) return { headline: "Add a few garments to see where to invest.", lines: [] };
  const gapOf = (key: string) => [...r.functional, ...r.niceToHave].find((g) => g.key === key) ?? null;
  const total = r.coverage.totalLooks;
  const essentials = r.functional.length;

  const headline =
    `Your closet makes ${plural(total, "complete look")}. ` +
    (essentials ? `${plural(essentials, "essential gap")} to close first.` : "Nothing essential is missing.");

  const lines: string[] = [];
  const counted = OCCASION_BANDS.map((o) => ({ o, n: r.coverage.looks[o] })).filter((x) => x.n > 0);
  if (counted.length >= 2) {
    const sorted = [...counted].sort((a, b) => b.n - a.n);
    const best = sorted[0]!;
    const thin = sorted.at(-1)!;
    if (best.n > thin.n) lines.push(`Strongest for ${OCCASION_LABELS[best.o].toLowerCase()} (${best.n}); thinnest for ${OCCASION_LABELS[thin.o].toLowerCase()} (${thin.n}).`);
  }
  if (r.orphans.length) {
    const names = r.orphans.slice(0, 3).map((o) => o.name);
    const more = r.orphans.length > 3 ? ` and ${r.orphans.length - 3} more` : "";
    lines.push(`${plural(r.orphans.length, "piece isn’t", "pieces aren’t")} in any look yet: ${names.join(", ")}${more}.`);
  }
  r.top.forEach((o, i) => lines.push(`${i + 1}. ${whyLine(o, gapOf)}`));
  if (r.coverage.untagged) {
    lines.push(`${plural(r.coverage.untagged, "piece has", "pieces have")} no occasion set, so ${r.coverage.untagged === 1 ? "it only counts" : "they only count"} for errands and casual hangouts; tagging makes this report sharper.`);
  }
  return { headline, lines };
}
