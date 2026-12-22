// Pure form-state helpers shared by the add dialog and the inspector editor.
import { MEASUREMENT_FIELDS, measurementKeys } from "./measurements";
import { SUB_CATEGORIES, type Category } from "./taxonomy";
import { parseLength, toDisplay, type LengthUnit } from "./units";

export interface FabricDraft {
  primary: string;
  blend_notes: string;
  weight_tier: string;
  stretch: string;
  drape: string;
  shrinkage_risk: string;
}

export interface ItemDraft {
  name: string;
  category: Category | "";
  sub_category: string;
  occasion_bands: string[];
  visual_weight: string;
  craft_origin: string;
  tailoring_note: string;
  wear_test_status: string;
  fabric: FabricDraft;
  /** Raw strings as typed, in `unit`. */
  measurements: Record<string, string>;
  /** Stored cm values and how they were first shown, so untouched fields keep exact values (no rounding drift). */
  baseline: Record<string, { raw: string; cm: number }>;
  size_system: string;
  size_value: string;
  unit: LengthUnit;
}

/** The subset of a stored item a draft is built from (snake/camel agnostic input). */
export interface DraftSource {
  name: string;
  category: Category;
  subCategory: string | null;
  occasionBands: string[];
  visualWeight: string | null;
  craftOrigin: string | null;
  tailoringNote: string | null;
  wearTestStatus: string;
  garmentSpecs: {
    measurements_cm: Record<string, number>;
    size: { system: string; value: number } | null;
    fabric: Partial<Record<keyof FabricDraft, string | null>>;
  };
}

const EMPTY_FABRIC: FabricDraft = { primary: "", blend_notes: "", weight_tier: "", stretch: "", drape: "", shrinkage_risk: "" };

export function emptyDraft(unit: LengthUnit): ItemDraft {
  return {
    name: "",
    category: "",
    sub_category: "",
    occasion_bands: [],
    visual_weight: "",
    craft_origin: "",
    tailoring_note: "",
    wear_test_status: "core_staple",
    fabric: { ...EMPTY_FABRIC },
    measurements: {},
    baseline: {},
    size_system: "UK",
    size_value: "",
    unit,
  };
}

const fmt = (n: number) => String(n);

export function draftFromItem(item: DraftSource, unit: LengthUnit): ItemDraft {
  const fabric = { ...EMPTY_FABRIC };
  for (const key of Object.keys(EMPTY_FABRIC) as (keyof FabricDraft)[]) {
    fabric[key] = item.garmentSpecs.fabric[key] ?? "";
  }
  const measurements: Record<string, string> = {};
  const baseline: ItemDraft["baseline"] = {};
  for (const [key, cm] of Object.entries(item.garmentSpecs.measurements_cm)) {
    measurements[key] = fmt(toDisplay(cm, unit));
    baseline[key] = { raw: measurements[key], cm };
  }
  return {
    name: item.name,
    category: item.category,
    sub_category: item.subCategory ?? "",
    occasion_bands: [...item.occasionBands],
    visual_weight: item.visualWeight ?? "",
    craft_origin: item.craftOrigin ?? "",
    tailoring_note: item.tailoringNote ?? "",
    wear_test_status: item.wearTestStatus,
    fabric,
    measurements,
    baseline,
    size_system: item.garmentSpecs.size?.system ?? "UK",
    size_value: item.garmentSpecs.size ? fmt(item.garmentSpecs.size.value) : "",
    unit,
  };
}

/** Switch category: keep only measurements that exist for the new category and a still-valid sub-category. */
export function changeCategory(draft: ItemDraft, category: Category): ItemDraft {
  const keys = new Set(measurementKeys(category));
  const allowedSubs = SUB_CATEGORIES[category];
  const prevAllowed = draft.category ? SUB_CATEGORIES[draft.category] : undefined;
  let sub = draft.sub_category;
  if (allowedSubs ? !allowedSubs.includes(sub) : Boolean(prevAllowed)) sub = "";
  return {
    ...draft,
    category,
    sub_category: sub,
    measurements: Object.fromEntries(Object.entries(draft.measurements).filter(([k]) => keys.has(k))),
  };
}

/** Re-express typed measurements in another unit. Unparseable text is kept as-is. */
export function convertDraftUnit(draft: ItemDraft, unit: LengthUnit): ItemDraft {
  if (draft.unit === unit) return draft;
  const measurements: Record<string, string> = {};
  const baseline: ItemDraft["baseline"] = {};
  for (const [key, raw] of Object.entries(draft.measurements)) {
    const base = draft.baseline[key];
    const untouched = base && base.raw === raw;
    const parsed = parseLength(raw, draft.unit);
    const cm = untouched ? base.cm : "cm" in parsed ? parsed.cm : null;
    measurements[key] = cm !== null ? fmt(toDisplay(cm, unit)) : raw;
    if (cm !== null) baseline[key] = { raw: measurements[key], cm };
  }
  return { ...draft, measurements, baseline, unit };
}

const orNull = (s: string) => (s.trim() ? s.trim() : null);

/**
 * Convert a draft into the API payload. Returns client-side errors for
 * measurements/size; everything else is validated by the shared server schema.
 */
export function draftToPayload(draft: ItemDraft): { payload: Record<string, unknown>; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const measurements_cm: Record<string, number> = {};
  if (draft.category) {
    for (const field of MEASUREMENT_FIELDS[draft.category]) {
      const raw = draft.measurements[field.key] ?? "";
      const base = draft.baseline[field.key];
      if (base && base.raw === raw) {
        measurements_cm[field.key] = base.cm;
        continue;
      }
      const parsed = parseLength(raw, draft.unit);
      if ("error" in parsed) errors[`garment_specs.measurements_cm.${field.key}`] = parsed.error;
      else if (parsed.cm !== null) measurements_cm[field.key] = parsed.cm;
    }
  }

  let size: { system: string; value: number } | null = null;
  if (draft.category === "shoes" && draft.size_value.trim()) {
    const value = Number(draft.size_value.trim().replace(",", "."));
    if (!Number.isFinite(value) || value <= 0 || value > 60) errors["garment_specs.size"] = "Enter a shoe size like 9 or 42";
    else size = { system: draft.size_system, value };
  }

  const fabric = Object.fromEntries(Object.entries(draft.fabric).map(([k, v]) => [k, orNull(v)]));

  return {
    payload: {
      name: draft.name,
      category: draft.category || undefined,
      sub_category: orNull(draft.sub_category),
      occasion_bands: draft.occasion_bands,
      visual_weight: orNull(draft.visual_weight),
      craft_origin: orNull(draft.craft_origin),
      tailoring_note: orNull(draft.tailoring_note),
      wear_test_status: draft.wear_test_status,
      garment_specs: { measurements_cm, size, fabric },
    },
    errors,
  };
}
