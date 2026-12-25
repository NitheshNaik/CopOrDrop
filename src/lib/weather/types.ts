/** Hourly forecast for the next ~24 h, as stored in weather_snapshots. */
export interface ForecastHour {
  /** Local time, ISO without offset, e.g. "2026-12-25T14:00". */
  time: string;
  tempC: number;
  apparentC: number;
  humidity: number;
  precipProb: number;
}

export interface ForecastSnapshot {
  lat: number;
  lon: number;
  timezone: string;
  hours: ForecastHour[];
}

export interface WeatherReading {
  snapshot: ForecastSnapshot | null;
  fetchedAt: string | null;
  /** live = fetched now or cached < 30 min; stale = older fallback; none = no data. */
  status: "live" | "stale" | "none";
  locationLabel: string | null;
}
