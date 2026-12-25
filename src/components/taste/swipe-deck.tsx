"use client";

import { Undo2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { TasteTrait } from "@/lib/engine/taste";
import { garmentUrl, mediaUrl } from "@/lib/media/url";
import { cn } from "@/lib/utils";
import { SLOT_LABELS } from "@/lib/wear/vocab";
import type { DeckItem } from "@/lib/taste/store";

export type DeckCard = Omit<DeckItem, "features">;
export interface DeckState {
  pairs: { a: DeckCard; b: DeckCard }[];
  count: number;
  strength: number;
  traits: TasteTrait[];
}

const MIN = 10;
const FULL = 40;

export function SwipeDeck({ initial }: { initial: DeckState }) {
  const [state, setState] = useState(initial);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<number[]>([]); // indexes that recorded a swipe (not skips)
  const pair = state.pairs[index];

  const send = useCallback(
    async (init: RequestInit, url = "/api/taste/swipes") => {
      setBusy(true);
      try {
        const res = await fetch(url, init);
        if (!res.ok) {
          toast.error(res.status === 422 ? "That look changed. Skipping it." : "Couldn’t save. Try again.");
          return null;
        }
        return (await res.json()) as Pick<DeckState, "count" | "strength" | "traits">;
      } catch {
        toast.error("Lost contact with the app server.");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const pick = useCallback(
    async (side: "a" | "b") => {
      if (!pair || busy) return;
      const [winner, loser] = side === "a" ? [pair.a, pair.b] : [pair.b, pair.a];
      const r = await send({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ winner: winner.ref, loser: loser.ref }) });
      if (r) {
        setState((s) => ({ ...s, ...r }));
        setHistory((h) => [...h, index]);
      }
      setIndex((i) => i + 1);
    },
    [pair, busy, send, index],
  );

  const skip = useCallback(() => {
    if (pair && !busy) setIndex((i) => i + 1);
  }, [pair, busy]);

  async function undo() {
    if (!history.length || busy) return;
    const r = await send({ method: "DELETE" }, "/api/taste/swipes?last");
    if (!r) return;
    setState((s) => ({ ...s, ...r }));
    setIndex(history[history.length - 1]!);
    setHistory((h) => h.slice(0, -1));
  }

  async function more() {
    setBusy(true);
    try {
      const res = await fetch("/api/taste/deck", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setState((await res.json()) as DeckState);
      setIndex(0);
      setHistory([]);
    } catch {
      toast.error("Couldn’t load more pairs.");
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!window.confirm("Forget everything learned from your picks? This can’t be undone.")) return;
    const r = await send({ method: "DELETE" }, "/api/taste/swipes?all");
    if (!r) return;
    toast.success("Taste reset");
    setHistory([]);
    await more();
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, select, textarea, [role=dialog]") || e.metaKey || e.ctrlKey || e.altKey)) return;
      const action = e.key === "ArrowLeft" ? () => pick("a") : e.key === "ArrowRight" ? () => pick("b") : e.key === "ArrowDown" || e.key.toLowerCase() === "s" ? skip : null;
      if (!action) return;
      e.preventDefault();
      void action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pick, skip]);

  const toGo = Math.max(0, MIN - state.count);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14">
      <section aria-label="Which do you prefer?" className="grid content-start gap-5">
        {pair ? (
          <>
            <p className="flex items-baseline justify-between gap-4 text-sm text-muted-foreground">
              <span>
                Pair {index + 1} of {state.pairs.length}
              </span>
              <span className="hidden sm:inline">← or → to pick, S to skip</span>
            </p>
            <div className="grid grid-cols-2 gap-4 sm:gap-8">
              <Choice card={pair.a} side="Left" player="lead" disabled={busy} onPick={() => void pick("a")} />
              <Choice card={pair.b} side="Right" player="answer" disabled={busy} onPick={() => void pick("b")} />
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button type="button" variant="outline" onClick={skip} disabled={busy}>
                Can’t decide, skip
              </Button>
              <Button type="button" variant="ghost" onClick={undo} disabled={busy || !history.length}>
                <Undo2 aria-hidden />
                Undo
              </Button>
            </div>
          </>
        ) : state.pairs.length === 0 ? (
          <div className="grid max-w-xl gap-3 border-y border-border py-10">
            <p className="font-heading text-2xl">Not enough to compare yet</p>
            <p className="text-sm text-muted-foreground">
              The deck is built from complete outfits in your closet (top, bottom and shoes). Add a few more garments, or pin references, then
              come back.{" "}
              <Link href="/closet" className="text-foreground underline underline-offset-4">
                Go to the closet
              </Link>
            </p>
          </div>
        ) : (
          <div className="grid max-w-xl gap-4 border-y border-border py-10">
            <p className="font-heading text-2xl">That’s this round</p>
            <p className="text-sm text-muted-foreground">
              {toGo > 0 ? `${toGo} more picks and your taste starts shaping suggestions.` : "Your picks are already shaping outfit suggestions."}
            </p>
            <div>
              <Button type="button" onClick={more} disabled={busy}>
                Another round
              </Button>
            </div>
          </div>
        )}
      </section>

      <aside className="grid content-start gap-6" aria-labelledby="taste-heading">
        <div className="grid gap-2">
          <h2 id="taste-heading" className="font-heading text-2xl">
            What you lean towards
          </h2>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {state.count === 0
              ? "Pick a few pairs to start."
              : toGo > 0
                ? `${state.count} picks so far. Suggestions start using them after ${MIN}.`
                : state.strength < 1
                  ? `${state.count} picks. Your taste counts for ${Math.round(state.strength * 100)}% of its full say, reaching full strength at ${FULL}.`
                  : `${state.count} picks. Your taste is at full strength in outfit suggestions.`}
          </p>
          <div className="h-1.5 overflow-hidden rounded-none bg-secondary" aria-hidden>
            <span
              className="block h-full origin-left rounded-none bg-answer transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleX(${Math.min(1, state.count / FULL)})` }}
            />
          </div>
        </div>
        {state.traits.length > 0 ? (
          <ul className="grid gap-2">
            {state.traits.map((t) => (
              <li key={t.key} className="flex items-baseline justify-between gap-3 border-b border-border pb-2 text-sm">
                <span>{sentence(t.text)}</span>
                <span className="text-xs text-muted-foreground">{Math.abs(t.weight) >= 1 ? "strong" : "slight"}</span>
              </li>
            ))}
          </ul>
        ) : (
          state.count > 0 && <p className="text-sm text-muted-foreground">No clear pattern yet. Keep going.</p>
        )}
        <p className="text-xs text-pretty text-muted-foreground">
          Taste only nudges the order of outfits. Weather, fit and the occasion always come first.
        </p>
        {state.count > 0 && (
          <div>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto px-0 text-muted-foreground underline-offset-4 hover:text-foreground"
              onClick={reset}
              disabled={busy}
            >
              Reset what was learned
            </Button>
          </div>
        )}
      </aside>
    </div>
  );
}

/** The two looks are the two players: one keyed lead, one answer. Nothing else is drawn. */
const PLAYER = {
  lead: { bar: "border-t-lead", ink: "text-lead" },
  answer: { bar: "border-t-answer", ink: "text-answer" },
} as const;

function Choice({
  card,
  side,
  player,
  disabled,
  onPick,
}: {
  card: DeckCard;
  side: string;
  player: keyof typeof PLAYER;
  disabled: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      aria-label={`${side}: ${card.kind === "ref" ? `reference “${card.label}”` : card.pieces.map((p) => p.name).join(", ")}`}
      className={cn(
        "group grid content-start gap-3 rounded-sm text-left transition-opacity focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:opacity-60",
      )}
    >
      <div
        className={cn(
          "crt relative h-[min(52vh,34rem)] overflow-hidden rounded-md border-2 border-t-4 border-border bg-well transition-colors group-hover:border-muted-foreground",
          PLAYER[player].bar,
        )}
      >
        {card.kind === "ref" && card.imagePath ? (
          <Image src={mediaUrl(card.imagePath)} alt="" fill sizes="(min-width: 1024px) 30vw, 50vw" className="object-cover" />
        ) : (
          <div className="grid h-full grid-rows-[1.1fr_1.1fr_0.8fr]">
            {card.pieces.map((p) => (
              <div key={p.slot} className="relative">
                {p.imagePath ? (
                  <Image src={garmentUrl(p.imagePath)} alt="" fill sizes="(min-width: 1024px) 30vw, 50vw" className="object-contain p-2 cutout-shadow" />
                ) : (
                  <span className="absolute inset-0 grid place-items-center text-xs text-muted-foreground">{SLOT_LABELS[p.slot]}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      <span className="grid gap-0.5">
        <span className={cn("font-heading text-xl", PLAYER[player].ink)}>
          {side === "Left" ? "← " : ""}This one{side === "Right" ? " →" : ""}
        </span>
        <span className="line-clamp-2 text-xs text-muted-foreground">
          {card.kind === "ref" ? `Reference: ${card.label}` : card.pieces.map((p) => p.name).join(", ")}
        </span>
      </span>
    </button>
  );
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
