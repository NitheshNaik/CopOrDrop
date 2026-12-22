import {
  CATEGORIES,
  OCCASION_BANDS,
  VISUAL_WEIGHTS,
  WEAR_TEST_STATUSES,
  WEIGHT_TIERS,
  type Category,
  type OccasionBand,
  type VisualWeight,
  type WearTestStatus,
} from "./taxonomy";

export interface ClosetFilters {
  categories: Category[];
  occasion: OccasionBand | null;
  visualWeight: VisualWeight | null;
  fabricWeight: (typeof WEIGHT_TIERS)[number] | null;
  tailoring: boolean;
  /** null = everything except archived. */
  status: WearTestStatus | null;
  q: string;
}

export const EMPTY_FILTERS: ClosetFilters = {
  categories: [],
  occasion: null,
  visualWeight: null,
  fabricWeight: null,
  tailoring: false,
  status: null,
  q: "",
};

type Params = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pick = <T extends string>(list: readonly T[], v: string | undefined): T | null =>
  v && (list as readonly string[]).includes(v) ? (v as T) : null;

/** Parse URL search params; unknown values are ignored rather than erroring. */
export function parseClosetFilters(params: Params): ClosetFilters {
  const categories = (first(params.category) ?? "")
    .split(",")
    .map((c) => pick(CATEGORIES, c))
    .filter((c): c is Category => c !== null);
  return {
    categories: [...new Set(categories)],
    occasion: pick(OCCASION_BANDS, first(params.occasion)),
    visualWeight: pick(VISUAL_WEIGHTS, first(params.weight)),
    fabricWeight: pick(WEIGHT_TIERS, first(params.fabric)),
    tailoring: first(params.tailoring) === "1",
    status: pick(WEAR_TEST_STATUSES, first(params.status)),
    q: (first(params.q) ?? "").trim().slice(0, 100),
  };
}

export function filtersToSearch(filters: ClosetFilters, item?: string | null): string {
  const sp = new URLSearchParams();
  if (filters.categories.length) sp.set("category", filters.categories.join(","));
  if (filters.occasion) sp.set("occasion", filters.occasion);
  if (filters.visualWeight) sp.set("weight", filters.visualWeight);
  if (filters.fabricWeight) sp.set("fabric", filters.fabricWeight);
  if (filters.tailoring) sp.set("tailoring", "1");
  if (filters.status) sp.set("status", filters.status);
  if (filters.q) sp.set("q", filters.q);
  if (item) sp.set("item", item);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function activeFilterCount(f: ClosetFilters): number {
  return (
    f.categories.length +
    Number(Boolean(f.occasion)) +
    Number(Boolean(f.visualWeight)) +
    Number(Boolean(f.fabricWeight)) +
    Number(f.tailoring) +
    Number(Boolean(f.status)) +
    Number(Boolean(f.q))
  );
}
