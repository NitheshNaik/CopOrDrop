"use client";

import { DoorOpen } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/closet/field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { OutfitView, PieceView } from "@/lib/outfits/generate";
import type { OccasionBand } from "@/lib/wardrobe/taxonomy";
import { cn } from "@/lib/utils";
import {
  FIT_FEEDBACK,
  FIT_FEEDBACK_LABELS,
  SLOT_LABELS,
  WEAR_OUTCOME_LABELS,
  WEAR_OUTCOMES,
  type FitFeedback,
  type Slot,
  type WearOutcome,
} from "@/lib/wear/vocab";

export function DoorLogDialog({
  outfit,
  occasion,
  weatherIgnored,
  alternatives,
  onLogged,
}: {
  outfit: OutfitView;
  occasion: OccasionBand;
  weatherIgnored: boolean;
  alternatives: Partial<Record<Slot, PieceView[]>>;
  onLogged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<WearOutcome>("wore_no_edits");
  const [replacement, setReplacement] = useState("");
  const [feedback, setFeedback] = useState<Partial<Record<string, FitFeedback>>>({});
  const [photo, setPhoto] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const swapSlot: Slot | null = outcome === "swapped_top" ? "top" : outcome === "changed_shoes" ? "shoes" : null;
  const pieces = Object.entries(outfit.pieces) as [Slot, PieceView][];
  const swapOptions = swapSlot ? (alternatives[swapSlot] ?? []).filter((p) => p.id !== outfit.pieces[swapSlot]?.id) : [];

  const reset = () => {
    setOutcome("wore_no_edits");
    setReplacement("");
    setFeedback({});
    setPhoto(null);
    setNote("");
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const items = pieces.flatMap(([slot, p]) => {
      if (swapSlot === slot) {
        return [{ item_id: p.id, slot, fit_feedback: null, rejected: true }];
      }
      return [{ item_id: p.id, slot, fit_feedback: feedback[p.id] ?? null, rejected: false }];
    });
    if (swapSlot && replacement) items.push({ item_id: replacement, slot: swapSlot, fit_feedback: feedback[replacement] ?? null, rejected: false });

    const body = new FormData();
    body.set("log", JSON.stringify({ occasion, outcome, weather_ignored: weatherIgnored, note: note.trim() || null, items }));
    if (photo) body.set("photo", photo);
    setSaving(true);
    try {
      const res = await fetch("/api/wear-logs", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { id?: string; error?: string; errors?: Record<string, string> };
      if (!res.ok || !json.id) {
        toast.error(json.error ?? Object.values(json.errors ?? {})[0] ?? "Couldn’t save the door log.");
        return;
      }
      setOpen(false);
      reset();
      onLogged();
      const id = json.id;
      toast.success("Logged. Wear counts updated.", {
        action: {
          label: "Undo",
          onClick: async () => {
            const r = await fetch(`/api/wear-logs/${id}`, { method: "DELETE" });
            if (r.ok) {
              toast("Door log removed");
              onLogged();
            } else toast.error("Couldn’t undo.");
          },
        },
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <DoorOpen aria-hidden /> Door log
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="font-serif text-3xl font-normal">Door log</DialogTitle>
            <DialogDescription>What actually went out the door? Real wear beats any score.</DialogDescription>
          </DialogHeader>

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">How did it go?</legend>
            <div className="grid grid-cols-2 gap-2">
              {WEAR_OUTCOMES.map((o) => (
                <label
                  key={o}
                  className={cn(
                    "cursor-pointer rounded-md border px-3 py-2 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    outcome === o ? "border-foreground bg-accent" : "border-border hover:border-foreground/40",
                  )}
                >
                  <input
                    type="radio"
                    name="outcome"
                    value={o}
                    className="sr-only"
                    checked={outcome === o}
                    onChange={() => {
                      setOutcome(o);
                      setReplacement("");
                    }}
                  />
                  {WEAR_OUTCOME_LABELS[o]}
                </label>
              ))}
            </div>
          </fieldset>

          {swapSlot && (
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Which {swapSlot === "top" ? "top" : "shoes"} did you wear instead? (optional)</span>
              <select name="replacement" className={selectClass} value={replacement} onChange={(e) => setReplacement(e.target.value)}>
                <option value="">Something not in the closet / skip</option>
                {swapOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Fit check (optional)</legend>
            <ul className="grid gap-2">
              {pieces
                .filter(([slot]) => slot !== swapSlot)
                .map(([slot, p]) => (
                  <li key={p.id} className="grid grid-cols-[1fr_10rem] items-center gap-3 text-sm">
                    <label htmlFor={`fb-${p.id}`} className="min-w-0 truncate">
                      <span className="text-muted-foreground">{SLOT_LABELS[slot]}:</span> {p.name}
                    </label>
                    <select
                      id={`fb-${p.id}`}
                      className={selectClass}
                      value={feedback[p.id] ?? ""}
                      onChange={(e) => setFeedback((f) => ({ ...f, [p.id]: (e.target.value || undefined) as FitFeedback | undefined }))}
                    >
                      <option value="">No comment</option>
                      {FIT_FEEDBACK.map((f) => (
                        <option key={f} value={f}>
                          {FIT_FEEDBACK_LABELS[f]}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
            </ul>
          </fieldset>

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Mirror photo (optional)</span>
            <input
              type="file"
              name="photo"
              accept="image/jpeg,image/png,image/webp"
              className="text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:text-sm"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
            />
            <span className="text-xs text-muted-foreground">Kept on this laptop; location and camera data are removed.</span>
          </label>

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Note (optional)</span>
            <Textarea name="note" rows={2} maxLength={280} autoComplete="off" placeholder="e.g. got compliments, collar wilted by noon…" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>

          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save door log"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
