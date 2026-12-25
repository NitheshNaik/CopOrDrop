import type { ForecastSnapshot } from "@/lib/weather/types";
import { toEngineItem, type BodyMeasurements, type EngineItem, type ItemRowLike } from "../types";
import candidateRows from "./candidates.json";
import closets from "./gap-closets.json";
import data from "./wardrobe-25.json";

export const BODY = data.body as BodyMeasurements;
export const ROWS = data.items as unknown as ItemRowLike[];
export const ITEMS: EngineItem[] = ROWS.map(toEngineItem);

export function byName(name: string): EngineItem {
  const it = ITEMS.find((i) => i.name === name);
  if (!it) throw new Error(`fixture item not found: ${name}`);
  return it;
}

/** 24 hourly readings for one local day; day (10–17) and evening (18–22) values set separately. */
export function forecast(opts: { day: number; evening: number; humidity: number; rain: number }): ForecastSnapshot {
  const hours = Array.from({ length: 24 }, (_, h) => {
    const isEvening = h >= 18;
    const apparentC = isEvening ? opts.evening : opts.day;
    return {
      time: `2026-07-15T${String(h).padStart(2, "0")}:00`,
      tempC: apparentC - 2,
      apparentC,
      humidity: opts.humidity,
      precipProb: h >= 10 && h <= 22 ? opts.rain : 0,
    };
  });
  return { lat: 18.52, lon: 73.86, timezone: "Asia/Kolkata", hours };
}

export const WEATHER = {
  monsoon: forecast({ day: 30, evening: 28, humidity: 88, rain: 85 }),
  hotHumid: forecast({ day: 38, evening: 33, humidity: 75, rain: 10 }),
  coolEvening: forecast({ day: 24, evening: 15, humidity: 50, rain: 5 }),
  cold: forecast({ day: 8, evening: 5, humidity: 60, rain: 10 }),
};

/** Small closets built to exercise gap analysis: no shoes at all, and clashing colours. */
export const CLOSETS = {
  kurtaOnly: (closets.kurtaOnly as unknown as ItemRowLike[]).map(toEngineItem),
  westernMinimal: (closets.westernMinimal as unknown as ItemRowLike[]).map(toEngineItem),
};

export function named(items: EngineItem[], name: string): EngineItem {
  const it = items.find((i) => i.name === name);
  if (!it) throw new Error(`fixture item not found: ${name}`);
  return it;
}

/** A reference signature copied from closet pieces (exact colours), for matching tests. */
export function signatureOf(names: string[], occasion: import("@/lib/wardrobe/taxonomy").OccasionBand | null = null) {
  return {
    occasion,
    vibes: ["classic", "minimal"] as import("@/lib/references/vocab").Vibe[],
    pieces: names.map((n) => {
      const i = byName(n);
      const c = i.colors[0]!;
      return {
        slot: i.slot!,
        category: i.category,
        subCategory: i.subCategory,
        colorName: "white" as const,
        lab: c.lab,
        hex: c.hex,
        visualWeight: i.visualWeight ?? "plain",
      };
    }),
  };
}

/** Garments being considered for purchase (never part of a closet). */
export const CANDIDATES = Object.fromEntries(
  Object.entries(candidateRows)
    .filter(([k]) => !k.startsWith("_"))
    .map(([k, v]) => [k, toEngineItem(v as unknown as ItemRowLike)]),
) as Record<"navyChinos" | "brownKolhapuris" | "tightTee" | "oliveOvershirt" | "limeShorts", EngineItem>;
