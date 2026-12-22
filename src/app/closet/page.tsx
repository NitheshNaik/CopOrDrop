import type { Metadata } from "next";
import { ClosetView } from "@/components/closet/closet-view";
import { parseClosetFilters } from "@/lib/wardrobe/filters";
import { countLiveItems, getItem, isUuid, listItems } from "@/lib/wardrobe/queries";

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

  const [items, totalCount] = await Promise.all([listItems(filters), countLiveItems()]);
  // Keep a selection that is still visible; fall back to a direct lookup for deep links.
  const selected = isUuid(itemParam)
    ? (items.find((i) => i.id === itemParam) ?? (await getItem(itemParam)))
    : null;

  return <ClosetView items={items} filters={filters} selected={selected} totalCount={totalCount} />;
}
