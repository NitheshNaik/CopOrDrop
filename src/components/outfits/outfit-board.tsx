"use client";

import { ChevronLeft, ChevronRight, Lock, LockOpen, Plus, X } from "lucide-react";
import { motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { formatInrRange, plural } from "@/lib/invest/format";
import type { GhostView } from "@/lib/invest/ghosts";
import type { OutfitView, PieceView } from "@/lib/outfits/generate";
import { garmentUrl } from "@/lib/media/url";
import { cn } from "@/lib/utils";
import { SLOT_LABELS, type Slot } from "@/lib/wear/vocab";

const AREAS: Record<Slot, string> = {
  layer: "[grid-area:layer]",
  top: "[grid-area:top]",
  hat: "[grid-area:hat]",
  drape: "[grid-area:drape]",
  bottom: "[grid-area:bottom]",
  socks: "[grid-area:socks]",
  shoes: "[grid-area:shoes]",
};

const OPTIONAL: ReadonlySet<Slot> = new Set(["layer", "drape", "socks", "hat"]);
const BOARD_SLOTS: Slot[] = ["hat", "layer", "top", "drape", "bottom", "socks", "shoes"];

export interface BoardActions {
  onSwap: (slot: Slot, dir: 1 | -1) => void;
  onToggleLock: (slot: Slot) => void;
  onRemove: (slot: Slot) => void;
  onAdd: (slot: Slot) => void;
}

/**
 * Size limits per piece on the look card (share of the card's width, and a height cap). Each
 * cut-out keeps its own shape inside these, so pieces can sit flush against each other.
 */
const SIZE: Record<Slot, { w: string; h: string }> = {
  hat: { w: "26%", h: "4rem" },
  layer: { w: "26%", h: "10.5rem" },
  top: { w: "64%", h: "13rem" },
  drape: { w: "26%", h: "10.5rem" },
  bottom: { w: "54%", h: "17.5rem" },
  socks: { w: "18%", h: "4.5rem" },
  shoes: { w: "44%", h: "5.75rem" },
};

export function OutfitBoard({
  outfit,
  locks,
  candidates,
  addable,
  ghosts = [],
  busy,
  actions,
}: {
  outfit: OutfitView;
  locks: Partial<Record<Slot, string | null>>;
  candidates: Partial<Record<Slot, PieceView[]>>;
  /** Empty optional slots that may be added to this outfit. */
  addable: Slot[];
  /** Staples that would fill empty slots. */
  ghosts?: GhostView[];
  busy: boolean;
  actions: BoardActions;
}) {
  const piece = (slot: Slot) => {
    const p = outfit.pieces[slot];
    if (p) {
      return (
        <SlotPiece
          key={slot}
          slot={slot}
          piece={p}
          locked={locks[slot] === p.id}
          canSwap={(candidates[slot]?.length ?? 0) > 1}
          optional={OPTIONAL.has(slot)}
          busy={busy}
          actions={actions}
        />
      );
    }
    const ghost = ghosts.find((g) => g.slot === slot);
    return ghost ? <GhostCard key={slot} ghost={ghost} compact className="h-28" style={{ width: SIZE[slot].w }} /> : null;
  };

  // Rows touch: a small negative margin eats the cut-outs' own transparent padding.
  return (
    <div className="grid w-full max-w-[25rem] gap-3">
      <div className="flex flex-col items-center rounded-xl bg-paper-2 px-4 py-5" aria-busy={busy}>
        {piece("hat")}
        {/* The shirt hangs a little over the waistband (drawn on top), like a real flat lay. */}
        <div className="relative z-[1] flex w-full items-end justify-center gap-1">{[piece("layer"), piece("top"), piece("drape")]}</div>
        <div className="-mt-[44px] flex w-full justify-center">{piece("bottom")}</div>
        <div className="-mt-2 flex w-full items-start justify-center gap-1">{[piece("socks"), piece("shoes")]}</div>
      </div>

      {addable.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {addable.map((slot) => (
            <button
              key={slot}
              type="button"
              disabled={busy}
              onClick={() => actions.onAdd(slot)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-[13px] text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            >
              <Plus aria-hidden className="size-3.5" /> Add {SLOT_LABELS[slot].toLowerCase()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function GhostCard({ ghost, className, compact, style }: { ghost: GhostView; className?: string; compact?: boolean; style?: React.CSSProperties }) {
  return (
    <Link
      style={style}
      href={`/invest#${ghost.stapleKey.replace(/[^a-z0-9]+/gi, "-")}`}
      className={cn(
        AREAS[ghost.slot],
        "group grid min-h-0 content-center justify-items-center gap-2 rounded-md border-2 border-dashed border-lead/60 p-3 text-center transition-colors hover:border-foreground/60 focus-visible:outline-2 focus-visible:outline-ring",
        compact && "gap-1 overflow-hidden p-2",
        className,
      )}
    >
      <span aria-hidden className="size-8 rounded-full opacity-70 ring-1 ring-foreground/25" style={{ backgroundColor: ghost.hex }} />
      <span className="text-xs text-muted-foreground">Missing {SLOT_LABELS[ghost.slot].toLowerCase()}</span>
      <span className="text-sm text-balance">{ghost.name}</span>
      <span className={cn("text-xs text-muted-foreground tabular-nums", compact && "sr-only")}>
        {ghost.slot === "layer" || ghost.slot === "drape" ? "finishes" : "unlocks"} {plural(ghost.looks, "look")}, {formatInrRange(ghost.costInr)}
      </span>
    </Link>
  );
}

/** The look's pieces by name (Top · Blue Shirt …), with trial and locked marks. */
export function PieceList({ outfit, locks }: { outfit: OutfitView; locks: Partial<Record<Slot, string | null>> }) {
  return (
    <ul className="grid gap-1 text-sm">
      {BOARD_SLOTS.filter((slot) => outfit.pieces[slot]).map((slot) => {
        const piece = outfit.pieces[slot]!;
        return (
          <li key={slot} className="flex min-w-0 items-baseline gap-2">
            <span className="w-14 shrink-0 text-xs text-muted-foreground">{SLOT_LABELS[slot]}</span>
            <span className="truncate">{piece.name}</span>
            {piece.trial && <span className="shrink-0 text-xs text-oxblood">trial</span>}
            {locks[slot] === piece.id && <Lock aria-label="locked" className="size-3 shrink-0 text-primary" />}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The look card in miniature, for the "Other looks" row: same stack and proportions as the full
 * card (SIZE), heights scaled to the thumbnail. Purely visual; the button around it is the control.
 */
export function LookThumb({ outfit, scale = 0.275 }: { outfit: OutfitView; scale?: number }) {
  const one = (slot: Slot) => {
    const p = outfit.pieces[slot];
    if (!p?.imagePath) return null;
    return (
      <span key={slot} className="flex justify-center" style={{ width: SIZE[slot].w }}>
        <Image
          src={garmentUrl(p.imagePath)}
          alt=""
          width={300}
          height={400}
          sizes="96px"
          className="block h-auto w-auto max-w-full object-contain"
          style={{ maxHeight: `calc(${SIZE[slot].h} * ${scale})` }}
        />
      </span>
    );
  };
  return (
    <span className="flex aspect-[5/7] w-full min-w-0 flex-col items-center justify-center overflow-hidden rounded-lg bg-paper-2 px-2 py-2">
      {one("hat")}
      <span className="relative z-[1] flex w-full items-end justify-center gap-0.5">{[one("layer"), one("top"), one("drape")]}</span>
      <span className="-mt-[15px] flex w-full justify-center">{one("bottom")}</span>
      <span className="-mt-0.5 flex w-full items-start justify-center gap-0.5">{[one("socks"), one("shoes")]}</span>
    </span>
  );
}

function SlotPiece({
  slot,
  piece,
  locked,
  canSwap,
  optional,
  busy,
  actions,
}: {
  slot: Slot;
  piece: PieceView;
  locked: boolean;
  canSwap: boolean;
  optional: boolean;
  busy: boolean;
  actions: BoardActions;
}) {
  const label = SLOT_LABELS[slot];
  const big = slot === "top" || slot === "bottom";
  return (
    <figure
      className={cn("group relative flex justify-center rounded-md focus-within:ring-2 focus-within:ring-ring/40", locked && "ring-2 ring-primary/60")}
      style={{ width: SIZE[slot].w }}
    >
      <motion.div
        key={piece.id}
        className="flex justify-center"
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
      >
        {piece.imagePath ? (
          <Image
            // Cleaned and cropped: margins or stray marks would leave gaps between pieces.
            src={garmentUrl(piece.imagePath)}
            alt={`${label}: ${piece.name}`}
            width={600}
            height={800}
            sizes={big || slot === "shoes" ? "(min-width: 1024px) 18rem, 60vw" : "(min-width: 1024px) 9rem, 30vw"}
            className="block h-auto w-auto max-w-full object-contain"
            style={{ maxHeight: SIZE[slot].h }}
          />
        ) : (
          <span className="flex h-24 items-center justify-center p-2 text-center text-sm text-muted-foreground">{piece.name}</span>
        )}
      </motion.div>
      <div className="absolute top-0 right-0 z-10 flex gap-1 opacity-100 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
        <IconButton label={locked ? `Unlock ${label.toLowerCase()}` : `Lock ${label.toLowerCase()}`} pressed={locked} onClick={() => actions.onToggleLock(slot)} disabled={busy}>
          {locked ? <Lock /> : <LockOpen />}
        </IconButton>
        {optional && (
          <IconButton label={`Remove ${label.toLowerCase()}`} onClick={() => actions.onRemove(slot)} disabled={busy}>
            <X />
          </IconButton>
        )}
      </div>
      {canSwap && (
        <div className="absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 justify-between opacity-100 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
          <IconButton label={`Previous ${label.toLowerCase()}`} onClick={() => actions.onSwap(slot, -1)} disabled={busy}>
            <ChevronLeft />
          </IconButton>
          <IconButton label={`Next ${label.toLowerCase()}`} onClick={() => actions.onSwap(slot, 1)} disabled={busy}>
            <ChevronRight />
          </IconButton>
        </div>
      )}
    </figure>
  );
}

function IconButton({
  label,
  pressed,
  onClick,
  disabled,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className="flex size-8 items-center justify-center rounded-sm border-2 border-border bg-paper-2 text-foreground transition-colors hover:border-foreground aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 [&_svg]:size-4"
    >
      {children}
    </button>
  );
}
