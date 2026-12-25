"use client";

import { MotionConfig } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ItemAiStatus } from "@/lib/ai/jobs";
import type { WardrobeItem } from "@/lib/db/schema";
import { filtersToSearch, type ClosetFilters } from "@/lib/wardrobe/filters";
import { cn } from "@/lib/utils";
import { AddItemDialog } from "./add-item-dialog";
import { ExportImportMenu } from "./export-import-menu";
import { FilterBar } from "./filter-bar";
import { ItemCard } from "./item-card";
import { ItemInspector } from "./item-inspector";
import { PageHeader } from "@/components/page-header";

const isNarrow = () => window.matchMedia("(max-width: 1023px)").matches;

const busy = (s: ItemAiStatus | undefined) =>
  Boolean(s && Object.values(s).some((j) => j && (j.status === "queued" || j.status === "running")));

/** While any visible item has AI work in flight, poll and refresh when results land. */
function useAiPolling(aiStatus: Record<string, ItemAiStatus>) {
  const router = useRouter();
  const busyIds = Object.keys(aiStatus).filter((id) => busy(aiStatus[id]));
  const key = busyIds.join(",");
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/ai/status?ids=${key}`, { cache: "no-store" });
        const body = (await res.json()) as { applied: number; statuses: Record<string, ItemAiStatus> };
        const stillBusy = key.split(",").some((id) => busy(body.statuses[id]));
        if (!cancelled && (body.applied > 0 || !stillBusy)) router.refresh();
      } catch {
        // Server restarting; try again next tick.
      }
    }, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [key, router]);
}

export function ClosetView({
  items,
  filters,
  selected,
  totalCount,
  aiStatus,
}: {
  items: WardrobeItem[];
  filters: ClosetFilters;
  selected: WardrobeItem | null;
  totalCount: number;
  aiStatus: Record<string, ItemAiStatus>;
}) {
  useAiPolling(aiStatus);
  const [pending, setPending] = useState(false);
  const onPendingChange = useCallback((p: boolean) => setPending(p), []);
  const listScroll = useRef(0);
  const lastSelected = useRef<string | null>(null);

  // Phones show list and record separately: remember list position, restore on return.
  useEffect(() => {
    if (selected) {
      lastSelected.current = selected.id;
      if (isNarrow()) window.scrollTo({ top: 0 });
    } else if (lastSelected.current) {
      const id = lastSelected.current;
      lastSelected.current = null;
      if (isNarrow()) window.scrollTo({ top: listScroll.current });
      document.getElementById(`card-${id}`)?.focus({ preventScroll: true });
    }
  }, [selected]);

  const index = selected ? items.findIndex((i) => i.id === selected.id) : -1;
  const nextId = index >= 0 ? (items[index + 1] ?? items[index - 1])?.id ?? null : null;

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={cn(
          "mx-auto grid max-w-[1440px] gap-10 px-5 py-10 sm:px-8 lg:gap-12",
          selected && "lg:grid-cols-[minmax(0,1fr)_420px]",
        )}
      >
        <section aria-labelledby="closet-title" className={cn("grid content-start gap-8", selected && "max-lg:hidden")}>
          <PageHeader
            id="closet-title"
            title="Closet"
            description={
              totalCount > 0 ? (
                <span className="tabular-nums">
                  {totalCount} {totalCount === 1 ? "piece" : "pieces"}, each with its photo, measurements and wear history
                </span>
              ) : (
                "Everything you own, photographed and measured, on this computer only."
              )
            }
            actions={
              <>
                {totalCount > 0 && <AddItemDialog filters={filters} />}
                <ExportImportMenu />
              </>
            }
          />

          {totalCount === 0 ? (
            <div className="grid justify-items-start gap-4 border-t border-border pt-8 [&>*]:max-w-lg">
              <h2 className="text-2xl font-normal">Start with one garment</h2>
              <p className="text-muted-foreground">
                Add a photo, pick a category and give it a name. Everything stays on this computer. Measurements and
                fabric details can come later.
              </p>
              <div>
                <AddItemDialog filters={filters} triggerLabel="Add your first garment" />
              </div>
            </div>
          ) : (
            <>
              <FilterBar filters={filters} selectedId={selected?.id ?? null} resultCount={items.length} onPendingChange={onPendingChange} />
              {items.length === 0 ? (
                <p className="border-t border-border pt-8 text-muted-foreground">
                  Nothing matches these filters. Remove one or clear them all.
                </p>
              ) : (
                <ul
                  aria-label="Garments"
                  className={cn(
                    "grid grid-cols-2 gap-x-4 gap-y-8 transition-opacity sm:grid-cols-3 xl:grid-cols-4",
                    selected ? "lg:grid-cols-3 xl:grid-cols-4" : "lg:grid-cols-4 xl:grid-cols-5",
                    pending && "opacity-60",
                  )}
                >
                  {items.map((item, i) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      href={`/closet${filtersToSearch(filters, item.id)}`}
                      selected={item.id === selected?.id}
                      eager={i < 8}
                      ai={aiStatus[item.id]}
                      onOpen={() => {
                        listScroll.current = window.scrollY;
                      }}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        {selected && (
          <aside aria-label="Garment details" className="lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
            <ItemInspector key={selected.id} item={selected} filters={filters} nextId={nextId} ai={aiStatus[selected.id]} />
          </aside>
        )}
      </div>
    </MotionConfig>
  );
}
