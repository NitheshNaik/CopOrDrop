// Size-chart reading: the model transcribes; this code converts deterministically.
import { z } from "zod";
import { MEASUREMENT_FIELDS } from "@/lib/wardrobe/measurements";
import { CATEGORY_LABELS, type Category } from "@/lib/wardrobe/taxonomy";
import { MAX_LENGTH_CM } from "@/lib/wardrobe/units";

const CM_PER_INCH = 2.54;

export const MEASUREMENT_TYPES = ["garment_flat", "garment_circumference", "body", "unknown"] as const;

export function sizeChartJsonSchema(category: Category) {
  const keys = MEASUREMENT_FIELDS[category].map((m) => m.key);
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      unit: { enum: ["cm", "in"] },
      measurement_type: { enum: [...MEASUREMENT_TYPES] },
      sizes: {
        type: "array",
        maxItems: 12,
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            label: { type: "string", maxLength: 20 },
            values: {
              type: "object",
              additionalProperties: false,
              properties: Object.fromEntries(keys.map((k) => [k, { type: ["number", "null"] }])),
              required: keys,
            },
          },
          required: ["label", "values"],
        },
      },
    },
    required: ["unit", "measurement_type", "sizes"],
  };
}

export function sizeChartPrompt(category: Category): string {
  const fields = MEASUREMENT_FIELDS[category].map((m) => `${m.key} = ${m.label} (${m.hint})`).join("; ");
  return [
    `Transcribe this ${CATEGORY_LABELS[category].toLowerCase()} size chart into JSON. Copy numbers exactly; do not convert units.`,
    `Columns to map: ${fields}. Use null when a column is missing. Keys ending in _flat may appear in the chart as full circumference (e.g. "Chest 104") — copy the number as written.`,
    `unit: the unit the chart uses. measurement_type: garment_flat only if the chart says the widths are laid flat, half, 1/2 or pit to pit; garment_circumference if chest/waist are full around the garment (most seller charts that just say "Chest" or "Waist" are this); body if the chart describes the wearer's body (e.g. "to fit chest", "body measurements"); unknown if unclear.`,
    `One entry in sizes per row, label = the size name (S, M, 40, 42…).`,
  ].join("\n");
}

const rawSchema = z.object({
  unit: z.enum(["cm", "in"]),
  measurement_type: z.enum(MEASUREMENT_TYPES),
  sizes: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(20),
        values: z.record(z.string(), z.number().nullable()),
      }),
    )
    .max(12),
});

export interface ParsedSize {
  label: string;
  /** Garment measurements in cm, ready for the form (flat widths already halved). */
  measurements_cm: Record<string, number>;
}

export interface ParsedChart {
  measurementType: (typeof MEASUREMENT_TYPES)[number];
  sourceUnit: "cm" | "in";
  sizes: ParsedSize[];
  /** True when the numbers contradicted the model's flat/full-around call and code overrode it. */
  widthsAdjusted: boolean;
}

type WidthBasis = "flat" | "circumference";

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * Decide from the numbers alone whether width columns are laid-flat or full-around.
 * Adult garments: flat chest is ~1.1–1.4× shoulder width, full-around ~2.2–2.7×.
 * Without a shoulder, use ranges no adult garment crosses (flat chest 80 cm = 160 cm around).
 * Returns null when the numbers don't settle it.
 */
export function inferWidthBasis(rows: Record<string, number>[]): WidthBasis | null {
  const ratios = rows.filter((r) => r.chest_flat && r.shoulder).map((r) => r.chest_flat! / r.shoulder!);
  const ratio = median(ratios);
  if (ratio !== null) return ratio >= 1.75 ? "circumference" : ratio <= 1.6 ? "flat" : null;

  const byRange = (key: string, flatMax: number, circMin: number): WidthBasis | null => {
    const m = median(rows.map((r) => r[key]).filter((v): v is number => v !== undefined));
    if (m === null) return null;
    return m >= circMin ? "circumference" : m <= flatMax ? "flat" : null;
  };
  return byRange("chest_flat", 70, 80) ?? byRange("waist_flat", 55, 62) ?? byRange("seat_flat", 65, 75);
}

/** Validate a model reply and convert it to stored units. Returns null if unusable. */
export function convertSizeChart(category: Category, raw: unknown): ParsedChart | null {
  const parsed = rawSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { unit, sizes } = parsed.data;
  const allowed = new Set(MEASUREMENT_FIELDS[category].map((m) => m.key));

  // 1. Convert units only, keeping numbers as the chart printed them.
  const rows = sizes.map((size) => {
    const cmValues: Record<string, number> = {};
    for (const [key, value] of Object.entries(size.values)) {
      if (!allowed.has(key) || value === null || !Number.isFinite(value) || value <= 0) continue;
      cmValues[key] = unit === "in" ? value * CM_PER_INCH : value; // rounded once, at the end
    }
    return { label: size.label, cmValues };
  });

  // 2. The numbers overrule the model on flat vs full-around (body charts stay body charts).
  let measurementType = parsed.data.measurement_type;
  let widthsAdjusted = false;
  if (measurementType !== "body") {
    const basis = inferWidthBasis(rows.map((r) => r.cmValues));
    const inferred = basis === "flat" ? "garment_flat" : basis === "circumference" ? "garment_circumference" : null;
    if (inferred && inferred !== measurementType) {
      widthsAdjusted = measurementType !== "unknown";
      measurementType = inferred;
    }
  }

  // 3. Halve full-around widths so they match laid-flat measuring.
  const out: ParsedSize[] = [];
  for (const { label, cmValues } of rows) {
    const measurements_cm: Record<string, number> = {};
    for (const [key, raw] of Object.entries(cmValues)) {
      const exact = measurementType === "garment_circumference" && key.endsWith("_flat") ? raw / 2 : raw;
      const cm = Math.round(exact * 10) / 10;
      if (cm > MAX_LENGTH_CM) continue;
      measurements_cm[key] = cm;
    }
    if (Object.keys(measurements_cm).length) out.push({ label, measurements_cm });
  }
  return { measurementType, sourceUnit: unit, sizes: out, widthsAdjusted };
}
