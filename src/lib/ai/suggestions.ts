// Rules for applying AI tag suggestions without ever overriding the user.
//  - Field confirmed by the user → never changed; a differing value becomes a proposal.
//  - Field empty or previously AI-filled → filled automatically and marked as AI-filled.
import type { GarmentSpecs } from "@/lib/wardrobe/validation";
import { SUB_CATEGORIES, type Category } from "@/lib/wardrobe/taxonomy";
import type { TagResult } from "./tag-schema";

export type SuggestionValue = string | string[];

export interface AiSuggestions {
  model: string;
  createdAt: string;
  confidence: "low" | "medium" | "high";
  /** Values the AI wrote into unconfirmed fields. */
  filled: Record<string, SuggestionValue>;
  /** Values the AI would choose for fields the user already set. */
  proposals: Record<string, SuggestionValue>;
}

/** The slice of an item these rules read and write. */
export interface TaggableItem {
  category: Category;
  subCategory: string | null;
  visualWeight: string | null;
  craftOrigin: string | null;
  occasionBands: string[];
  garmentSpecs: GarmentSpecs;
  userConfirmedFields: string[];
  aiSuggestions: AiSuggestions | null;
}

export type ItemPatch = Partial<Pick<TaggableItem, "subCategory" | "visualWeight" | "craftOrigin" | "occasionBands" | "garmentSpecs">>;

export const TAG_PATHS: Record<Exclude<keyof TagResult, "confidence">, string> = {
  sub_category: "sub_category",
  visual_weight: "visual_weight",
  craft_origin: "craft_origin",
  occasion_bands: "occasion_bands",
  fabric_primary: "garment_specs.fabric.primary",
  weight_tier: "garment_specs.fabric.weight_tier",
  stretch: "garment_specs.fabric.stretch",
  drape: "garment_specs.fabric.drape",
};

export const SUGGESTION_PATHS = Object.values(TAG_PATHS);

type FabricKey = keyof GarmentSpecs["fabric"];

export function getPath(item: Omit<TaggableItem, "userConfirmedFields" | "aiSuggestions" | "category">, path: string): SuggestionValue | null {
  switch (path) {
    case "sub_category":
      return item.subCategory;
    case "visual_weight":
      return item.visualWeight;
    case "craft_origin":
      return item.craftOrigin;
    case "occasion_bands":
      return item.occasionBands;
    default: {
      const key = path.replace("garment_specs.fabric.", "") as FabricKey;
      return item.garmentSpecs.fabric[key] ?? null;
    }
  }
}

/** Apply a value at a path onto a patch (based on the current item). */
export function setPath(item: TaggableItem, patch: ItemPatch, path: string, value: SuggestionValue | null): ItemPatch {
  switch (path) {
    case "sub_category":
      return { ...patch, subCategory: (value as string | null) ?? null };
    case "visual_weight":
      return { ...patch, visualWeight: (value as string | null) ?? null };
    case "craft_origin":
      return { ...patch, craftOrigin: (value as string | null) ?? null };
    case "occasion_bands":
      return { ...patch, occasionBands: (value as string[] | null) ?? [] };
    default: {
      const key = path.replace("garment_specs.fabric.", "") as FabricKey;
      const specs = patch.garmentSpecs ?? item.garmentSpecs;
      return { ...patch, garmentSpecs: { ...specs, fabric: { ...specs.fabric, [key]: value ?? null } } };
    }
  }
}

export const isEmpty = (v: SuggestionValue | null | undefined) =>
  v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

export function sameValue(a: SuggestionValue | null | undefined, b: SuggestionValue | null | undefined): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return [...a].sort().join("|") === [...b].sort().join("|");
  return a === b;
}

/** Drop suggestions that break category rules. */
function cleanTag(category: Category, tag: TagResult): Record<string, SuggestionValue | null> {
  const subs = SUB_CATEGORIES[category];
  const sub = tag.sub_category && (!subs || subs.includes(tag.sub_category)) ? tag.sub_category : null;
  return {
    sub_category: sub,
    visual_weight: tag.visual_weight,
    craft_origin: tag.craft_origin,
    occasion_bands: tag.occasion_bands,
    "garment_specs.fabric.primary": tag.fabric_primary,
    "garment_specs.fabric.weight_tier": tag.weight_tier,
    "garment_specs.fabric.stretch": tag.stretch,
    "garment_specs.fabric.drape": tag.drape,
  };
}

