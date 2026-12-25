"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  EMPTY_FILTERS,
  chipGroups,
  filtersToSearch,
  isGroupOn,
  kindCount,
  kindPicks,
  toggleGroup,
  withoutRefine,
  type ClosetFilters,
  type RefineKey,
} from "@/lib/wardrobe/filters";
import { FABRIC_OPTION_LABELS, OCCASION_LABELS, VISUAL_WEIGHT_LABELS, WEAR_TEST_LABELS } from "@/lib/wardrobe/taxonomy";
import { cn } from "@/lib/utils";

/** Small removable chip for an active filter under the header. */
const chipClass =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] whitespace-nowrap transition-colors hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function Count({ n, on }: { n: number; on: boolean }) {
  return <span className={cn("tabular-nums", on ? "opacity-80" : "text-muted-foreground")}>{n}</span>;
}

/** What each active refinement chip says. */
function refineChips(f: ClosetFilters): { key: RefineKey; label: string }[] {
  const chips: { key: RefineKey; label: string }[] = [];
  if (f.occasion) chips.push({ key: "occasion", label: OCCASION_LABELS[f.occasion] });
  if (f.visualWeight) chips.push({ key: "visualWeight", label: VISUAL_WEIGHT_LABELS[f.visualWeight] });
  if (f.fabricWeight) chips.push({ key: "fabricWeight", label: `${FABRIC_OPTION_LABELS.weight_tier[f.fabricWeight]} fabric` });
  if (f.status) chips.push({ key: "status", label: WEAR_TEST_LABELS[f.status] });
  if (f.tailoring) chips.push({ key: "tailoring", label: "Tailoring queue" });
  return chips;
}

/**
 * Closet filter state shared by the header kind buttons and the active-filter row under it.
 * Filters live in the URL.
 */
export function useClosetFilters(filters: ClosetFilters, selectedId: string | null) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const apply = (next: ClosetFilters) => startTransition(() => router.replace(`/closet${filtersToSearch(next, selectedId)}`, { scroll: false }));
  const clearAll = () => apply(EMPTY_FILTERS);
  return { filters, pending, apply, clearAll };
}

export type ClosetFilterState = ReturnType<typeof useClosetFilters>;

/** Beside the title: how many garments match (or that the list is updating). */
export function ResultCount({ state, count }: { state: ClosetFilterState; count: number }) {
  return (
    <p className="text-sm text-muted-foreground tabular-nums" role="status">
      {state.pending ? "Updating…" : `${count} ${count === 1 ? "garment" : "garments"}`}
    </p>
  );
}

/** In the header, before Filters: All / Tops / Bottoms / Shoes / Accessories you own. */
export function KindChips({ state, counts }: { state: ClosetFilterState; counts: Record<string, number> }) {
  const { filters, apply } = state;
  const groups = chipGroups(counts, filters);
  const noKind = filters.categories.length === 0 && filters.types.length === 0;
  if (groups.length < 2 && noKind) return null;

  // Same surface as the other header buttons: outlined when off, filled when on.
  return (
    <div role="group" aria-label="Filter by kind" className="flex flex-wrap items-center gap-2 border-border sm:mr-1 sm:border-r sm:pr-3">
      <Button variant={noKind ? "default" : "outline"} aria-pressed={noKind} onClick={() => apply({ ...filters, categories: [], types: [] })}>
        All
      </Button>
      {groups.map((g) => {
        const on = isGroupOn(filters, g);
        return (
          <Button key={g.id} variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => apply(toggleGroup(filters, g))}>
            {g.label}
            <Count n={kindCount(counts, g)} on={on} />
          </Button>
        );
      })}
    </div>
  );
}

/** Under the header: the narrower picks and refinements, each removable; only when there are some. */
export function ActiveFilters({ state }: { state: ClosetFilterState }) {
  const { filters, pending, apply, clearAll } = state;
  const picks = kindPicks(filters);
  const chips = refineChips(filters);
  if (picks.length === 0 && chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
      {picks.map((p) => (
        <button key={`kind-${p.label}`} type="button" className={cn(chipClass, "bg-secondary")} onClick={() => apply(p.remove)}>
          {p.label}
          <X aria-hidden className="size-3.5" />
          <span className="sr-only">(remove filter)</span>
        </button>
      ))}
      {chips.map((c) => (
        <button key={c.key} type="button" className={cn(chipClass, "bg-secondary")} onClick={() => apply(withoutRefine(filters, c.key))}>
          {c.label}
          <X aria-hidden className="size-3.5" />
          <span className="sr-only">(remove filter)</span>
        </button>
      ))}
      <Button variant="link" size="sm" className="h-8 px-1" onClick={clearAll}>
        Clear all
      </Button>
    </div>
  );
}
