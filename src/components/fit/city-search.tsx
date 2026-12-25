"use client";

import { LocateFixed, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Place } from "@/lib/weather/open-meteo";

export interface HomeLocation {
  city: string | null;
  lat: number | null;
  lon: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Pick a home city by name (Open-Meteo search) or approximate device location. */
export function CitySearch({ value, onChange }: { value: HomeLocation; onChange: (v: HomeLocation) => void }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Only the newest search may update the list: a slow earlier reply must not overwrite it.
  const latest = useRef(0);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const search = (q: string) => {
    setQuery(q);
    if (timer.current) clearTimeout(timer.current);
    const seq = ++latest.current;
    if (q.trim().length < 2) {
      setPlaces([]);
      setStatus(null);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(q.trim())}`, { cache: "no-store" });
        const body = (await res.json()) as { places?: Place[]; error?: string };
        if (seq !== latest.current) return;
        setPlaces(body.places ?? []);
        setStatus(body.error ?? (body.places?.length ? null : "No matching places"));
      } catch {
        if (seq === latest.current) setStatus("City search is unavailable right now");
      }
    }, 350);
  };

  const useDevice = () => {
    if (!("geolocation" in navigator)) {
      setStatus("This browser can’t share location");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(false);
        onChange({ city: "Current location (approx.)", lat: round2(pos.coords.latitude), lon: round2(pos.coords.longitude) });
        setStatus(null);
      },
      () => {
        setBusy(false);
        setStatus("Location permission was denied. Search for your city instead.");
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 3_600_000 },
    );
  };

  return (
    <div className="grid gap-2">
      <p className="text-sm">
        {value.city ? (
          <>
            Home: <span className="font-medium">{value.city}</span>{" "}
            <span className="text-muted-foreground tabular-nums">
              ({value.lat?.toFixed(2)}, {value.lon?.toFixed(2)})
            </span>{" "}
            <button type="button" className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => onChange({ city: null, lat: null, lon: null })}>
              Clear
            </button>
          </>
        ) : (
          <span className="text-muted-foreground">No home location yet: outfits won’t use the weather.</span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <label htmlFor={`${id}-q`} className="sr-only">
            Search for your city
          </label>
          <Input
            id={`${id}-q`}
            name="city_search"
            autoComplete="off"
            spellCheck={false}
            placeholder="Search city, e.g. Pune…"
            className="pl-8"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <Button type="button" variant="outline" size="sm" onClick={useDevice} disabled={busy}>
          <LocateFixed aria-hidden /> {busy ? "Locating…" : "Use my location"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Only the city name you type, or your location rounded to about 1 km, is sent to Open-Meteo for the forecast.
      </p>
      <div aria-live="polite" className="text-sm text-muted-foreground">
        {status}
      </div>
      {places.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border">
          {places.map((p) => (
            <li key={`${p.lat},${p.lon},${p.name}`}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                onClick={() => {
                  onChange({ city: [p.name, p.region].filter(Boolean).join(", "), lat: p.lat, lon: p.lon });
                  setPlaces([]);
                  setQuery("");
                }}
              >
                {p.name}
                <span className="text-muted-foreground">{[p.region, p.country].filter(Boolean).map((s) => `, ${s}`).join("")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
