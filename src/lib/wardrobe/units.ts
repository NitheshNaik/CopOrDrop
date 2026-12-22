export type LengthUnit = "cm" | "in";

const CM_PER_IN = 2.54;
/** Measurements are stored in cm with 0.1 cm precision. */
export const MAX_LENGTH_CM = 300;

const round = (value: number, step: number) => Math.round(value / step) * step;
const clean = (n: number) => Number(n.toFixed(2));

export function cmToIn(cm: number): number {
  return clean(round(cm / CM_PER_IN, 0.25));
}

export function inToCm(inches: number): number {
  return clean(round(inches * CM_PER_IN, 0.1));
}

/** Value to show in an input for a stored cm measurement. */
export function toDisplay(cm: number, unit: LengthUnit): number {
  return unit === "cm" ? clean(round(cm, 0.1)) : cmToIn(cm);
}

export function formatLength(cm: number, unit: LengthUnit, locale = "en-IN"): string {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(toDisplay(cm, unit));
  return unit === "cm" ? `${n} cm` : `${n} in`;
}

const FRACTIONS: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75 };

/**
 * Parse a user-typed length into cm. Accepts "38.5", "38,5", "15 1/2", "15½".
 * Returns null for blank input, or an error message.
 */
export function parseLength(raw: string, unit: LengthUnit): { cm: number | null } | { error: string } {
  let s = raw.trim();
  if (s === "") return { cm: null };
  s = s.replace(/\s*(cm|in|inches|")\s*$/i, "");

  let value: number | undefined;
  const unicode = s.match(/^(\d+)?\s*([¼½¾])$/);
  const fraction = s.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (unicode) {
    value = Number(unicode[1] ?? 0) + (FRACTIONS[unicode[2] ?? ""] ?? 0);
  } else if (fraction) {
    const den = Number(fraction[3]);
    if (den === 0) return { error: "Enter a number" };
    value = Number(fraction[1] ?? 0) + Number(fraction[2]) / den;
  } else if (/^\d+([.,]\d+)?$/.test(s)) {
    value = Number(s.replace(",", "."));
  }

  if (value === undefined || !Number.isFinite(value)) return { error: "Enter a number" };
  if (value <= 0) return { error: "Must be more than 0" };
  const cm = unit === "cm" ? clean(round(value, 0.1)) : inToCm(value);
  if (cm > MAX_LENGTH_CM) return { error: `Must be ${unit === "cm" ? "300 cm" : "118 in"} or less` };
  return { cm };
}
