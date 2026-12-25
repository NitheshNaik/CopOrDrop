import {
  CATEGORIES,
  SUB_CATEGORIES,
  SUB_CATEGORY_LABELS,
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
  /** Whole categories. */
  categories: Category[];
  /** Single types inside a category, as "category.sub" (e.g. "pants.jeans"). */
  types: string[];
  occasion: OccasionBand | null;
  visualWeight: VisualWeight | null;
  fabricWeight: (typeof WEIGHT_TIERS)[number] | null;
  tailoring: boolean;
  /** null = everything except archived. */
  status: WearTestStatus | null;
}

export const EMPTY_FILTERS: ClosetFilters = {
  categories: [],
  types: [],
  occasion: null,
  visualWeight: null,
  fabricWeight: null,
  tailoring: false,
  status: null,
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
  const types = (first(params.type) ?? "").split(",").filter(isTypeKey);
  return {
    categories: [...new Set(categories)],
    types: [...new Set(types)],
    occasion: pick(OCCASION_BANDS, first(params.occasion)),
    visualWeight: pick(VISUAL_WEIGHTS, first(params.weight)),
    fabricWeight: pick(WEIGHT_TIERS, first(params.fabric)),
    tailoring: first(params.tailoring) === "1",
    status: pick(WEAR_TEST_STATUSES, first(params.status)),
  };
}

