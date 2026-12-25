"use client";

import { useId, useState } from "react";
import { EaseTape } from "@/components/fit/ease-tape";
import { targetBand } from "@/lib/engine/ease-bands";
import type { EaseStatus } from "@/lib/engine/proportions";
import { FIT_PREFERENCE_LABELS, type FitPreference } from "@/lib/profile/vocab";
import { cn } from "@/lib/utils";

const FITS: FitPreference[] = ["tailored", "relaxed", "boxy"];
const BODY_CHEST = 96;
const num = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

/**
 * The hero's signature: the real ease engine (lib/engine/ease-bands) judging one woven shirt
 * against a 96 cm chest. Garment flat width × 2 − body = ease; the band comes from the fit chosen.
 */
export function FitDemo() {
  const id = useId();
  const [flat, setFlat] = useState(55);
  const [fit, setFit] = useState<FitPreference>("relaxed");

  const ease = Math.round((flat * 2 - BODY_CHEST) * 10) / 10;
  const band = targetBand({ category: "shirt", subCategory: null, dim: "chest", fit, stretch: "none", drape: "medium" })!;
  const status: EaseStatus = ease < band[0] ? "tight" : ease > band[1] ? "loose" : "ok";
  const verdict =
    status === "ok"
      ? { word: "Cop it", line: "Inside your comfortable range", ink: "text-answer" }
      : status === "tight"
        ? { word: "Drop it", line: `${num.format(band[0] - ease)} cm too tight. A tailor can’t add cloth`, ink: "text-lead" }
        : { word: "Tailor it", line: `${num.format(ease - band[1])} cm of spare room. A tailor can take it in`, ink: "text-lead" };

  return (
    <div className="grid gap-6 rounded-md border-2 border-border bg-paper-2 p-6 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="font-bold">Fit check, live</p>
        <p className="text-sm text-muted-foreground">One woven shirt on a {BODY_CHEST} cm chest</p>
      </div>

      <div className="grid gap-2" aria-live="polite">
        <p className="flex items-baseline gap-3">
          <span className={cn("figure text-6xl sm:text-7xl", verdict.ink)}>
            {ease > 0 ? "+" : ease < 0 ? "−" : ""}
            {num.format(Math.abs(ease))}
          </span>
          <span className="font-bold">cm of ease</span>
        </p>
        <EaseTape ease={ease} band={band} status={status} className="h-10 w-auto max-w-full" />
        <p className="pt-1">
          <span className={cn("font-heading text-2xl", verdict.ink)}>{verdict.word}</span>
          <span className="ml-3 text-sm text-muted-foreground">{verdict.line}</span>
        </p>
      </div>

      <div className="grid gap-2">
        <label htmlFor={`${id}-flat`} className="flex items-baseline justify-between text-sm font-bold">
          Shirt chest, laid flat
          <span className="tabular-nums">{num.format(flat)} cm</span>
        </label>
        <input
          id={`${id}-flat`}
          type="range"
          min={44}
          max={70}
          step={0.5}
          value={flat}
          onChange={(e) => setFlat(Number(e.target.value))}
          aria-valuetext={`${num.format(flat)} centimetres, ease ${num.format(ease)} centimetres`}
          className="h-6 w-full cursor-pointer accent-[var(--lead)]"
        />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-bold">How you like it to fit</legend>
        <div className="flex flex-wrap gap-2">
          {FITS.map((f) => (
            <label
              key={f}
              className={cn(
                "cursor-pointer rounded-none border-2 px-3 py-1.5 text-sm transition-colors duration-[var(--dur-micro)] ease-[steps(1)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                fit === f ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border hover:border-muted-foreground",
              )}
            >
              <input type="radio" name={`${id}-fit`} value={f} checked={fit === f} onChange={() => setFit(f)} className="sr-only" />
              {FIT_PREFERENCE_LABELS[f]}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
