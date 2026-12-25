"use client";

import { Minus, Plus, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Reason } from "@/lib/engine/solver";
import type { OutfitView } from "@/lib/outfits/generate";

const GROUPS: { kind: Reason["kind"]; label: string }[] = [
  { kind: "proof", label: "Wear history" },
  { kind: "color", label: "Colour" },
  { kind: "weather", label: "Weather" },
  { kind: "fit", label: "Fit" },
  { kind: "freshness", label: "Rotation" },
  { kind: "taste", label: "Your taste" },
  { kind: "inspiration", label: "Reference" },
  { kind: "rule", label: "Styling rules" },
];

export function ToneIcon({ tone }: { tone: Reason["tone"] }) {
  const Icon = tone === "plus" ? Plus : tone === "minus" ? Minus : Info;
  return (
    <>
      <Icon
        aria-hidden
        className={
          tone === "plus"
            ? "mt-0.5 size-3.5 shrink-0 text-sage"
            : tone === "minus"
              ? "mt-0.5 size-3.5 shrink-0 text-oxblood"
              : "mt-0.5 size-3.5 shrink-0 text-muted-foreground"
        }
      />
      <span className="sr-only">{tone === "plus" ? "Works: " : tone === "minus" ? "Watch out: " : "Note: "}</span>
    </>
  );
}

export function WhyDrawer({ outfit }: { outfit: OutfitView }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Why this works</Button>
      </DialogTrigger>
      <DialogContent className="top-0 right-0 left-auto h-dvh max-h-dvh w-full content-start max-w-md translate-x-0 translate-y-0 overflow-y-auto overscroll-contain rounded-none border-y-0 border-r-0 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-3xl">Why this works</DialogTitle>
          <DialogDescription>
            What helps this look, what counts against it and what was neutral or couldn&apos;t be scored, all from your closet, wear history and the forecast.
          </DialogDescription>
        </DialogHeader>
        <div className="grid content-start gap-7">
          <ReasonSection title="What works" reasons={outfit.reasons.filter((r) => r.tone === "plus")} empty="Nothing stands out in its favour yet." />
          <ReasonSection
            title="What's off"
            reasons={outfit.reasons.filter((r) => r.tone === "minus")}
            extra={outfit.flags}
            empty="Nothing counts against this look."
          />
          <ReasonSection title="Neutral or not scored" reasons={outfit.reasons.filter((r) => r.tone === "info")} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** One verdict section, its points grouped by what they're about (Colour, Weather, Fit …). */
function ReasonSection({ title, reasons, extra = [], empty }: { title: string; reasons: Reason[]; extra?: string[]; empty?: string }) {
  if (!reasons.length && !extra.length && !empty) return null;
  const groups = GROUPS.map((g) => ({ ...g, items: reasons.filter((r) => r.kind === g.kind) })).filter((g) => g.items.length);
  return (
    <section className="grid gap-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <h3 className="font-heading text-lg">{title}</h3>
      {!reasons.length && !extra.length ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="grid gap-3">
          {groups.map(({ kind, label, items }) => (
            <div key={kind} className="grid gap-1.5">
              <h4 className="text-xs text-muted-foreground">{label}</h4>
              <ul className="grid gap-1.5">
                {items.map((r) => (
                  <li key={r.text} className="flex gap-2 text-sm text-pretty">
                    <ToneIcon tone={r.tone} />
                    <span>{r.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {extra.length > 0 && (
            <div className="grid gap-1.5">
              <h4 className="text-xs text-muted-foreground">Heads-up</h4>
              <ul className="grid gap-1.5">
                {extra.map((f) => (
                  <li key={f} className="flex gap-2 text-sm text-pretty">
                    <ToneIcon tone="minus" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