export function filtersToSearch(filters: ClosetFilters, item?: string | null): string {
  const sp = new URLSearchParams();
  if (filters.categories.length) sp.set("category", filters.categories.join(","));
  if (filters.types.length) sp.set("type", filters.types.join(","));
  if (filters.occasion) sp.set("occasion", filters.occasion);
  if (filters.visualWeight) sp.set("weight", filters.visualWeight);
  if (filters.fabricWeight) sp.set("fabric", filters.fabricWeight);
  if (filters.tailoring) sp.set("tailoring", "1");
  if (filters.status) sp.set("status", filters.status);
  if (item) sp.set("item", item);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function activeFilterCount(f: ClosetFilters): number {
  return (
    f.categories.length +
    f.types.length +
    Number(Boolean(f.occasion)) +
    Number(Boolean(f.visualWeight)) +
    Number(Boolean(f.fabricWeight)) +
    Number(f.tailoring) +
    Number(Boolean(f.status))
  );
}

/** Filters kept behind the "Filters" button (everything but search and category). */
export type RefineKey = "occasion" | "visualWeight" | "fabricWeight" | "status" | "tailoring";

export function refineCount(f: ClosetFilters): number {
  return Number(Boolean(f.occasion)) + Number(Boolean(f.visualWeight)) + Number(Boolean(f.fabricWeight)) + Number(Boolean(f.status)) + Number(f.tailoring);
}

/** The same filters with one refinement removed (for its "×" chip). */
export function withoutRefine(f: ClosetFilters, key: RefineKey): ClosetFilters {
  return key === "tailoring" ? { ...f, tailoring: false } : { ...f, [key]: null };
}

/* ---------- Kinds of garment: Tops, Bottoms, Shoes, Accessories ---------- */

export const typeKey = (category: Category, sub: string) => `${category}.${sub}`;

export function isTypeKey(v: string): boolean {
  const [category, sub, extra] = v.split(".");
  if (extra !== undefined || !category || !sub) return false;
  return (SUB_CATEGORIES[category as Category] ?? []).includes(sub);
}

/** One filter option: a whole category, or one type inside it. */
export interface KindOption {
  key: string;
  label: string;
  category: Category;
  sub?: string;
}

export interface KindGroup {
  id: "tops" | "bottoms" | "shoes" | "accessories";
  label: string;
  /** "All tops" selects these whole categories. */
  categories: Category[];
  options: KindOption[];
}

const whole = (category: Category, label: string): KindOption => ({ key: category, label, category });
const typesOf = (category: Category): KindOption[] =>
  (SUB_CATEGORIES[category] ?? []).map((sub) => ({ key: typeKey(category, sub), label: SUB_CATEGORY_LABELS[sub] ?? sub, category, sub }));

/** Every category sits in exactly one group. */
export const KIND_GROUPS: KindGroup[] = [
  {
    id: "tops",
    label: "Tops",
    categories: ["shirt", "tshirt", "kurta", "outerwear"],
    options: [whole("shirt", "Shirts"), whole("tshirt", "T-shirts"), whole("kurta", "Kurtas"), whole("outerwear", "Outerwear")],
  },
  {
    id: "bottoms",
    label: "Bottoms",
    categories: ["pants", "shorts", "ethnic_bottom"],
    options: [...typesOf("pants"), whole("shorts", "Shorts"), whole("ethnic_bottom", "Ethnic bottoms")],
  },
  { id: "shoes", label: "Shoes", categories: ["shoes"], options: typesOf("shoes") },
  {
    id: "accessories",
    label: "Accessories",
    categories: ["hat", "socks", "dupatta", "accessory"],
    options: [whole("hat", "Hats"), whole("socks", "Socks"), whole("dupatta", "Dupattas"), whole("accessory", "Other accessories")],
  },
];

const groupOf = (c: Category) => KIND_GROUPS.find((g) => g.categories.includes(c))!;

export const isGroupOn = (f: ClosetFilters, g: KindGroup) => g.categories.every((c) => f.categories.includes(c));

/** Selecting a whole group replaces any narrower picks inside it; selecting it again clears them. */
export function toggleGroup(f: ClosetFilters, g: KindGroup): ClosetFilters {
  const inGroup = (c: string) => g.categories.includes(c.split(".")[0] as Category);
  const categories = f.categories.filter((c) => !inGroup(c));
  const types = f.types.filter((t) => !inGroup(t));
  return isGroupOn(f, g) ? { ...f, categories, types } : { ...f, categories: [...categories, ...g.categories], types };
}

/** An option is on when picked itself or when its whole category is picked. */
export const isOptionOn = (f: ClosetFilters, o: KindOption) =>
  f.categories.includes(o.category) || (o.sub !== undefined && f.types.includes(o.key));

export function toggleOption(f: ClosetFilters, o: KindOption): ClosetFilters {
  if (o.sub === undefined) {
    const on = f.categories.includes(o.category);
    return { ...f, categories: on ? f.categories.filter((c) => c !== o.category) : [...f.categories, o.category] };
  }
  if (f.categories.includes(o.category)) {
    // Whole category was on: keep its other types, drop this one.
    const others = typesOf(o.category).map((x) => x.key).filter((k) => k !== o.key);
    return { ...f, categories: f.categories.filter((c) => c !== o.category), types: [...new Set([...f.types, ...others])] };
  }
  const on = f.types.includes(o.key);
  return { ...f, types: on ? f.types.filter((t) => t !== o.key) : [...f.types, o.key] };
}

/** Garments per group and option, from per-category and per-"category.sub" counts. */
export function kindCount(counts: Record<string, number>, keyOrGroup: string | KindGroup): number {
  if (typeof keyOrGroup === "string") return counts[keyOrGroup] ?? 0;
  return keyOrGroup.categories.reduce((n, c) => n + (counts[c] ?? 0), 0);
}

/** Groups to show as chips under the header: ones you own, plus any that is on. */
export function chipGroups(counts: Record<string, number>, f: ClosetFilters): KindGroup[] {
  return KIND_GROUPS.filter((g) => kindCount(counts, g) > 0 || isGroupOn(f, g));
}

/**
 * The narrower kind picks (not covered by a whole group chip), for the removable chips and the
 * Filters badge.
 */
export function kindPicks(f: ClosetFilters): { label: string; remove: ClosetFilters }[] {
  const picks: { label: string; remove: ClosetFilters }[] = [];
  for (const c of f.categories) {
    if (isGroupOn(f, groupOf(c))) continue;
    const option = groupOf(c).options.find((o) => o.key === c);
    picks.push({ label: option?.label ?? c, remove: { ...f, categories: f.categories.filter((x) => x !== c) } });
  }
  for (const t of f.types) {
    const [c, sub] = t.split(".") as [Category, string];
    if (f.categories.includes(c)) continue;
    picks.push({ label: SUB_CATEGORY_LABELS[sub] ?? sub, remove: { ...f, types: f.types.filter((x) => x !== t) } });
  }
  return picks;
}
