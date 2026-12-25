import type { EaseStatus } from "@/lib/engine/proportions";
import { cn } from "@/lib/utils";

/** Visible range around the band and the garment, in cm of ease. */
export function tapeRange(ease: number, band: readonly [number, number]): [number, number] {
  return [Math.floor(Math.min(band[0], ease, 0) - 2), Math.ceil(Math.max(band[1], ease, 0) + 2)];
}

const W = 120;
const H = 18;
const BASE = 12;

const fmt = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n * 10) / 10)} cm`;

/**
 * A tailor's tape for one ease reading: 1 cm ticks (taller every 5), a stronger tick at zero
 * (garment equals body), the comfortable band in sage and a marker for this garment.
 */
export function EaseTape({
  ease,
  band,
  status,
  className,
}: {
  ease: number;
  band: readonly [number, number];
  status: EaseStatus;
  className?: string;
}) {
  const [lo, hi] = tapeRange(ease, band);
  const x = (v: number) => ((v - lo) / (hi - lo)) * W;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v++) ticks.push(v);
  const off = status !== "ok";
  const label = `Ease ${fmt(ease)}, ${status === "ok" ? "within" : status === "tight" ? "tighter than" : "looser than"} the comfortable range of ${fmt(band[0])} to ${fmt(band[1])}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className={cn("h-[18px] w-full max-w-32 overflow-visible", className)}>
      <title>{label}</title>
      <rect x={x(band[0])} y={2} width={Math.max(1, x(band[1]) - x(band[0]))} height={BASE - 2} className="fill-sage/20" />
      <line x1={0} x2={W} y1={BASE} y2={BASE} className="stroke-foreground/25" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {ticks.map((v) => (
        <line
          key={v}
          x1={x(v)}
          x2={x(v)}
          y1={BASE}
          y2={BASE - (v === 0 ? 9 : v % 5 === 0 ? 6 : 3)}
          className={v === 0 ? "stroke-foreground/60" : "stroke-foreground/25"}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <path
        d={`M ${x(ease)} ${BASE + 1} l -3.5 5 h 7 z`}
        className={off ? (status === "tight" ? "fill-destructive" : "fill-oxblood") : "fill-foreground"}
      />
      <line
        x1={x(ease)}
        x2={x(ease)}
        y1={1}
        y2={BASE}
        className={off ? (status === "tight" ? "stroke-destructive" : "stroke-oxblood") : "stroke-foreground"}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
