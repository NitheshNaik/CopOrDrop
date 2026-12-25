import type { Metadata } from "next";
import { isNull } from "drizzle-orm";
import { FitReport, type FitReportData } from "@/components/fit/fit-report";
import { ProfileForm } from "@/components/fit/profile-form";
import { getDb } from "@/lib/db/client";
import { wardrobeItems } from "@/lib/db/schema";
import { computeRatios, easeChecks, styleTips, tailoringSuggestions } from "@/lib/engine/proportions";
import { toEngineItem } from "@/lib/engine/types";
import { getProfile, toBodyMeasurements } from "@/lib/profile/store";
import { BODY_FIELDS } from "@/lib/profile/vocab";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fit & proportions · CopOrDrop" };

export default async function FitPage() {
  const [profile, rows] = await Promise.all([
    getProfile(),
    getDb().select().from(wardrobeItems).where(isNull(wardrobeItems.deletedAt)).orderBy(wardrobeItems.category, wardrobeItems.name),
  ]);
  const body = toBodyMeasurements(profile);
  const items = rows.map(toEngineItem).filter((i) => i.wearTestStatus !== "archived");

  const garments: FitReportData["garments"] = [];
  const tailoring: FitReportData["tailoring"] = [];
  for (const item of items) {
    const checks = body ? easeChecks(item, body) : [];
    if (checks.length) garments.push({ id: item.id, name: item.name, checks });
    const suggestions = tailoringSuggestions(item, checks);
    if (suggestions.length || item.tailoringNote) tailoring.push({ id: item.id, name: item.name, suggestions, note: item.tailoringNote });
  }

  const ratios = body ? computeRatios(body) : { chestToWaistDelta: null, shoulderToHipRatio: null, legToHeightRatio: null };
  const data: FitReportData = {
    ratios,
    tips: styleTips(ratios),
    garments,
    tailoring,
    fitPreference: profile?.fitPreference ?? "relaxed",
    missing: BODY_FIELDS.filter((f) => f.required && (profile?.[camel(f.key)] ?? null) === null).map((f) => f.label),
  };

  return (
    <div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-x-16">
      {/* Full width so the heading matches every other page in size and position. */}
      <PageHeader
        className="lg:col-span-2"
        title="Fit & proportions"
        description="Your measurements stay on this laptop. They turn garment measurements into ease, a tailoring queue and better outfit picks."
      />
      <div className="grid content-start gap-6">
        <ProfileForm profile={profile} />
      </div>
      <FitReport data={data} />
    </div>
  );
}

function camel(k: string) {
  return k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()) as keyof NonNullable<Awaited<ReturnType<typeof getProfile>>>;
}
