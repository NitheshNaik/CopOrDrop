"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ParsedChart } from "@/lib/ai/size-chart";
import { MEASUREMENT_FIELDS } from "@/lib/wardrobe/measurements";
import type { Category } from "@/lib/wardrobe/taxonomy";
import { formatLength, toDisplay, type LengthUnit } from "@/lib/wardrobe/units";

type State =
  | { kind: "idle" }
  | { kind: "reading"; jobId: string }
  | { kind: "done"; chart: ParsedChart }
  | { kind: "error"; message: string };

/** Paste a size chart (text or screenshot); the AI transcribes, code converts, the user picks a row. */
export function SizeChartHelper({
  category,
  unit,
  onUse,
}: {
  category: Category;
  unit: LengthUnit;
  onUse: (measurements: Record<string, string>) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [picked, setPicked] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const poll = (jobId: string, tries = 0) => {
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/size-chart/${jobId}`, { cache: "no-store" });
        const body = (await res.json()) as { status: string; error?: string | null; chart?: ParsedChart };
        if (body.status === "succeeded" && body.chart) {
          setPicked(0);
          setState({ kind: "done", chart: body.chart });
        } else if (body.status === "failed") {
          setState({ kind: "error", message: body.error ?? "Couldn’t read that chart." });
        } else if (tries > 150) {
          setState({ kind: "error", message: "Still waiting after 5 minutes. Is Ollama running?" });
        } else {
          poll(jobId, tries + 1);
        }
      } catch {
        setState({ kind: "error", message: "Lost contact with the app server." });
      }
    }, 2000);
  };

  async function read() {
    const body = new FormData();
    body.set("category", category);
    body.set("text", text);
    if (image) body.set("image", image);
    try {
      const res = await fetch("/api/size-chart", { method: "POST", body });
      const json = (await res.json()) as { jobId?: string; error?: string };
      if (!res.ok || !json.jobId) {
        setState({ kind: "error", message: json.error ?? "Couldn’t start reading the chart." });
        return;
      }
      setState({ kind: "reading", jobId: json.jobId });
      poll(json.jobId);
    } catch {
      setState({ kind: "error", message: "Couldn’t reach the app server." });
    }
  }

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setOpen(true)}>
        Read measurements from a size chart
      </Button>
    );
  }

  const fields = MEASUREMENT_FIELDS[category];
  const chart = state.kind === "done" ? state.chart : null;
  const row = chart?.sizes[picked];

  return (
    <div className="grid gap-3 rounded-md border border-border p-4">
      <p className="text-sm text-muted-foreground">
        Paste the seller’s size chart, or add a screenshot of it. The local AI copies the numbers; you choose your size and
        check them before saving.
      </p>
      <label htmlFor={`${id}-text`} className="sr-only">
        Size chart text
      </label>
      <Textarea
        id={`${id}-text`}
        name="size_chart_text"
        rows={4}
        autoComplete="off"
        placeholder="e.g. Size M — Chest 104, Length 72, Sleeve 63 (cm)…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="max-w-64 cursor-pointer truncate rounded-sm underline underline-offset-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2">
          {image ? `Screenshot: ${image.name}` : "Add a screenshot"}
          <input
            type="file"
            name="size_chart_image"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => setImage(e.target.files?.[0] ?? null)}
          />
        </label>
        <Button type="button" size="sm" onClick={read} disabled={state.kind === "reading" || (!text.trim() && !image)}>
          {state.kind === "reading" ? "Reading chart…" : "Read chart"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>

      <div aria-live="polite">
        {state.kind === "error" && <p className="text-sm text-destructive">{state.message}</p>}
        {chart && (
          <div className="grid gap-3">
            {chart.measurementType === "body" ? (
              <p className="text-sm text-destructive">
                This chart lists body sizes (what the garment is meant to fit), not the garment’s own measurements, so it
                can’t be used here. Look for a “garment measurements” chart instead.
              </p>
            ) : (
              <>
                {chart.measurementType === "unknown" && (
                  <p className="text-sm text-oxblood">The chart doesn’t say whether these are garment or body sizes. Check before saving.</p>
                )}
                {chart.widthsAdjusted ? (
                  <p className="text-sm text-oxblood">
                    {chart.measurementType === "garment_circumference"
                      ? "These widths look like full-around measurements, so they were halved to match laid-flat measuring. Check them against the chart."
                      : "These widths look like laid-flat measurements, so they were kept as printed. Check them against the chart."}
                  </p>
                ) : (
                  chart.measurementType === "garment_circumference" && (
                    <p className="text-xs text-muted-foreground">Full-around widths were halved to match laid-flat measuring.</p>
                  )
                )}
                <fieldset className="flex flex-wrap gap-2">
                  <legend className="mb-1 text-sm font-medium">Your size</legend>
                  {chart.sizes.map((s, i) => (
                    <label key={s.label + i} className="flex cursor-pointer items-center gap-1.5 rounded-none border-2 border-border px-3 py-1 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-bold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2">
                      <input type="radio" name={`${id}-size`} className="sr-only" checked={picked === i} onChange={() => setPicked(i)} />
                      {s.label}
                    </label>
                  ))}
                </fieldset>
                {row && (
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                    {fields
                      .filter((f) => row.measurements_cm[f.key] !== undefined)
                      .map((f) => (
                        <div key={f.key} className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">{f.label}</dt>
                          <dd className="tabular-nums">{formatLength(row.measurements_cm[f.key]!, unit)}</dd>
                        </div>
                      ))}
                  </dl>
                )}
                {row && (
                  <Button
                    type="button"
                    size="sm"
                    className="justify-self-start"
                    onClick={() => {
                      onUse(Object.fromEntries(Object.entries(row.measurements_cm).map(([k, cm]) => [k, String(toDisplay(cm, unit))])));
                      setOpen(false);
                      setState({ kind: "idle" });
                    }}
                  >
                    Fill in size {row.label}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
