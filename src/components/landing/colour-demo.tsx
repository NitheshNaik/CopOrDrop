"use client";

import { converter } from "culori";
import { useId, useMemo, useState } from "react";
import { colorHarmony } from "@/lib/engine/color";
import { cn } from "@/lib/utils";

const toLab = converter("lab65");

type Swatch = { name: string; hex: string };

// Sample garments for the demo; the score below is the app's own colour engine.
const TOPS: Swatch[] = [
  { name: "White cotton kurta", hex: "#f4f2ea" },
  { name: "Light blue shirt", hex: "#b9cfe6" },
  { name: "Rust kurta", hex: "#b5532f" },
  { name: "Mustard kurta", hex: "#c8962e" },
  { name: "Olive overshirt", hex: "#5b6236" },
  { name: "Maroon silk kurta", hex: "#6a1f2b" },
];
const BOTTOMS: Swatch[] = [
  { name: "Navy chinos", hex: "#2c3450" },
  { name: "Beige chinos", hex: "#cdb991" },
  { name: "Charcoal trousers", hex: "#3c3d40" },
  { name: "White pyjama", hex: "#f4f2ea" },
  { name: "Teal trousers", hex: "#1f6f78" },
  { name: "Plum trousers", hex: "#7a3b6e" },
];

function piece(slot: "top" | "bottom", s: Swatch) {
  const lab = toLab(s.hex)!;
  return { slot, name: s.name, colors: [{ role: "dominant" as const, hex: s.hex, lab: { l: lab.l, a: lab.a, b: lab.b }, share: 1 }] };
}

export function ColourDemo() {
  const id = useId();
  const [top, setTop] = useState(TOPS[2]!);
  const [bottom, setBottom] = useState(BOTTOMS[0]!);
  const result = useMemo(() => colorHarmony([piece("top", top), piece("bottom", bottom)]), [top, bottom]);
  const pct = Math.round(result.score * 100);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-12">
      <div className="grid content-start gap-6">
        <Picker id={`${id}-top`} label="Top" items={TOPS} value={top} onChange={setTop} />
        <Picker id={`${id}-bottom`} label="Bottom" items={BOTTOMS} value={bottom} onChange={setBottom} />
      </div>
      <div className="grid content-start gap-4 rounded-md border-2 border-border bg-paper-2 p-6" aria-live="polite">
        <div className="crt grid h-48 grid-rows-[3fr_2fr] overflow-hidden rounded-md border-2 border-border">
          <span className="block" style={{ backgroundColor: top.hex }} />
          <span className="block" style={{ backgroundColor: bottom.hex }} />
        </div>
        <p className="flex items-baseline gap-3">
          <span className={cn("figure text-6xl", pct >= 70 ? "text-answer" : "text-lead")}>{pct}</span>
          <span className="font-bold">colour match out of 100</span>
        </p>
        <p className="text-sm text-muted-foreground">{result.notes[0] ?? "Pick two pieces"}</p>
      </div>
    </div>
  );
}

function Picker({ id, label, items, value, onChange }: { id: string; label: string; items: Swatch[]; value: Swatch; onChange: (s: Swatch) => void }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-sm font-bold">
        {label}: <span className="font-normal text-muted-foreground">{value.name}</span>
      </legend>
      <div className="flex flex-wrap gap-3">
        {items.map((s) => (
          <label
            key={s.name}
            title={s.name}
            className={cn(
              "relative size-14 cursor-pointer rounded-md border-2 transition-[translate,border-color] duration-[var(--dur-micro)] ease-[var(--ease-out)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
              value.name === s.name ? "-translate-y-1 border-primary shadow-[4px_4px_0_var(--answer)]" : "border-border hover:border-muted-foreground",
            )}
            style={{ backgroundColor: s.hex }}
          >
            <input type="radio" name={id} checked={value.name === s.name} onChange={() => onChange(s)} className="sr-only" />
            <span className="sr-only">{s.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
