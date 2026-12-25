import { CloudRain, CloudSun, Snowflake, Sun, Sunset, WifiOff } from "lucide-react";
import Link from "next/link";
import type { WeatherView } from "@/lib/outfits/generate";
import { cn } from "@/lib/utils";

const time = new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" });
const dayTime = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The full forecast, for the hover text and screen readers. */
function details(weather: WeatherView): string {
  const s = weather.summary!;
  const when = weather.fetchedAt
    ? weather.status === "stale"
      ? `offline, forecast from ${dayTime.format(new Date(weather.fetchedAt))}`
      : `updated ${time.format(new Date(weather.fetchedAt))}`
    : null;
  return [
    `Feels ${Math.round(s.dayFeelsC)}° by day, ${Math.round(s.eveningFeelsC)}° evening, ${s.precipProb}% rain, ${s.humidity}% humid`,
    [weather.locationLabel, when].filter(Boolean).join("; "),
  ]
    .filter(Boolean)
    .join(". ");
}

/**
 * Compact weather: an icon and today's feels-like, plus a switch to score it or not
 * (off = "Ignore weather" for an event or indoor AC). The full forecast is in the hover text.
 */
export function WeatherBadge({
  weather,
  ignored,
  onIgnoredChange,
  disabled,
}: {
  weather: WeatherView;
  ignored: boolean;
  onIgnoredChange: (ignored: boolean) => void;
  disabled?: boolean;
}) {
  const s = weather.summary;
  if (weather.status === "none" || !s) {
    return weather.locationLabel ? (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" title="No forecast available offline; weather isn’t scored.">
        <WifiOff aria-hidden className="size-4" />
        Offline
        <span className="sr-only">: no forecast, so weather isn’t scored.</span>
      </p>
    ) : (
      <Link href="/fit" className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
        Add your city for weather
      </Link>
    );
  }

  const Icon =
    s.precipProb >= 60 ? CloudRain : s.dayFeelsC >= 32 ? Sun : s.dayFeelsC < 10 ? Snowflake : s.dayToEveningDelta >= 6 ? Sunset : CloudSun;
  const info = details(weather);
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className={cn("flex items-center gap-1.5 transition-opacity", ignored && "opacity-40")} title={info}>
        <Icon aria-hidden className="size-5" />
        <span className="font-medium tabular-nums" aria-hidden>
          {Math.round(s.dayFeelsC)}°
        </span>
        <span className="sr-only">{info}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={!ignored}
        aria-label="Score the weather"
        title={ignored ? "Weather ignored (event / indoor AC)" : "Weather counts. Switch off for an event or indoor AC"}
        disabled={disabled}
        onClick={() => onIgnoredChange(!ignored)}
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
          ignored ? "bg-transparent" : "bg-primary",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "block size-3 rounded-full transition-transform motion-reduce:transition-none",
            ignored ? "translate-x-0.5 bg-foreground" : "translate-x-[18px] bg-primary-foreground",
          )}
        />
      </button>
    </div>
  );
}
