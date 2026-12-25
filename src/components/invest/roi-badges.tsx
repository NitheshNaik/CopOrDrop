import type { OptionView } from "@/lib/invest/report";
import { formatInrRange, plural } from "@/lib/invest/format";
import { cn } from "@/lib/utils";

const KIND_LABEL = { buy: "Buy", tailor: "Tailor", dye: "Dye" } as const;
const EFFORT_LABEL = { low: "Quick", medium: "Some effort", high: "Big job" } as const;
const num = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

export function RoiBadges({ option, className }: { option: OptionView; className?: string }) {
  const facts: string[] = [];
  if (option.newLooks) facts.push(`+${plural(option.newLooks, "look")}`);
  if (option.finishes) facts.push(`finishes ${option.finishes}`);
  if (option.rescued.length) facts.push(`${plural(option.rescued.length, "rescue")}`);
  if (option.kind === "tailor" && option.improvedLooks) facts.push(`better fit ×${option.improvedLooks}`);
  return (
    <p className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums", className)}>
      <span className={cn("rounded-full border px-2 py-0.5 text-foreground", option.kind === "buy" ? "border-border" : "border-sage/60 bg-sage/10")}>
        {KIND_LABEL[option.kind]}
      </span>
      <span className="text-foreground">{formatInrRange(option.costInr)}</span>
      <span>{EFFORT_LABEL[option.effort]}</span>
      {facts.map((f) => (
        <span key={f}>{f}</span>
      ))}
      <span title="Impact for every ₹1,000 spent, at the middle of the price range">
        {num.format(option.valuePer1000)} impact per ₹1,000
      </span>
    </p>
  );
}
