// Builds the Invest Next report from plain engine data (pure, testable), plus a DB loader.
import {
  buyOptions,
  dyeOptions,
  rankOptions,
  tailorOptions,
  tailorVsBuy,
  type InvestOption,
  type TailorVsBuy,
} from "@/lib/engine/alterations";
import { gapContext, type Coverage, type Gap, type Orphan } from "@/lib/engine/gaps";
import { STAPLES } from "@/lib/engine/staples";
import type { BodyMeasurements, EngineItem } from "@/lib/engine/types";
import { narrate, type Narrative } from "./narrative";
import type { DismissReason } from "./vocab";

export interface OptionView extends Omit<InvestOption, "staple"> {
  /** Colour swatch for a staple; the item's image for tailoring and dyeing. */
  hex: string | null;
  imagePath: string | null;
}

export interface GapView extends Gap {
  fix: OptionView | null;
}

export interface OrphanView extends Orphan {
  imagePath: string | null;
  fixes: OptionView[];
}

export interface DismissedView {
  key: string;
  title: string;
  reason: DismissReason;
}

export interface InvestReport {
  itemCount: number;
  hasProfile: boolean;
  coverage: Omit<Coverage, "usage" | "orphans">;
  top: OptionView[];
  functional: GapView[];
  niceToHave: GapView[];
  orphans: OrphanView[];
  ideas: OptionView[];
  tailorVsBuy: TailorVsBuy[];
  dismissed: DismissedView[];
  narrative: Narrative;
}

export interface Dismissal {
  key: string;
  reason: DismissReason;
}

export function buildReport(allItems: EngineItem[], body: BodyMeasurements | null, dismissals: Dismissal[]): InvestReport {
  const dismissed = new Set(dismissals.map((d) => d.key));
  const ctx = gapContext(allItems);
  const byId = new Map(ctx.items.map((i) => [i.id, i]));

  const view = (o: InvestOption): OptionView => {
    const { staple, ...rest } = o;
    const item = o.itemId ? byId.get(o.itemId) : undefined;
    return { ...rest, hex: staple?.colors[0]?.hex ?? null, imagePath: item?.imagePath ?? null };
  };

  const ranked = rankOptions([...buyOptions(ctx, dismissed), ...tailorOptions(ctx, body, dismissed), ...dyeOptions(ctx, dismissed)]).map(view);
  const fixFor = (g: Gap) => ranked.find((o) => o.closes.includes(g.key)) ?? null;
  const gaps = ctx.gaps.map((g) => ({ ...g, fix: fixFor(g) }));

  const orphans: OrphanView[] = ctx.coverage.orphans.map((o) => {
    const rescues = ranked
      .filter((x) => x.kind === "buy" && x.rescued.includes(o.id))
      .sort((a, b) => a.costInr[0] + a.costInr[1] - (b.costInr[0] + b.costInr[1]) || b.value - a.value)
      .slice(0, 2);
    const dye = ranked.find((x) => x.kind === "dye" && x.itemId === o.id);
    return { ...o, imagePath: byId.get(o.id)?.imagePath ?? null, fixes: dye ? [...rescues, dye] : rescues };
  });

  const titleFor = (key: string) => {
    const staple = STAPLES.find((s) => s.key === key);
    if (staple) return staple.name;
    const [kind, id] = key.split(":");
    const name = byId.get(id ?? "")?.name ?? "a removed garment";
    return kind === "dye" ? `Dye ${name}` : `Tailor ${name}`;
  };

  const { usage: _usage, orphans: _orphans, ...coverage } = ctx.coverage;
  void _usage;
  void _orphans;
  const report: Omit<InvestReport, "narrative"> = {
    itemCount: ctx.items.length,
    hasProfile: body !== null,
    coverage,
    top: ranked.slice(0, 3),
    functional: gaps.filter((g) => g.functional),
    niceToHave: gaps.filter((g) => !g.functional),
    orphans,
    ideas: ranked.slice(3),
    tailorVsBuy: tailorVsBuy(ctx, body),
    dismissed: dismissals.map((d) => ({ key: d.key, title: titleFor(d.key), reason: d.reason })),
  };
  return { ...report, narrative: narrate(report) };
}
