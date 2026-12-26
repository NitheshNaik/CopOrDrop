import type { PaletteColor } from "@/lib/ai/colors";

const pct = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 0 });

/** The garment's colours as fabric chips, each as wide as its share (small accents stay readable). */
export function SwatchStrip({ colors }: { colors: PaletteColor[] }) {
  if (!colors.length) return null;
  return (
    <ul aria-label="Colours" className="flex gap-2">
      {colors.map((c) => (
        <li key={c.hex + c.role} className="grid min-w-[4.75rem] gap-1.5 text-xs" style={{ flex: `${c.share * 100} 1 0%` }}>
          <span aria-hidden className="h-12 rounded-md border-2 border-foreground" style={{ backgroundColor: c.hex }} />
          <span className="flex flex-wrap gap-x-1.5 tabular-nums">
            <span className="font-bold">{c.role === "dominant" ? "Main" : "Accent"}</span>
            <span className="text-muted-foreground">{pct.format(c.share)}</span>
          </span>
          <span translate="no" className="-mt-1 text-muted-foreground">
            {c.hex.toUpperCase()}
          </span>
        </li>
      ))}
    </ul>
  );
}
