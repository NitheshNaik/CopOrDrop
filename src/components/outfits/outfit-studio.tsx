"use client";

import { ChevronLeft, ChevronRight, RefreshCw, Shuffle } from "lucide-react";
import { MotionConfig } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { slotBlockedReason } from "@/lib/engine/slots";
import type { GenerateResult, OutfitView } from "@/lib/outfits/generate";
import { cn } from "@/lib/utils";
import { OCCASION_BANDS, OCCASION_LABELS, type OccasionBand } from "@/lib/wardrobe/taxonomy";
import { PageHeader } from "@/components/page-header";
import { SLOT_LABELS, SLOTS, type Slot, type StyleWeightKey } from "@/lib/wear/vocab";
import { DoorLogDialog } from "./door-log-dialog";
import { GhostCard, LookThumb, OutfitBoard, PieceList } from "./outfit-board";
import { WeatherBadge } from "./weather-badge";
import { ToneIcon, WhyDrawer } from "./why-drawer";

const OPTIONAL: Slot[] = ["layer", "drape", "socks", "hat"];
const LOOKS_PER_PAGE = 6;
const BREAKDOWN: { key: StyleWeightKey; label: string }[] = [
  { key: "proof", label: "Wear history" },
  { key: "color", label: "Colour" },
  { key: "weather", label: "Weather" },
  { key: "fit", label: "Fit" },
  { key: "freshness", label: "Rotation" },
  { key: "taste", label: "Your taste" },
  { key: "inspiration", label: "Reference" },
];
/** Shown only while in use: taste once learned, inspiration once a reference is picked. */
const OPTIONAL_ROWS = new Set<StyleWeightKey>(["taste", "inspiration"]);

type Locks = Partial<Record<Slot, string | null>>;

