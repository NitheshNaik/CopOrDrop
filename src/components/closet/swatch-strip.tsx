import type { PaletteColor } from "@/lib/ai/colors";

const pct = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 0 });

export function SwatchStrip({ colors }: { colors: PaletteColor[] }) {
  if (!colors.length) return null;
  return (
    <div className="grid gap-2">
      <div className="flex h-3 overflow-hidden rounded-none ring-1 ring-border" aria-hidden>
        {colors.map((c) => (
          <span key={c.hex + c.role} style={{ backgroundColor: c.hex, flexGrow: c.share }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {colors.map((c) => (
          <li key={c.hex + c.role} className="flex items-center gap-1.5 tabular-nums">
            <span aria-hidden className="size-3 rounded-full ring-1 ring-border" style={{ backgroundColor: c.hex }} />
            <span className="text-foreground">{c.role === "dominant" ? "Main" : "Accent"}</span>
            <span translate="no">{c.hex.toUpperCase()}</span>
            <span>{pct.format(c.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
