"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import type { ItemAiStatus } from "@/lib/ai/jobs";
import type { WardrobeItem } from "@/lib/db/schema";
import { filtersToSearch, type ClosetFilters } from "@/lib/wardrobe/filters";
import { cn } from "@/lib/utils";
import { AddItemDialog } from "./add-item-dialog";
import { ActiveFilters, KindChips, ResultCount, useClosetFilters } from "./filter-bar";
import { ItemCard } from "./item-card";
import { ItemInspector } from "./item-inspector";
import { PageHeader } from "@/components/page-header";

const NARROW = "(max-width: 1023px)";
/** Phones and small tablets: the details panel covers the whole screen. */
const useNarrow = () =>
  useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(NARROW);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );

const EASE = [0.16, 1, 0.3, 1] as const;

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
  selected: loaded,
  totalCount,
  kindCounts,
  aiStatus,
}: {
  items: WardrobeItem[];
  filters: ClosetFilters;
  selected: WardrobeItem | null;
  totalCount: number;
  kindCounts: Record<string, number>;
  aiStatus: Record<string, ItemAiStatus>;
}) {
  useAiPolling(aiStatus);
  const router = useRouter();
  const narrow = useNarrow();
  // The open garment follows the URL in the browser. Every listed garment is already loaded, so
  // opening one needs no server round trip; `loaded` covers links to a garment outside the list.
  const openId = useSearchParams().get("item");
  const selected = openId ? (items.find((i) => i.id === openId) ?? (loaded?.id === openId ? loaded : null)) : null;
  const selectedId = selected?.id ?? null;

  const filterState = useClosetFilters(filters, selectedId);
  const pending = filterState.pending;
  /** Which way the panel's content moves: 1 next, -1 previous, 0 opening. */
  const [direction, setDirection] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = selectedId !== null && editingId === selectedId;
  const unsaved = useRef(false);

  const index = items.findIndex((i) => i.id === selectedId);
  const previous = index > 0 ? items[index - 1]! : null;
  const next = index >= 0 ? (items[index + 1] ?? null) : null;

  function show(id: string | null) {
    const to = items.findIndex((i) => i.id === id);
    setDirection(selectedId && id && index >= 0 && to >= 0 ? Math.sign(to - index) : 0);
    setEditingId(null);
    unsaved.current = false;
    window.history.replaceState(null, "", `/closet${filtersToSearch(filters, id)}`);
  }

  /** Open, switch or close, asking first if an edit would be lost. */
  function select(id: string | null) {
    if (id === selectedId) return;
    if (editing && unsaved.current && !window.confirm("Leave without saving your changes?")) return;
    show(id);
  }

  // Keyboard and screen readers follow the panel in, and go back to the card on the way out.
  const wasOpen = useRef(selectedId);
  useEffect(() => {
    const before = wasOpen.current;
    wasOpen.current = selectedId;
    if (selectedId && !before) document.getElementById("inspector-title")?.focus({ preventScroll: true });
    else if (!selectedId && before) document.getElementById(`card-${before}`)?.focus({ preventScroll: true });
  }, [selectedId]);

  // Full-screen panel: the list behind it stays where it was.
  const covered = narrow && selectedId !== null;
  useEffect(() => {
    if (!covered) return;
    const root = document.documentElement;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = "";
    };
  }, [covered]);

  const onEscape = useRef(() => {});
  useEffect(() => {
    onEscape.current = () => {
      if (selectedId && !editing) select(null);
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // A dialog or menu on top gets Escape first.
      if (document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"]')) return;
      onEscape.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8">
        <section aria-labelledby="closet-title" className="grid content-start gap-8" inert={covered}>
          <PageHeader
            id="closet-title"
            title="Closet"
            titleAside={totalCount > 0 ? <ResultCount state={filterState} count={items.length} /> : undefined}
            actions={
              totalCount > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <KindChips state={filterState} counts={kindCounts} />
                  <AddItemDialog filters={filters} />
                </div>
              )
            }
          />

          {totalCount === 0 ? (
            <div className="grid justify-items-start gap-4 border-t border-border pt-8 [&>*]:max-w-lg">
              <h2 className="text-2xl">Start with one garment</h2>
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
              <ActiveFilters state={filterState} />
              {items.length === 0 ? (
                <p className="border-t border-border pt-8 text-muted-foreground">
                  Nothing matches these filters. Remove one or clear them all.
                </p>
              ) : (
                <ul
                  aria-label="Garments"
                  className={cn(
                    "grid grid-cols-2 gap-x-4 gap-y-8 transition-opacity sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
                    pending && "opacity-60",
                  )}
                >
                  {items.map((item, i) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      href={`/closet${filtersToSearch(filters, item.id)}`}
                      selected={item.id === selectedId}
                      eager={i < 8}
                      ai={aiStatus[item.id]}
                      onOpen={() => select(item.id)}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

      </div>

      <AnimatePresence initial={false}>
        {selected && (
          <motion.aside
            key="details"
            aria-label="Garment details"
            initial={{ x: "102%" }}
            animate={{ x: 0, transition: { duration: 0.42, ease: EASE } }}
            exit={{ x: "102%", transition: { duration: 0.24, ease: [0.5, 0, 0.75, 0] } }}
            className="fixed inset-y-0 right-0 z-40 flex w-full flex-col bg-background lg:w-[480px] lg:border-l-2 lg:border-foreground lg:shadow-[-8px_0_0_color-mix(in_oklab,var(--shade)_12%,transparent)]"
          >
            <div className="flex h-14 shrink-0 items-center gap-1 border-b-2 border-border bg-paper-2 px-3">
              {index >= 0 && (
                <>
                  <Button variant="ghost" size="icon" aria-label="Previous garment" disabled={!previous || editing} onClick={() => previous && select(previous.id)}>
                    <ChevronLeft aria-hidden />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label="Next garment" disabled={!next || editing} onClick={() => next && select(next.id)}>
                    <ChevronRight aria-hidden />
                  </Button>
                  <p className="ml-1 text-sm text-muted-foreground tabular-nums" aria-live="polite">
                    {index + 1} of {items.length}
                  </p>
                </>
              )}
              <Button variant="ghost" size="icon" className="ml-auto" aria-label="Close details" onClick={() => select(null)}>
                <X aria-hidden />
              </Button>
            </div>
            <ItemInspector
              key={selected.id}
              item={selected}
              ai={aiStatus[selected.id]}
              direction={direction}
              editing={editing}
              onEditingChange={(on) => {
                unsaved.current = false;
                setEditingId(on ? selected.id : null);
              }}
              onDraftChange={() => {
                unsaved.current = true;
              }}
              onDeleted={() => {
                show((next ?? previous)?.id ?? null);
                router.refresh();
              }}
              onRestored={(id) => {
                show(id);
                router.refresh();
              }}
            />
          </motion.aside>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
