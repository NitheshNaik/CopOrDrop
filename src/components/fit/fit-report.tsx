"use client";

import Link from "next/link";
import { useUnit } from "@/components/closet/use-unit";
import type { EaseDim } from "@/lib/engine/ease-bands";
import type {
  EaseCheck,
  Ratios,
  StyleTip,
  TailoringSuggestion,
} from "@/lib/engine/proportions";
import { FIT_PREFERENCE_LABELS, type FitPreference } from "@/lib/profile/vocab";
import { cn } from "@/lib/utils";
import { toDisplay } from "@/lib/wardrobe/units";
import { EaseTape } from "./ease-tape";

export interface GarmentFit {
  id: string;
  name: string;
  checks: EaseCheck[];
}

export interface TailoringEntry {
  id: string;
  name: string;
  suggestions: TailoringSuggestion[];
  note: string | null;
}

export interface FitReportData {
  ratios: Ratios;
  tips: StyleTip[];
  garments: GarmentFit[];
  tailoring: TailoringEntry[];
  fitPreference: FitPreference;
  missing: string[];
}

const DIMS: { dim: EaseDim; label: string }[] = [
  { dim: "chest", label: "Chest" },
  { dim: "waist", label: "Waist" },
  { dim: "seat", label: "Seat" },
  { dim: "shoulder", label: "Shoulder" },
  { dim: "sleeve", label: "Sleeve" },
  { dim: "inseam", label: "Inseam" },
];

const TOPICS: { topic: StyleTip["topic"]; label: string }[] = [
  { topic: "neckline", label: "Necklines" },
  { topic: "rise", label: "Rises" },
  { topic: "length", label: "Lengths" },
  { topic: "cut", label: "Cuts" },
];

const num = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export function FitReport({ data }: { data: FitReportData }) {
  const [unit] = useUnit();
  const u = unit === "in" ? "in" : "cm";
  const signed = (cm: number) => {
    const v = toDisplay(Math.abs(cm), unit);
    return `${cm > 0 ? "+" : cm < 0 ? "−" : ""}${num.format(v)} ${u}`;
  };

  return (
    <div className="grid content-start gap-12">
      <section aria-labelledby="ratios-heading" className="grid gap-4">
        <h2 id="ratios-heading" className="font-heading text-3xl">
          Proportions
        </h2>
        {data.missing.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Add {data.missing.join(", ").toLowerCase()} to complete this
            section.
          </p>
        )}
        <dl className="grid grid-cols-3 border-y border-border">
          <Ratio
            label="Chest − waist"
            value={
              data.ratios.chestToWaistDelta === null
                ? null
                : signed(data.ratios.chestToWaistDelta)
            }
            hint="How much your shape tapers"
          />
          <Ratio
            label="Shoulder ÷ hip width"
            value={
              data.ratios.shoulderToHipRatio === null
                ? null
                : num.format(data.ratios.shoulderToHipRatio)
            }
            hint="Above 1.05 reads shoulder-led"
          />
          <Ratio
            label="Leg ÷ height"
            value={
              data.ratios.legToHeightRatio === null
                ? null
                : num.format(data.ratios.legToHeightRatio)
            }
            hint="0.43–0.47 is the middle range"
          />
        </dl>
        {data.tips.length > 0 && (
          <div className="grid gap-6 pt-2 sm:grid-cols-2">
            {TOPICS.map(({ topic, label }) => {
              const tips = data.tips.filter((t) => t.topic === topic);
              if (!tips.length) return null;
              return (
                <div key={topic} className="grid content-start gap-1.5">
                  <h3 className="text-sm font-medium">{label}</h3>
                  {tips.map((t) => (
                    <p
                      key={t.text}
                      className="text-sm text-pretty text-muted-foreground"
                    >
                      {t.text}
                    </p>
                  ))}
                </div>
              );
            })}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Styling heuristics, not rules. Wear what you like.
        </p>
      </section>

      <section aria-labelledby="tailor-heading" className="grid gap-4">
        <h2 id="tailor-heading" className="font-heading text-3xl">
          Tailoring queue
        </h2>
        {data.tailoring.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing to alter, based on the measurements so far.
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {data.tailoring.map((t) => (
              <li
                key={t.id}
                className="grid gap-1 py-3 sm:grid-cols-[14rem_1fr]"
              >
                <Link
                  href={`/closet?item=${t.id}`}
                  className="text-sm font-medium underline-offset-4 hover:underline"
                >
                  {t.name}
                </Link>
                <ul className="grid gap-0.5 text-sm text-muted-foreground">
                  {t.note && <li>Your note: {t.note}</li>}
                  {t.suggestions.map((s) => (
                    <li
                      key={s.dim}
                      className={cn(
                        s.action === "not_fixable" && "text-oxblood",
                      )}
                    >
                      {s.text}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ease-heading" className="grid gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="ease-heading" className="font-heading text-3xl">
            Ease by garment
          </h2>
          <p className="text-xs text-muted-foreground">
            Garment minus body, judged for a{" "}
            {FIT_PREFERENCE_LABELS[data.fitPreference].toLowerCase()} fit
          </p>
        </div>
        {data.garments.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Add garment measurements in the closet to see ease here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Garment
                  </th>
                  {DIMS.map((d) => (
                    <th
                      key={d.dim}
                      scope="col"
                      className="py-2 pr-4 text-right font-medium"
                    >
                      {d.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.garments.map((g) => (
                  <tr key={g.id} className="border-b border-border">
                    <th
                      scope="row"
                      className="max-w-56 truncate py-2.5 pr-4 text-left align-top font-normal"
                    >
                      <Link
                        href={`/closet?item=${g.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {g.name}
                      </Link>
                    </th>
                    {DIMS.map((d) => {
                      const c = g.checks.find((x) => x.dim === d.dim);
                      return (
                        <td
                          key={d.dim}
                          className="py-2.5 pr-4 text-right align-top tabular-nums"
                        >
                          {c ? (
                            <span className="grid justify-items-end gap-1">
                              <span
                                className={cn(
                                  c.status === "ok"
                                    ? "text-foreground"
                                    : c.status === "tight"
                                      ? "text-destructive"
                                      : "text-oxblood",
                                )}
                                title={`Target ${signed(c.band[0])} to ${signed(c.band[1])}`}
                              >
                                {signed(c.ease)}
                                <span className="sr-only">
                                  {" "}
                                  ({c.status === "ok" ? "good" : c.status})
                                </span>
                                {c.status !== "ok" && (
                                  <span aria-hidden>, {c.status}</span>
                                )}
                              </span>
                              <EaseTape
                                ease={c.ease}
                                band={c.band}
                                status={c.status}
                                className="w-24"
                              />
                            </span>
                          ) : (
                            <span
                              className="text-muted-foreground/60"
                              aria-label="not measured"
                            >
                              n/a
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Ratio({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | null;
  hint: string;
}) {
  return (
    <div className="grid gap-1 border-r border-border px-4 py-4 first:pl-0 last:border-r-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-heading text-3xl tabular-nums">{value ?? "–"}</dd>
      <dd className="text-xs text-muted-foreground">{hint}</dd>
    </div>
  );
}