export function planTagApplication(
  item: TaggableItem,
  tag: TagResult,
  model: string,
  now: Date = new Date(),
): { patch: ItemPatch; suggestions: AiSuggestions } {
  const confirmed = new Set(item.userConfirmedFields);
  const values = cleanTag(item.category, tag);
  let patch: ItemPatch = {};
  const filled: Record<string, SuggestionValue> = {};
  const proposals: Record<string, SuggestionValue> = {};

  // Keep earlier AI fills that are still in place and not superseded.
  for (const [path, v] of Object.entries(item.aiSuggestions?.filled ?? {})) {
    if (!confirmed.has(path) && sameValue(getPath(item, path), v)) filled[path] = v;
  }

  for (const [path, suggested] of Object.entries(values)) {
    if (isEmpty(suggested)) continue;
    const current = getPath(item, path);
    if (confirmed.has(path)) {
      if (!sameValue(current, suggested)) proposals[path] = suggested!;
      continue;
    }
    const aiOwned = path in filled || isEmpty(current);
    if (!aiOwned) continue; // unconfirmed but set by hand earlier (e.g. imported): leave it
    patch = setPath(item, patch, path, suggested);
    filled[path] = suggested!;
  }

  return {
    patch,
    suggestions: { model, createdAt: now.toISOString(), confidence: tag.confidence, filled, proposals },
  };
}

/** Accept: keep/apply the AI value and mark the field confirmed. */
export function acceptSuggestion(item: TaggableItem, path: string) {
  const s = item.aiSuggestions;
  const value = s?.proposals[path] ?? s?.filled[path];
  if (!s || value === undefined) return null;
  const patch = setPath(item, {}, path, value);
  const { [path]: _f, ...filled } = s.filled;
  const { [path]: _p, ...proposals } = s.proposals;
  void _f;
  void _p;
  return {
    patch,
    confirmed: [...new Set([...item.userConfirmedFields, path])].sort(),
    suggestions: { ...s, filled, proposals },
  };
}

/**
 * Accept several at once (e.g. "Keep all"): each value is applied and its field confirmed, the
 * same as accepting them one by one. `which` picks the AI fills, the proposals, or both.
 */
export function acceptAllSuggestions(item: TaggableItem, which: "filled" | "proposals" | "all" = "all") {
  const s = item.aiSuggestions;
  if (!s) return null;
  const paths = [
    ...(which !== "proposals" ? Object.keys(s.filled) : []),
    ...(which !== "filled" ? Object.keys(s.proposals) : []),
  ];
  if (!paths.length) return null;
  let patch: ItemPatch = {};
  for (const path of paths) patch = setPath(item, patch, path, (s.proposals[path] ?? s.filled[path])!);
  const drop = (rec: Record<string, SuggestionValue>) => Object.fromEntries(Object.entries(rec).filter(([p]) => !paths.includes(p)));
  return {
    patch,
    confirmed: [...new Set([...item.userConfirmedFields, ...paths])].sort(),
    suggestions: { ...s, filled: drop(s.filled), proposals: drop(s.proposals) },
  };
}

/** Dismiss: undo an AI fill (clear the field) or drop a proposal. */
export function dismissSuggestion(item: TaggableItem, path: string) {
  const s = item.aiSuggestions;
  if (!s || (!(path in s.filled) && !(path in s.proposals))) return null;
  const wasFilled = path in s.filled && sameValue(getPath(item, path), s.filled[path]);
  const patch = wasFilled ? setPath(item, {}, path, null) : {};
  const { [path]: _f, ...filled } = s.filled;
  const { [path]: _p, ...proposals } = s.proposals;
  void _f;
  void _p;
  return { patch, suggestions: { ...s, filled, proposals } };
}

/**
 * When the user saves the edit form, AI-filled fields they did not touch stay
 * unconfirmed (still AI suggestions); everything else they saved is confirmed.
 */
export function untouchedAiPaths(
  before: Pick<TaggableItem, "aiSuggestions">,
  after: Omit<TaggableItem, "userConfirmedFields" | "aiSuggestions" | "category">,
): string[] {
  return Object.entries(before.aiSuggestions?.filled ?? {})
    .filter(([path, v]) => sameValue(getPath(after, path), v))
    .map(([path]) => path);
}
