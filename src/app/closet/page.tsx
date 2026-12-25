import type { Metadata } from "next";
import { ClosetView } from "@/components/closet/closet-view";
import { aiStatusForItems, applyFinishedJobs } from "@/lib/ai/jobs";
import { parseClosetFilters } from "@/lib/wardrobe/filters";
import { countLiveItems, getItem, isUuid, kindCounts, listItems } from "@/lib/wardrobe/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Closet · CopOrDrop" };

export default async function ClosetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = parseClosetFilters(params);
  const itemParam = Array.isArray(params.item) ? params.item[0] : params.item;

  // Copy any finished AI results onto items before rendering (cheap when nothing is pending).
  await applyFinishedJobs().catch((e: unknown) => console.error("applying AI results failed", e instanceof Error ? e.message : e));
  const [items, totalCount, counts] = await Promise.all([listItems(filters), countLiveItems(), kindCounts()]);
  // Keep a selection that is still visible; fall back to a direct lookup for deep links.
  const selected = isUuid(itemParam)
    ? (items.find((i) => i.id === itemParam) ?? (await getItem(itemParam)))
    : null;

  const ids = [...new Set([...items.map((i) => i.id), ...(selected ? [selected.id] : [])])];
  const aiStatus = await aiStatusForItems(ids);

  return <ClosetView items={items} filters={filters} selected={selected} totalCount={totalCount} kindCounts={counts} aiStatus={aiStatus} />;
}
