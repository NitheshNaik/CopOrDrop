// Weather scoring: pure functions over a forecast summary. Weather is a soft score, never a filter.
import type { Category } from "@/lib/wardrobe/taxonomy";
import type { ForecastHour, ForecastSnapshot } from "@/lib/weather/types";
import type { EngineItem } from "./types";

export interface WeatherSummary {
  /** Feels-like during the day (10:00–17:00 local), °C. */
  dayFeelsC: number;
  /** Feels-like in the evening (18:00–22:00 local), °C. */
  eveningFeelsC: number;
  /** Positive = evening is cooler than the day. */
  dayToEveningDelta: number;
  humidity: number;
  /** Highest rain chance across the day and evening, 0–100. */
  precipProb: number;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const hourOf = (h: ForecastHour) => Number(h.time.slice(11, 13));

/** "YYYY-MM-DD" for `now` in an IANA timezone (falls back to UTC if the zone is unknown). */
export function localDate(now: Date, timeZone: string): string {
  const fmt = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  try {
    return fmt(timeZone);
  } catch {
    return fmt("UTC");
  }
}

/**
 * Summarise one local day of the snapshot. With `now`, that day is today in the forecast's
 * timezone, so a forecast saved yesterday (offline fallback, or fetched just before midnight)
 * never scores today's outfits. Returns null if the hours don't cover the day.
 */
export function summarize(snapshot: ForecastSnapshot, now?: Date): WeatherSummary | null {
  const date = now ? localDate(now, snapshot.timezone) : snapshot.hours[0]?.time.slice(0, 10);
  const today = snapshot.hours.filter((h) => h.time.startsWith(date ?? "-"));
  const day = today.filter((h) => hourOf(h) >= 10 && hourOf(h) <= 17);
  const evening = today.filter((h) => hourOf(h) >= 18 && hourOf(h) <= 22);
  const both = [...day, ...evening];
  if (!day.length && !evening.length) return null;
  const dayFeelsC = avg((day.length ? day : evening).map((h) => h.apparentC));
  const eveningFeelsC = avg((evening.length ? evening : day).map((h) => h.apparentC));
  return {
    dayFeelsC: round1(dayFeelsC),
    eveningFeelsC: round1(eveningFeelsC),
    dayToEveningDelta: round1(dayFeelsC - eveningFeelsC),
    humidity: Math.round(avg(both.map((h) => h.humidity))),
    precipProb: Math.max(...both.map((h) => h.precipProb)),
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export type WeatherBand = "hot" | "warm" | "mild" | "cool" | "cold";

export function band(feelsC: number): WeatherBand {
  if (feelsC >= 32) return "hot";
  if (feelsC >= 25) return "warm";
  if (feelsC >= 18) return "mild";
  if (feelsC >= 10) return "cool";
  return "cold";
}

export const RAIN_LIKELY = 60;
export const EVENING_COOLS = 6;

/** Shoes that suffer in rain: suede, leather soles, fabric juttis, loafers. */
export function rainSensitiveShoe(item: EngineItem): boolean {
  if (item.category !== "shoes") return false;
  const material = `${item.craftOrigin ?? ""} ${item.fabricPrimary ?? ""} ${item.name}`.toLowerCase();
  if (/\b(rubber|eva|pvc|floater|croc|waterproof|gore-?tex)\b/.test(material)) return false;
  if (/\b(suede|nubuck|velvet|silk|jutti|mojari|kolhapuri|leather)\b/.test(material)) return true;
  return item.subCategory === "loafers" || item.subCategory === "formal_leather";
}

const HEAVY_CATEGORIES: ReadonlySet<Category> = new Set(["outerwear"]);

export interface WeatherNote {
  kind: "bonus" | "penalty";
  text: string;
}

/**
 * Score one garment against the day, in [-1, 1], with human-readable reasons.
 * Uses fabric weight, category and (for shoes) rain sensitivity.
 */
export function itemWeatherScore(item: EngineItem, w: WeatherSummary): { score: number; notes: WeatherNote[] } {
  const notes: WeatherNote[] = [];
  let score = 0;
  const b = band(w.dayFeelsC);
  const tier = item.weightTier;
  const humid = w.humidity >= 70;

  if (item.slot === "layer") {
    const needed = b === "cool" || b === "cold" || w.dayToEveningDelta >= EVENING_COOLS;
    if (b === "hot" || (b === "warm" && w.dayToEveningDelta < EVENING_COOLS)) {
      score -= HEAVY_CATEGORIES.has(item.category) ? 0.8 : 0.4;
      notes.push({ kind: "penalty", text: `A layer is extra weight at ${w.dayFeelsC}°C feels-like` });
    } else if (needed) {
      score += 0.6;
      notes.push({
        kind: "bonus",
        text:
          w.dayToEveningDelta >= EVENING_COOLS
            ? `Evening feels ${w.dayToEveningDelta}° cooler: a layer you can take off helps`
            : `A layer suits ${w.dayFeelsC}°C feels-like`,
      });
    }
  }

  if (tier === "heavy" && (b === "hot" || b === "warm")) {
    score -= 0.6;
    notes.push({ kind: "penalty", text: "Heavy fabric on a warm day" });
  } else if (tier === "light" && (b === "hot" || (b === "warm" && humid))) {
    score += 0.4;
    notes.push({ kind: "bonus", text: humid ? "Light fabric breathes in humid heat" : "Light fabric for the heat" });
  } else if (tier === "light" && b === "cold") {
    score -= 0.4;
    notes.push({ kind: "penalty", text: "Light fabric on a cold day" });
  } else if (tier === "heavy" && (b === "cool" || b === "cold")) {
    score += 0.3;
    notes.push({ kind: "bonus", text: "Heavier fabric for the cool" });
  }

  if (item.category === "shorts" && (b === "cool" || b === "cold")) {
    score -= 0.5;
    notes.push({ kind: "penalty", text: "Shorts on a cool day" });
  }

  if (w.precipProb >= RAIN_LIKELY) {
    if (rainSensitiveShoe(item)) {
      score -= 0.9;
      notes.push({ kind: "penalty", text: `${w.precipProb}% chance of rain: these shoes don't like getting wet` });
    } else if (item.category === "shoes" && item.subCategory === "sandals_juttis_kolhapuris") {
      score += 0.3;
      notes.push({ kind: "bonus", text: "Open sandals dry quickly in the rain" });
    }
    if (item.slot === "bottom" && item.subCategory === "palazzo") {
      score -= 0.3;
      notes.push({ kind: "penalty", text: "Wide hems pick up splashes in the rain" });
    }
  }

  return { score: Math.max(-1, Math.min(1, score)), notes };
}
