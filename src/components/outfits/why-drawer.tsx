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
      <Icon aria-hidden className={tone === "plus" ? "mt-0.5 size-3.5 shrink-0 text-sage" : tone === "minus" ? "mt-0.5 size-3.5 shrink-0 text-oxblood" : "mt-0.5 size-3.5 shrink-0 text-muted-foreground"} />
      <span className="sr-only">{tone === "plus" ? "Works: " : tone === "minus" ? "Watch out: " : "Note: "}</span>
    </>
  );
}

export function WhyDrawer({ outfit }: { outfit: OutfitView }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          Why this works
        </Button>
      </DialogTrigger>
      <DialogContent className="top-0 right-0 left-auto h-dvh max-h-dvh w-full content-start max-w-md translate-x-0 translate-y-0 overflow-y-auto overscroll-contain rounded-none border-y-0 border-r-0 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-3xl">Why this works</DialogTitle>
          <DialogDescription>Every point below is calculated from your closet, wear history and the forecast.</DialogDescription>
        </DialogHeader>
        <div className="grid content-start gap-6">
          {GROUPS.map(({ kind, label }) => {
            const rs = outfit.reasons.filter((r) => r.kind === kind);
            if (!rs.length) return null;
            return (
              <section key={kind} className="grid gap-2">
                <h3 className="text-sm font-medium">{label}</h3>
                <ul className="grid gap-1.5">
                  {rs.map((r) => (
                    <li key={r.text} className="flex gap-2 text-sm text-pretty">
                      <ToneIcon tone={r.tone} />
                      <span>{r.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {outfit.flags.length > 0 && (
            <section className="grid gap-2">
              <h3 className="text-sm font-medium">Heads-up</h3>
              <ul className="grid gap-1 text-sm text-oxblood">
                {outfit.flags.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
