import { describe, expect, it } from "vitest";
import raw from "./__fixtures__/open-meteo-forecast.json";
import { CACHE_MS, locationKey, parseGeocode, parseOpenMeteo, readWeather, type SnapshotStore, type WeatherProvider } from "./open-meteo";
import type { ForecastSnapshot } from "./types";

const NOW = new Date("2026-12-25T06:00:00Z");

function memoryStore(initial?: { fetchedAt: Date; forecast: ForecastSnapshot }): SnapshotStore & { puts: number } {
  let row = initial ?? null;
  return {
    puts: 0,
    async get() {
      return row;
    },
    async put(_k, forecast, fetchedAt) {
      this.puts++;
      row = { forecast, fetchedAt };
    },
  };
}

const snapshot = parseOpenMeteo(18.5204, 73.8567, raw);
const okProvider = (calls: { n: number }): WeatherProvider => ({
  async forecast() {
    calls.n++;
    return snapshot;
  },
});
const downProvider: WeatherProvider = {
  async forecast() {
    throw new Error("offline");
  },
};

describe("parseOpenMeteo", () => {
  it("parses hours, rounds coordinates and drops hours with missing values", () => {
    expect(snapshot.lat).toBe(18.52);
    expect(snapshot.lon).toBe(73.86);
    expect(snapshot.timezone).toBe("Asia/Kolkata");
    expect(snapshot.hours).toHaveLength(23); // hour 3 had no feels-like value
    expect(snapshot.hours.at(-1)!.precipProb).toBe(0); // null rain chance → 0
  });

  it("rejects malformed responses", () => {
    expect(() => parseOpenMeteo(0, 0, { hourly: {} })).toThrow();
  });
});

describe("readWeather", () => {
  const base = { lat: 18.5204, lon: 73.8567, label: "Pune" };

  it("reports none without a saved location", async () => {
    const r = await readWeather({ ...base, lat: null, provider: downProvider, store: memoryStore(), now: NOW });
    expect(r.status).toBe("none");
  });

  it("serves the cache for 30 minutes without calling the provider", async () => {
    const calls = { n: 0 };
    const store = memoryStore({ fetchedAt: new Date(NOW.getTime() - CACHE_MS + 60_000), forecast: snapshot });
    const r = await readWeather({ ...base, provider: okProvider(calls), store, now: NOW });
    expect(r.status).toBe("live");
    expect(calls.n).toBe(0);
  });

  it("refetches a fresh-looking cache that is for another day (just after midnight)", async () => {
    const calls = { n: 0 };
    const nextDay = new Date(NOW.getTime() + 24 * 3600_000);
    const store = memoryStore({ fetchedAt: new Date(nextDay.getTime() - 60_000), forecast: snapshot });
    await readWeather({ ...base, provider: okProvider(calls), store, now: nextDay });
    expect(calls.n).toBe(1);
  });

  it("refreshes after 30 minutes and stores the result", async () => {
    const calls = { n: 0 };
    const store = memoryStore({ fetchedAt: new Date(NOW.getTime() - CACHE_MS - 1), forecast: snapshot });
    const r = await readWeather({ ...base, provider: okProvider(calls), store, now: NOW });
    expect(r).toMatchObject({ status: "live", fetchedAt: NOW.toISOString() });
    expect(calls.n).toBe(1);
    expect(store.puts).toBe(1);
  });

  it("falls back to the last forecast when offline, or none", async () => {
    const old = new Date("2026-12-24T06:00:00Z");
    const stale = await readWeather({ ...base, provider: downProvider, store: memoryStore({ fetchedAt: old, forecast: snapshot }), now: NOW });
    expect(stale).toMatchObject({ status: "stale", fetchedAt: old.toISOString() });
    const none = await readWeather({ ...base, provider: downProvider, store: memoryStore(), now: NOW });
    expect(none.status).toBe("none");
  });

  it("keys locations by rounded coordinates", () => {
    expect(locationKey(18.5204, 73.8567)).toBe("18.52,73.86");
    expect(locationKey(18.5249, 73.8551)).toBe(locationKey(18.5204, 73.8567));
  });
});

describe("parseGeocode", () => {
  it("maps results and rounds coordinates", () => {
    expect(parseGeocode({ results: [{ name: "Pune", latitude: 18.51957, longitude: 73.85535, admin1: "Maharashtra", country: "India" }] })).toEqual([
      { name: "Pune", region: "Maharashtra", country: "India", lat: 18.52, lon: 73.86 },
    ]);
    expect(parseGeocode({})).toEqual([]);
  });
});
