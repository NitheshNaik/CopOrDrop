// Weather behind a provider interface: Open-Meteo (free, no key), 30-minute cache, offline fallback.
// Privacy: only rounded coordinates (2 decimals ≈ 1 km) or a typed city name ever leave the machine.
import { z } from "zod";
import { localDate } from "@/lib/engine/weather";
import type { ForecastSnapshot, WeatherReading } from "./types";

export const CACHE_MS = 30 * 60 * 1000;

export const roundCoord = (n: number) => Math.round(n * 100) / 100;
export const locationKey = (lat: number, lon: number) => `${roundCoord(lat).toFixed(2)},${roundCoord(lon).toFixed(2)}`;

export interface WeatherProvider {
  forecast(lat: number, lon: number): Promise<ForecastSnapshot>;
}

const hourlySchema = z.object({
  timezone: z.string(),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: z.array(z.number().nullable()),
    apparent_temperature: z.array(z.number().nullable()),
    relative_humidity_2m: z.array(z.number().nullable()),
    precipitation_probability: z.array(z.number().nullable()),
  }),
});

/** Turn an Open-Meteo hourly response into a snapshot; drops hours with missing values. */
export function parseOpenMeteo(lat: number, lon: number, raw: unknown): ForecastSnapshot {
  const r = hourlySchema.parse(raw);
  const h = r.hourly;
  const hours = h.time.flatMap((time, i) => {
    const tempC = h.temperature_2m[i];
    const apparentC = h.apparent_temperature[i];
    const humidity = h.relative_humidity_2m[i];
    const precipProb = h.precipitation_probability[i];
    if (tempC == null || apparentC == null || humidity == null) return [];
    return [{ time, tempC, apparentC, humidity, precipProb: precipProb ?? 0 }];
  });
  return { lat: roundCoord(lat), lon: roundCoord(lon), timezone: r.timezone, hours };
}

export const openMeteo: WeatherProvider = {
  async forecast(lat, lon) {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", roundCoord(lat).toFixed(2));
    url.searchParams.set("longitude", roundCoord(lon).toFixed(2));
    url.searchParams.set("hourly", "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability");
    url.searchParams.set("timezone", "auto");
    url.searchParams.set("forecast_days", "1");
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!res.ok) throw new Error(`forecast HTTP ${res.status}`);
    return parseOpenMeteo(lat, lon, await res.json());
  },
};

export interface SnapshotStore {
  get(key: string): Promise<{ fetchedAt: Date; forecast: ForecastSnapshot } | null>;
  put(key: string, forecast: ForecastSnapshot, fetchedAt: Date): Promise<void>;
}

/**
 * Fresh cache (< 30 min) → live; otherwise fetch → live; on failure fall back to the last stored
 * forecast (stale) or report none. Never throws.
 */
export async function readWeather(opts: {
  lat: number | null;
  lon: number | null;
  label: string | null;
  provider: WeatherProvider;
  store: SnapshotStore;
  now: Date;
}): Promise<WeatherReading> {
  const { lat, lon, label, provider, store, now } = opts;
  if (lat === null || lon === null) return { snapshot: null, fetchedAt: null, status: "none", locationLabel: null };
  const key = locationKey(lat, lon);
  const cached = await store.get(key).catch(() => null);
  const coversToday = (f: ForecastSnapshot) => {
    const today = localDate(now, f.timezone);
    return f.hours.some((h) => h.time.startsWith(today));
  };
  if (cached && now.getTime() - cached.fetchedAt.getTime() < CACHE_MS && coversToday(cached.forecast)) {
    return { snapshot: cached.forecast, fetchedAt: cached.fetchedAt.toISOString(), status: "live", locationLabel: label };
  }
  try {
    const forecast = await provider.forecast(lat, lon);
    await store.put(key, forecast, now).catch(() => undefined);
    return { snapshot: forecast, fetchedAt: now.toISOString(), status: "live", locationLabel: label };
  } catch {
    if (cached) return { snapshot: cached.forecast, fetchedAt: cached.fetchedAt.toISOString(), status: "stale", locationLabel: label };
    return { snapshot: null, fetchedAt: null, status: "none", locationLabel: label };
  }
}

export interface Place {
  name: string;
  region: string | null;
  country: string | null;
  lat: number;
  lon: number;
}

const geoSchema = z.object({
  results: z
    .array(
      z.object({
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        admin1: z.string().optional(),
        country: z.string().optional(),
      }),
    )
    .optional(),
});

export function parseGeocode(raw: unknown): Place[] {
  return (geoSchema.parse(raw).results ?? []).map((r) => ({
    name: r.name,
    region: r.admin1 ?? null,
    country: r.country ?? null,
    lat: roundCoord(r.latitude),
    lon: roundCoord(r.longitude),
  }));
}

export async function geocode(query: string): Promise<Place[]> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", query);
  url.searchParams.set("count", "6");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
  if (!res.ok) throw new Error(`geocode HTTP ${res.status}`);
  return parseGeocode(await res.json());
}
