import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { weatherSnapshots, type BodyProfile } from "@/lib/db/schema";
import { openMeteo, readWeather, type SnapshotStore } from "./open-meteo";
import type { WeatherReading } from "./types";

export const pgSnapshotStore: SnapshotStore = {
  async get(key) {
    const [row] = await getDb().select().from(weatherSnapshots).where(eq(weatherSnapshots.locationKey, key)).limit(1);
    return row ? { fetchedAt: row.fetchedAt, forecast: row.forecast } : null;
  },
  async put(key, forecast, fetchedAt) {
    await getDb()
      .insert(weatherSnapshots)
      .values({ locationKey: key, forecast, fetchedAt })
      .onConflictDoUpdate({ target: weatherSnapshots.locationKey, set: { forecast, fetchedAt } });
  },
};

export function homeWeather(profile: BodyProfile | null, now = new Date()): Promise<WeatherReading> {
  return readWeather({
    lat: profile?.homeLat ?? null,
    lon: profile?.homeLon ?? null,
    label: profile?.homeCity ?? null,
    provider: openMeteo,
    store: pgSnapshotStore,
    now,
  });
}
