"use client";

import { ChevronLeft, ChevronRight, Lock, LockOpen, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { formatInrRange, plural } from "@/lib/invest/format";
import type { GhostView } from "@/lib/invest/ghosts";
import type { OutfitView, PieceView } from "@/lib/outfits/generate";
import { mediaUrl } from "@/lib/media/url";
import { swatchStyle } from "@/lib/ui/swatch";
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
  return (
    <div
      className="grid gap-3 [grid-template-areas:'layer_top_drape'_'layer_top_hat'_'socks_bottom_shoes'_'socks_bottom_shoes'] [grid-template-columns:1fr_1.3fr_1fr] [grid-template-rows:repeat(4,minmax(0,7.5rem))]"
      aria-busy={busy}
    >
      {BOARD_SLOTS.map((slot) => {
        const piece = outfit.pieces[slot];
        if (piece) {
          return (
            <SlotCard
              key={slot}
              slot={slot}
              piece={piece}
              locked={locks[slot] === piece.id}
              canSwap={(candidates[slot]?.length ?? 0) > 1}
              optional={OPTIONAL.has(slot)}
              busy={busy}
              actions={actions}
            />
          );
        }
        const ghost = ghosts.find((g) => g.slot === slot);
        if (ghost) return <GhostCard key={slot} ghost={ghost} />;
        if (addable.includes(slot)) {
          // Same two rows as a filled tile (picture, then caption) so the board's edges line up.
          return (
            <div key={slot} className={cn(AREAS[slot], "grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-1")}>
              <button
                type="button"
                disabled={busy}
                onClick={() => actions.onAdd(slot)}
                className="flex min-h-0 items-center justify-center gap-1.5 rounded-md border-2 border-dashed border-border text-sm text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
              >
                <Plus aria-hidden className="size-4" /> Add {SLOT_LABELS[slot].toLowerCase()}
              </button>
              <p aria-hidden className="text-xs text-muted-foreground">
                {SLOT_LABELS[slot]}, optional
              </p>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

export function GhostCard({ ghost, className }: { ghost: GhostView; className?: string }) {
  return (
    <Link
      href={`/invest#${ghost.stapleKey.replace(/[^a-z0-9]+/gi, "-")}`}
      className={cn(
        AREAS[ghost.slot],
        "group grid content-center justify-items-center gap-2 rounded-md border-2 border-dashed border-ember/60 p-3 text-center transition-colors hover:border-foreground/60 focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
    >
      <span aria-hidden className="size-8 rounded-full opacity-70 ring-1 ring-foreground/25" style={{ backgroundColor: ghost.hex }} />
      <span className="text-xs text-muted-foreground">Missing {SLOT_LABELS[ghost.slot].toLowerCase()}</span>
      <span className="text-sm text-balance">{ghost.name}</span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {ghost.slot === "layer" || ghost.slot === "drape" ? "finishes" : "unlocks"} {plural(ghost.looks, "look")}, {formatInrRange(ghost.costInr)}
      </span>
    </Link>
  );
}

function SlotCard({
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
    <figure className={cn(AREAS[slot], "group grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-1")}>
      <div
        className={cn("crt relative min-h-0 overflow-hidden rounded-md border-2 border-border bg-well transition-colors", locked && "border-primary")}
        style={swatchStyle(piece.hex)}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={piece.id}
            className="absolute inset-0"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
          >
            {piece.imagePath ? (
              <Image
                src={mediaUrl(piece.imagePath)}
                alt={piece.name}
                fill
                sizes={big ? "(min-width: 1024px) 26vw, 40vw" : "(min-width: 1024px) 16vw, 28vw"}
                className={cn("object-contain", big ? "p-4" : "p-2.5")}
              />
            ) : (
              <span className="flex h-full items-center justify-center p-3 text-center text-sm text-muted-foreground">{piece.name}</span>
            )}
          </motion.div>
        </AnimatePresence>
        <div className="absolute top-1.5 right-1.5 z-10 flex gap-1 opacity-100 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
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
          <div className="absolute inset-x-1.5 bottom-1.5 z-10 flex justify-between opacity-100 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
            <IconButton label={`Previous ${label.toLowerCase()}`} onClick={() => actions.onSwap(slot, -1)} disabled={busy}>
              <ChevronLeft />
            </IconButton>
            <IconButton label={`Next ${label.toLowerCase()}`} onClick={() => actions.onSwap(slot, 1)} disabled={busy}>
              <ChevronRight />
            </IconButton>
          </div>
        )}
        {locked && <Lock aria-hidden className="absolute top-2 left-2 z-10 size-3.5 text-primary lg:group-hover:hidden" />}
      </div>
      <figcaption className="flex min-w-0 items-baseline gap-1.5 text-sm">
        <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
        <span className="truncate">{piece.name}</span>
        {piece.trial && <span className="shrink-0 text-xs text-oxblood">trial</span>}
        {locked && <span className="sr-only"> (locked)</span>}
      </figcaption>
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
