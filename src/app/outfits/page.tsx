import type { Metadata } from "next";
import { OutfitStudio } from "@/components/outfits/outfit-studio";
import { RecentWear } from "@/components/outfits/recent-wear";
import { generateOutfits } from "@/lib/outfits/generate";
import { OCCASION_BANDS, type OccasionBand } from "@/lib/wardrobe/taxonomy";
import { recentWearLogs } from "@/lib/wear/store";
import { isUuid } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Outfits · CopOrDrop" };

export default async function OutfitsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const raw = Array.isArray(params.occasion) ? params.occasion[0] : params.occasion;
  const occasion: OccasionBand = (OCCASION_BANDS as readonly string[]).includes(raw ?? "") ? (raw as OccasionBand) : "casual_hangout";
  const ignore = params.indoor === "1";
  const rawInspired = Array.isArray(params.inspired) ? params.inspired[0] : params.inspired;
  const inspiredBy = rawInspired && isUuid(rawInspired) ? rawInspired : null;
  const [initial, recent] = await Promise.all([generateOutfits({ occasion, ignoreWeather: ignore, inspiredBy }), recentWearLogs(5)]);

  return (
    <div className="mx-auto grid max-w-[1440px] gap-6 px-5 py-8 sm:px-8">
      <header className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h1 className="font-serif text-5xl tracking-tight">Outfits</h1>
        <p className="max-w-md text-sm text-pretty text-muted-foreground">
          Built from your closet, your wear history and today’s weather. Swap anything; log what you actually wore.
        </p>
      </header>
      <OutfitStudio key={`${occasion}-${ignore}-${initial.inspiredBy}-${initial.logCount}`} initial={initial} initialOccasion={occasion} initialIgnore={ignore} />
      <RecentWear logs={recent} />
    </div>
  );
}
