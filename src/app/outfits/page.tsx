import type { Metadata } from "next";
import { OutfitStudio } from "@/components/outfits/outfit-studio";
import { RecentWear } from "@/components/outfits/recent-wear";
import { ScoreCheck } from "@/components/outfits/score-check";
import { scoreCheck } from "@/lib/outfits/score-check";
import { generateOutfits } from "@/lib/outfits/generate";
import { OCCASION_BANDS, type OccasionBand } from "@/lib/wardrobe/taxonomy";
import { recentWearLogs } from "@/lib/wear/store";
import { isUuid } from "@/lib/wardrobe/queries";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Outfits · CopOrDrop" };

export default async function OutfitsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const raw = Array.isArray(params.occasion) ? params.occasion[0] : params.occasion;
  const occasion: OccasionBand = (OCCASION_BANDS as readonly string[]).includes(raw ?? "") ? (raw as OccasionBand) : "casual_hangout";
  const ignore = params.indoor === "1";
  const rawInspired = Array.isArray(params.inspired) ? params.inspired[0] : params.inspired;
  const inspiredBy = rawInspired && isUuid(rawInspired) ? rawInspired : null;
  const [initial, recent, check] = await Promise.all([
    generateOutfits({ occasion, ignoreWeather: ignore, inspiredBy }),
    recentWearLogs(5),
    scoreCheck(),
  ]);

  return (
    <div className="mx-auto grid max-w-[1440px] gap-6 px-5 py-10 sm:px-8">
      <PageHeader
        title="Outfits"
        description="Built from your closet, your wear history and today’s weather. Swap anything, then log what you actually wore."
      />
      <OutfitStudio key={`${occasion}-${ignore}-${initial.inspiredBy}-${initial.logCount}`} initial={initial} initialOccasion={occasion} initialIgnore={ignore} />
      <RecentWear logs={recent} />
      <ScoreCheck check={check} />
    </div>
  );
}
