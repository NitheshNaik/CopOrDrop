"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { EMPTY_FILTERS, activeFilterCount, filtersToSearch, type ClosetFilters } from "@/lib/wardrobe/filters";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  FABRIC_OPTION_LABELS,
  OCCASION_BANDS,
  OCCASION_LABELS,
  VISUAL_WEIGHTS,
  VISUAL_WEIGHT_LABELS,
  WEAR_TEST_LABELS,
  WEAR_TEST_STATUSES,
  WEIGHT_TIERS,
  isCategory,
} from "@/lib/wardrobe/taxonomy";
import { cn } from "@/lib/utils";
import { selectClass } from "./field";
import { pillClass } from "./item-form";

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
        className={cn(selectClass, "h-8 min-w-36 text-sm")}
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

export function FilterBar({
  filters,
  selectedId,
  resultCount,
  onPendingChange,
}: {
  filters: ClosetFilters;
  selectedId: string | null;
  resultCount: number;
  onPendingChange: (pending: boolean) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);
  const lastPushed = useRef(filters.q);

  useEffect(() => onPendingChange(pending), [pending, onPendingChange]);

  const apply = (next: ClosetFilters) =>
    startTransition(() => router.replace(`/closet${filtersToSearch(next, selectedId)}`, { scroll: false }));

  // Debounced search; only pushes when the text actually changed.
  useEffect(() => {
    const value = q.trim();
    if (value === lastPushed.current) return;
    const t = setTimeout(() => {
      lastPushed.current = value;
      apply({ ...filters, q: value });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const active = activeFilterCount(filters);

  return (
    <div className="grid gap-4" aria-busy={pending}>
      <div className="relative max-w-md">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <label htmlFor="closet-search" className="sr-only">
          Search garments by name
        </label>
        <Input
          id="closet-search"
          name="q"
          type="search"
          autoComplete="off"
          placeholder="Search by name…"
          className="pl-9"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <ToggleGroup
        type="multiple"
        value={filters.categories}
        onValueChange={(v) => apply({ ...filters, categories: v.filter(isCategory) })}
        aria-label="Filter by category"
        className="flex w-full flex-wrap gap-2"
        spacing={2}
      >
        {CATEGORIES.map((c) => (
          <ToggleGroupItem key={c} value={c} className={cn(pillClass, "min-h-8 py-1 text-[13px]")}>
            {CATEGORY_LABELS[c]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div className="flex flex-wrap items-end gap-3">
        <FilterSelect id="filter-occasion" label="Occasion" value={filters.occasion} options={OCCASION_BANDS} labels={OCCASION_LABELS} anyLabel="Any occasion" onChange={(v) => apply({ ...filters, occasion: v })} />
        <FilterSelect id="filter-weight" label="Pattern" value={filters.visualWeight} options={VISUAL_WEIGHTS} labels={VISUAL_WEIGHT_LABELS} anyLabel="Any pattern" onChange={(v) => apply({ ...filters, visualWeight: v })} />
        <FilterSelect id="filter-fabric" label="Fabric weight" value={filters.fabricWeight} options={WEIGHT_TIERS} labels={FABRIC_OPTION_LABELS.weight_tier} anyLabel="Any weight" onChange={(v) => apply({ ...filters, fabricWeight: v })} />
        <FilterSelect id="filter-status" label="Status" value={filters.status} options={WEAR_TEST_STATUSES} labels={WEAR_TEST_LABELS} anyLabel="All but archived" onChange={(v) => apply({ ...filters, status: v })} />
        <label className="flex h-8 cursor-pointer items-center gap-2 rounded-md border border-input px-3 text-sm has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50">
          <input
            type="checkbox"
            name="tailoring"
            className="size-4 accent-foreground"
            checked={filters.tailoring}
            onChange={(e) => apply({ ...filters, tailoring: e.target.checked })}
          />
          Tailoring queue
        </label>
        {active > 0 && (
          <Button
            variant="link"
            size="sm"
            className="h-8 px-1"
            onClick={() => {
              setQ("");
              lastPushed.current = "";
              apply(EMPTY_FILTERS);
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      <p className="text-sm text-muted-foreground tabular-nums" role="status">
        {pending ? "Updating…" : `${resultCount} ${resultCount === 1 ? "garment" : "garments"}`}
      </p>
    </div>
  );
}