export function OutfitStudio({ initial, initialOccasion, initialIgnore }: { initial: GenerateResult; initialOccasion: OccasionBand; initialIgnore: boolean }) {
  const [inspiredBy, setInspiredBy] = useState<string | null>(initial.inspiredBy);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [occasion, setOccasion] = useState(initialOccasion);
  const [ignoreWeather, setIgnoreWeather] = useState(initialIgnore);
  const [locks, setLocks] = useState<Locks>({});
  const [result, setResult] = useState(initial);
  const [active, setActive] = useState(0);
  // "Other looks" shows LOOKS_PER_PAGE at a time; the page follows the chosen look.
  const [page, setPage] = useState(0);
  const choose = (i: number) => {
    setActive(i);
    setPage(Math.floor(i / LOOKS_PER_PAGE));
  };
  const [current, setCurrent] = useState<OutfitView | null>(initial.outfits[0] ?? null);
  const [busy, setBusy] = useState(false);

  async function request(body: { occasion: OccasionBand; ignore_weather: boolean; locks: Locks; inspired_by: string | null }): Promise<GenerateResult | null> {
    setBusy(true);
    try {
      const res = await fetch("/api/outfits", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) {
        toast.error("Couldn’t build outfits. Try again.");
        return null;
      }
      return (await res.json()) as GenerateResult;
    } catch {
      toast.error("Lost contact with the app server.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function generate(next: { occasion?: OccasionBand; ignore?: boolean; locks?: Locks; inspired?: string | null } = {}) {
    const o = next.occasion ?? occasion;
    const ig = next.ignore ?? ignoreWeather;
    const lk = next.locks ?? locks;
    const insp = next.inspired !== undefined ? next.inspired : inspiredBy;
    const params = new URLSearchParams({ occasion: o, ...(ig ? { indoor: "1" } : {}), ...(insp ? { inspired: insp } : {}) });
    window.history.replaceState(null, "", `/outfits?${params}`);
    const r = await request({ occasion: o, ignore_weather: ig, locks: lk, inspired_by: insp });
    if (!r) return;
    setResult(r);
    choose(0);
    setCurrent(r.outfits[0] ?? null);
  }

  /**
   * Shuffle: the engine is deterministic (same closet, occasion and weather give the same ranked
   * looks), so re-asking alone would land on the same first look. Rebuild the list (locks may
   * have changed), then step to the look after the current one, wrapping around.
   */
  async function shuffle() {
    const r = await request({ occasion, ignore_weather: ignoreWeather, locks, inspired_by: inspiredBy });
    if (!r) return;
    const at = current ? r.outfits.findIndex((o) => o.key === current.key) : -1;
    const next = r.outfits.length ? (at + 1) % r.outfits.length : 0;
    setResult(r);
    choose(next);
    setCurrent(r.outfits[next] ?? null);
  }

  /** Score exactly this combination (after a swap, add or remove) without reshuffling the rest. */
  async function rescore(pieces: Partial<Record<Slot, string | null>>) {
    const full: Locks = Object.fromEntries(SLOTS.map((s) => [s, pieces[s] ?? null]));
    const r = await request({ occasion, ignore_weather: ignoreWeather, locks: full, inspired_by: inspiredBy });
    if (r?.outfits[0]) setCurrent(r.outfits[0]);
  }

  const currentIds = (): Partial<Record<Slot, string | null>> => Object.fromEntries(SLOTS.map((s) => [s, current?.pieces[s]?.id ?? null]));

  const actions = {
    onSwap(slot: Slot, dir: 1 | -1) {
      const list = result.candidates[slot] ?? [];
      if (!list.length || !current) return;
      const idx = list.findIndex((p) => p.id === current.pieces[slot]?.id);
      const next = list[(idx + dir + list.length) % list.length]!;
      if (locks[slot] !== undefined) setLocks((l) => ({ ...l, [slot]: next.id }));
      void rescore({ ...currentIds(), [slot]: next.id });
    },
    onToggleLock(slot: Slot) {
      const id = current?.pieces[slot]?.id;
      if (!id) return;
      setLocks(({ [slot]: was, ...rest }) => (was === id ? rest : { ...rest, [slot]: id }));
    },
    onRemove(slot: Slot) {
      setLocks((l) => ({ ...l, [slot]: null }));
      void rescore({ ...currentIds(), [slot]: null });
    },
    onAdd(slot: Slot) {
      const first = result.candidates[slot]?.[0];
      if (!first) return;
      setLocks((l) => {
        const copy = { ...l };
        delete copy[slot];
        return copy;
      });
      void rescore({ ...currentIds(), [slot]: first.id });
    },
  };

  const addable = current
    ? OPTIONAL.filter(
        (s) =>
          !current.pieces[s] &&
          (result.candidates[s]?.length ?? 0) > 0 &&
          !slotBlockedReason(s, {
            topCategory: current.pieces.top?.category ?? null,
            shoeSubCategory: current.pieces.shoes?.subCategory ?? null,
            occasion,
          }),
      )
    : [];

  const lockedCount = Object.keys(locks).length;
  const pageCount = Math.ceil(result.outfits.length / LOOKS_PER_PAGE);

  return (
    <MotionConfig reducedMotion="user">
      <div className="grid gap-6">
        <PageHeader
          title="Outfits"
          actions={
            <div className="grid justify-items-end gap-3">
              <WeatherBadge
                weather={result.weather}
                ignored={ignoreWeather}
                disabled={busy}
                onIgnoredChange={(ig) => {
                  setIgnoreWeather(ig);
                  void generate({ ignore: ig });
                }}
              />
              <fieldset>
                <legend className="sr-only">Occasion</legend>
                <div className="flex flex-wrap gap-2">
                  {OCCASION_BANDS.map((o) => (
                    <label
                      key={o}
                      className={cn(
                        // Same press surface as the primary button: the chosen occasion is filled, the rest are outlined.
                        "press inline-flex h-9 cursor-pointer items-center rounded-md border-2 border-foreground px-3 text-sm font-bold whitespace-nowrap has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                        occasion === o ? "bg-primary text-primary-foreground" : "bg-transparent text-foreground hover:bg-paper-2",
                      )}
                    >
                      <input
                        type="radio"
                        name="occasion"
                        value={o}
                        className="sr-only"
                        checked={occasion === o}
                        onChange={() => {
                          setOccasion(o);
                          void generate({ occasion: o });
                        }}
                      />
                      {OCCASION_LABELS[o]}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          }
        />

        {/* Optional reference look, only when there are some. */}
        {result.inspirations.length > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-3 border-y border-border py-2.5 text-sm">
            <div className="flex items-center gap-3">
              <label htmlFor="inspired-by" className="text-muted-foreground">
                Inspired by
              </label>
              <select
                id="inspired-by"
                name="inspired_by"
                value={inspiredBy ?? ""}
                disabled={busy}
                title={inspiredBy ? "A gentle nudge: weather, fit and occasion still come first." : undefined}
                onChange={(e) => {
                  const v = e.target.value || null;
                  setInspiredBy(v);
                  void generate({ inspired: v });
                }}
                className="h-9 max-w-64 rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <option value="">No reference</option>
                {result.inspirations.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                    {r.weight === 1.5 ? " (favourite)" : r.weight === 0 ? " (muted)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {result.itemCount === 0 ? (
          <Empty>
            Your closet is empty.{" "}
            <Link href="/closet" className="underline underline-offset-4">
              Add garments
            </Link>{" "}
            to get outfits.
          </Empty>
        ) : !current ? (
          <div className="grid gap-6">
            <Empty>
              Nothing in the closet is tagged for {OCCASION_LABELS[occasion].toLowerCase()} yet. Set occasions on your garments in the{" "}
              <Link href="/closet" className="underline underline-offset-4">
                closet
              </Link>
              .
            </Empty>
            {result.ghosts.length > 0 && (
              <div className="grid max-w-3xl grid-cols-3 gap-3">
                {result.ghosts.map((g) => (
                  <GhostCard key={g.slot} ghost={g} className="min-h-44 [grid-area:auto]" />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-10 lg:grid-cols-[minmax(0,25rem)_24rem] lg:gap-12 xl:grid-cols-[minmax(0,25rem)_24rem_minmax(0,1fr)]">
            {/* Card | score and actions | other looks; below xl the other looks drop under the first two. */}
            <section aria-label="Current outfit" className="grid content-start gap-4">
              {result.missingSlots.length > 0 && (
                <p className="text-sm text-oxblood">
                  No {result.missingSlots.map((s) => SLOT_LABELS[s].toLowerCase()).join(" or ")} tagged for this occasion yet, so these looks are incomplete.
                </p>
              )}
              <OutfitBoard
                outfit={current}
                locks={locks}
                candidates={result.candidates}
                addable={addable}
                ghosts={result.ghosts}
                busy={busy}
                actions={actions}
              />
            </section>

            <aside className="grid content-start gap-6">
              <div className="grid gap-1">
                <p className="text-xs text-muted-foreground">
                  {current.stretch
                    ? "Stretch pick: a combination you haven’t tried"
                    : `Look ${active + 1} of ${result.outfits.filter((o) => !o.stretch).length}`}
                </p>
                <p className="flex items-baseline gap-2">
                  <span className="figure text-6xl text-answer">{Math.round(current.score)}</span>
                  <span className="text-sm text-muted-foreground">/ 100 match</span>
                </p>
              </div>

              <dl className="grid gap-2">
                {BREAKDOWN.map(({ key, label }) => {
                  const v = current.breakdown[key];
                  if (v === null && OPTIONAL_ROWS.has(key)) return null;
                  return (
                    <div key={key} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3 text-sm">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="h-1.5 overflow-hidden rounded-none bg-secondary" aria-hidden>
                        {v !== null && <span className="block h-full rounded-none bg-answer" style={{ width: `${Math.round(v * 100)}%` }} />}
                      </dd>
                      <dd className="text-right tabular-nums">{v === null ? <span className="text-muted-foreground">n/a</span> : Math.round(v * 100)}</dd>
                    </div>
                  );
                })}
              </dl>

              <ul className="grid gap-1.5">
                {current.reasons
                  .filter((r) => r.tone === "plus")
                  .slice(0, 3)
                  .map((r) => (
                    <li key={r.text} className="flex gap-2 text-sm text-pretty">
                      <ToneIcon tone={r.tone} />
                      <span>{r.text}</span>
                    </li>
                  ))}
              </ul>

              <div className="flex flex-wrap gap-2">
                <DoorLogDialog
                  outfit={current}
                  occasion={occasion}
                  weatherIgnored={ignoreWeather}
                  alternatives={result.candidates}
                  onLogged={() => startTransition(() => router.refresh())}
                />
                <WhyDrawer outfit={current} />
                <Button variant="ghost" onClick={() => void shuffle()} disabled={busy}>
                  {busy ? <RefreshCw aria-hidden className="animate-spin" /> : <Shuffle aria-hidden />}
                  {lockedCount ? `Shuffle around ${lockedCount} locked` : "Shuffle"}
                </Button>
              </div>

              <div className="grid gap-3 border-t border-border pt-5">
                <PieceList outfit={current} locks={locks} />
                <p className="text-xs text-muted-foreground">Hover a piece to swap it, lock it or take it off. Locked pieces stay put when you shuffle.</p>
              </div>
            </aside>

            {result.outfits.length > 1 && (
              <section
                aria-labelledby="alt-heading"
                className="grid content-start gap-3 border-t border-border pt-6 lg:col-span-2 xl:col-span-1 xl:border-t-0 xl:pt-0"
              >
                <h2 id="alt-heading" className="font-sans text-xs font-normal tracking-normal text-muted-foreground">
                  Other looks
                </h2>
                {/* Wraps into rows; the small inset keeps the cards' outline and offset shadow visible. */}
                <ul className="grid grid-cols-3 gap-4 pr-1 pb-1">
                  {result.outfits
                    .map((o, i) => (
                      <li key={o.key}>
                        <button
                          type="button"
                          aria-pressed={i === active}
                          onClick={() => {
                            choose(i);
                            setCurrent(o);
                          }}
                          className={cn(
                            // Same press surface as the buttons: outlined like "Why this works", filled like "Door log" when chosen.
                            "press grid w-full grid-cols-[minmax(0,1fr)] gap-1.5 rounded-md border-2 border-foreground p-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                            i === active ? "bg-primary text-primary-foreground" : "bg-transparent text-foreground hover:bg-paper-2",
                          )}
                        >
                          <LookThumb outfit={o} />
                          <span className="flex items-baseline justify-between gap-2 px-1 text-xs">
                            <span className="truncate">{o.stretch ? "Stretch: untried" : (o.pieces.top?.name ?? "Look")}</span>
                            <span className={cn("tabular-nums", i === active ? "opacity-80" : "text-muted-foreground")}>{Math.round(o.score)}</span>
                          </span>
                        </button>
                      </li>
                    ))
                    .slice(page * LOOKS_PER_PAGE, (page + 1) * LOOKS_PER_PAGE)}
                </ul>
                {pageCount > 1 && (
                  <nav aria-label="Other looks pages" className="flex items-center justify-between gap-3 pt-1">
                    <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                      <ChevronLeft aria-hidden /> Prev
                    </Button>
                    <div className="flex gap-1.5">
                      {Array.from({ length: pageCount }, (_, p) => (
                        <Button
                          key={p}
                          size="icon-sm"
                          variant={p === page ? "default" : "outline"}
                          aria-label={`Page ${p + 1}`}
                          aria-current={p === page ? "page" : undefined}
                          onClick={() => setPage(p)}
                          className="tabular-nums"
                        >
                          {p + 1}
                        </Button>
                      ))}
                    </div>
                    <Button variant="outline" size="sm" disabled={page >= pageCount - 1} onClick={() => setPage((p) => p + 1)}>
                      Next <ChevronRight aria-hidden />
                    </Button>
                  </nav>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </MotionConfig>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="max-w-prose py-16 text-lg text-pretty text-muted-foreground">{children}</p>;
}
