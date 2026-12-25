"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  EMPTY_FILTERS,
  KIND_GROUPS,
  activeFilterCount,
  chipGroups,
  filtersToSearch,
  isGroupOn,
  isOptionOn,
  kindCount,
  kindPicks,
  refineCount,
  toggleGroup,
  toggleOption,
  withoutRefine,
  type ClosetFilters,
  type RefineKey,
} from "@/lib/wardrobe/filters";
import {
  FABRIC_OPTION_LABELS,
  OCCASION_BANDS,
  OCCASION_LABELS,
  VISUAL_WEIGHTS,
  VISUAL_WEIGHT_LABELS,
  WEAR_TEST_LABELS,
  WEAR_TEST_STATUSES,
  WEIGHT_TIERS,
} from "@/lib/wardrobe/taxonomy";
import { cn } from "@/lib/utils";
import { selectClass } from "./field";

/** Small chip: kinds along the top, options in the Filters panel, active filters under the header. */
const chipClass =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] whitespace-nowrap transition-colors hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const chipOn = "border-primary bg-primary font-bold text-primary-foreground hover:border-primary";

function Count({ n, on }: { n: number; on: boolean }) {
  return <span className={cn("tabular-nums", on ? "opacity-80" : "text-muted-foreground")}>{n}</span>;
}

function FilterSelect<T extends string>({
  id,
  label,
  value,
  options,
  labels,
  anyLabel,
  onChange,
}: {
  id: string;
  label: string;
  value: T | null;
  options: readonly T[];
  labels: Record<T, string>;
  anyLabel: string;
  onChange: (v: T | null) => void;
}) {
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        name={id}
        className={cn(selectClass, "h-9 w-full text-sm")}
        value={value ?? ""}
        onChange={(e) => onChange((e.target.value || null) as T | null)}
      >
        <option value="">{anyLabel}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {labels[o]}
          </option>
        ))}
      </select>
    </div>
  );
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
 * Closet filter state shared by the header toolbar (Filters) and the chip rows under it.
 * Filters live in the URL.
 */
export function useClosetFilters(filters: ClosetFilters, selectedId: string | null) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const apply = (next: ClosetFilters) =>
    startTransition(() => router.replace(`/closet${filtersToSearch(next, selectedId)}`, { scroll: false }));
  const clearAll = () => apply(EMPTY_FILTERS);
  return { filters, pending, apply, clearAll };
}

export type ClosetFilterState = ReturnType<typeof useClosetFilters>;

/** Header toolbar: the Filters panel (kinds of garment, then the other refinements). */
export function FilterToolbar({ state, counts }: { state: ClosetFilterState; counts: Record<string, number> }) {
  const { filters, apply } = state;
  const active = refineCount(filters) + kindPicks(filters).length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="gap-2">
          <SlidersHorizontal aria-hidden />
          Filters
          {active > 0 && (
            <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground tabular-nums">
              {active}
              <span className="sr-only"> active</span>
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="grid w-[min(24rem,calc(100vw-2rem))] gap-5">
        {KIND_GROUPS.map((g) => {
          const groupOn = isGroupOn(filters, g);
          return (
            <fieldset key={g.id} className="grid gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <legend className="text-sm font-medium">{g.label}</legend>
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  aria-pressed={groupOn}
                  onClick={() => apply(toggleGroup(filters, g))}
                >
                  {groupOn ? `Clear ${g.label.toLowerCase()}` : `All ${g.label.toLowerCase()}`}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.options.map((o) => {
                  const on = isOptionOn(filters, o);
                  return (
                    <button key={o.key} type="button" className={cn(chipClass, on && chipOn)} aria-pressed={on} onClick={() => apply(toggleOption(filters, o))}>
                      {o.label}
                      <Count n={kindCount(counts, o.key)} on={on} />
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}

        <div className="grid gap-3 border-t border-border pt-4">
          <FilterSelect id="filter-occasion" label="Occasion" value={filters.occasion} options={OCCASION_BANDS} labels={OCCASION_LABELS} anyLabel="Any occasion" onChange={(v) => apply({ ...filters, occasion: v })} />
          <FilterSelect id="filter-weight" label="Pattern" value={filters.visualWeight} options={VISUAL_WEIGHTS} labels={VISUAL_WEIGHT_LABELS} anyLabel="Any pattern" onChange={(v) => apply({ ...filters, visualWeight: v })} />
          <FilterSelect id="filter-fabric" label="Fabric weight" value={filters.fabricWeight} options={WEIGHT_TIERS} labels={FABRIC_OPTION_LABELS.weight_tier} anyLabel="Any weight" onChange={(v) => apply({ ...filters, fabricWeight: v })} />
          <FilterSelect id="filter-status" label="Status" value={filters.status} options={WEAR_TEST_STATUSES} labels={WEAR_TEST_LABELS} anyLabel="All but archived" onChange={(v) => apply({ ...filters, status: v })} />
          <label className="flex cursor-pointer items-center gap-2 pt-1 text-sm">
            <input
              type="checkbox"
              name="tailoring"
              className="size-4 accent-foreground"
              checked={filters.tailoring}
              onChange={(e) => apply({ ...filters, tailoring: e.target.checked })}
            />
            Only pieces waiting for the tailor
          </label>
        </div>

        {activeFilterCount(filters) > 0 && (
          <Button variant="link" size="sm" className="justify-self-start px-0" onClick={state.clearAll}>
            Reset all filters
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Beside the title: how many garments match (or that the list is updating). */
export function ResultCount({ state, count }: { state: ClosetFilterState; count: number }) {
  return (
    <p className="text-sm text-muted-foreground tabular-nums" role="status">
      {state.pending ? "Updating…" : `${count} ${count === 1 ? "garment" : "garments"}`}
    </p>
  );
}

/** Under the header: Tops / Bottoms / Shoes / Accessories you own, and removable active filters. */
export function FilterChips({ state, counts }: { state: ClosetFilterState; counts: Record<string, number> }) {
  const { filters, pending, apply, clearAll } = state;
  const groups = chipGroups(counts, filters);
  const picks = kindPicks(filters);
  const chips = refineChips(filters);
  const noKind = filters.categories.length === 0 && filters.types.length === 0;
  const showGroups = groups.length > 1 || !noKind;
  const showActive = picks.length > 0 || chips.length > 0;
  if (!showGroups && !showActive) return null;

  return (
    <div className="grid gap-3" aria-busy={pending}>
      {showGroups && (
        <div role="group" aria-label="Filter by kind" className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
          <button
            type="button"
            className={cn(chipClass, noKind && chipOn)}
            aria-pressed={noKind}
            onClick={() => apply({ ...filters, categories: [], types: [] })}
          >
            All
          </button>
          {groups.map((g) => {
            const on = isGroupOn(filters, g);
            return (
              <button key={g.id} type="button" className={cn(chipClass, on && chipOn)} aria-pressed={on} onClick={() => apply(toggleGroup(filters, g))}>
                {g.label}
                <Count n={kindCount(counts, g)} on={on} />
              </button>
            );
          })}
        </div>
      )}

      {/* Narrower picks and refinements, each removable; only when there are some. */}
      {showActive && (
        <div className="flex flex-wrap items-center gap-2">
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
      )}
    </div>
  );
}
