import { CloudRain, CloudSun, Snowflake, Sun, Sunset, WifiOff } from "lucide-react";
import Link from "next/link";
import type { WeatherView } from "@/lib/outfits/generate";
import { cn } from "@/lib/utils";

const time = new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" });
const dayTime = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function WeatherBadge({ weather, ignored }: { weather: WeatherView; ignored: boolean }) {
  const s = weather.summary;
  if (weather.status === "none" || !s) {
    return (
      <p className="text-sm text-muted-foreground">
        {weather.locationLabel ? (
          <>
            <WifiOff aria-hidden className="mr-1.5 inline size-4" />
            No forecast available offline; weather isn’t scored.
          </>
        ) : (
          <>
            No home city yet.{" "}
            <Link href="/fit" className="text-foreground underline underline-offset-4">
              Add it on the Fit page
            </Link>{" "}
            to score the weather.
          </>
        )}
      </p>
    );
  }

  const Icon =
    s.precipProb >= 60 ? CloudRain : s.dayFeelsC >= 32 ? Sun : s.dayFeelsC < 10 ? Snowflake : s.dayToEveningDelta >= 6 ? Sunset : CloudSun;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-sm", ignored && "opacity-50")}>
      <Icon aria-hidden className="size-5" />
      <span className="tabular-nums">
        Feels <strong className="font-semibold">{Math.round(s.dayFeelsC)}°</strong> by day,{" "}
        <strong className="font-semibold">{Math.round(s.eveningFeelsC)}°</strong> evening · {s.precipProb}% rain · {s.humidity}% humid
      </span>
      <span className="text-xs text-muted-foreground">
        {weather.locationLabel}
        {weather.fetchedAt &&
          (weather.status === "stale"
            ? ` · offline, forecast from ${dayTime.format(new Date(weather.fetchedAt))}`
            : ` · updated ${time.format(new Date(weather.fetchedAt))}`)}
        {ignored && " · ignored for this look"}
      </span>
    </div>
  );
}
