"use client";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { changeCategory, convertDraftUnit, type ItemDraft } from "@/lib/wardrobe/draft";
import { MEASUREMENT_FIELDS } from "@/lib/wardrobe/measurements";
import {
  CATEGORY_GROUPS,
  CATEGORY_LABELS,
  CRAFT_ORIGIN_SUGGESTIONS,
  DRAPES,
  FABRIC_OPTION_LABELS,
  OCCASION_BANDS,
  OCCASION_LABELS,
  SHRINKAGE_RISKS,
  SIZE_SYSTEMS,
  STRETCH_LEVELS,
  SUB_CATEGORIES,
  SUB_CATEGORY_LABELS,
  VISUAL_WEIGHTS,
  VISUAL_WEIGHT_LABELS,
  WEAR_TEST_LABELS,
  WEAR_TEST_STATUSES,
  WEIGHT_TIERS,
  isCategory,
} from "@/lib/wardrobe/taxonomy";
import { cn } from "@/lib/utils";
import { Field, fieldId, selectClass } from "./field";
import { SizeChartHelper } from "./size-chart-helper";
import { UnitToggle } from "./unit-toggle";
import { useUnit } from "./use-unit";

export const pillClass =
  "h-auto min-h-9 rounded-none border-2 border-border px-3.5 py-1.5 text-sm font-normal data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:font-bold data-[state=on]:text-primary-foreground";

type Errors = Record<string, string>;

/** Draft in the user's current unit; parents store whatever this hands back. */
export function useDraftInUnit(draft: ItemDraft): ItemDraft {
  const [unit] = useUnit();
  return convertDraftUnit(draft, unit);
}

export function ItemNameField({ draft, onChange, errors }: { draft: ItemDraft; onChange: (next: ItemDraft) => void; errors: Errors }) {
  return (
    <Field path="name" label="Name" hint="What you’d call it, e.g. “Ivory chanderi kurta”" error={errors.name}>
      {(a) => (
        <Input {...a} name="name" autoComplete="off" maxLength={120} value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} />
      )}
    </Field>
  );
}

export function ItemCoreFields({
  draft,
  onChange,
  errors,
  showName = true,
}: {
  draft: ItemDraft;
  onChange: (next: ItemDraft) => void;
  errors: Errors;
  /** False when the form shows <ItemNameField /> somewhere else. */
  showName?: boolean;
}) {
  const subOptions = draft.category ? SUB_CATEGORIES[draft.category] : undefined;
  return (
    <div className="grid gap-6">
      <fieldset className="grid gap-3" data-invalid={Boolean(errors.category) || undefined}>
        <legend className="mb-1 text-sm font-medium">Category</legend>
        {CATEGORY_GROUPS.map((group) => (
          <div key={group.label} className="grid gap-2">
            <p className="text-xs text-muted-foreground">{group.label}</p>
            <ToggleGroup
              type="single"
              value={draft.category}
              onValueChange={(v) => isCategory(v) && onChange(changeCategory(draft, v))}
              aria-label={`${group.label} categories`}
              className="flex w-full flex-wrap gap-2"
              spacing={2}
            >
              {group.categories.map((c) => (
                <ToggleGroupItem key={c} value={c} className={pillClass}>
                  {CATEGORY_LABELS[c]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ))}
        {errors.category && <p className="text-xs text-destructive">{errors.category}</p>}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        {showName && <ItemNameField draft={draft} onChange={onChange} errors={errors} />}

        {draft.category && (
          <Field path="sub_category" label="Type" error={errors.sub_category}>
            {(a) =>
              subOptions ? (
                <select
                  {...a}
                  name="sub_category"
                  className={selectClass}
                  value={draft.sub_category}
                  onChange={(e) => onChange({ ...draft, sub_category: e.target.value })}
                >
                  <option value="">Not set</option>
                  {subOptions.map((s) => (
                    <option key={s} value={s}>
                      {SUB_CATEGORY_LABELS[s] ?? s}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  {...a}
                  name="sub_category"
                  autoComplete="off"
                  maxLength={60}
                  placeholder="Optional, e.g. Oxford, Angrakha…"
                  value={draft.sub_category}
                  onChange={(e) => onChange({ ...draft, sub_category: e.target.value })}
                />
              )
            }
          </Field>
        )}
      </div>

      <fieldset id={fieldId("occasion_bands")} className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Occasions</legend>
        <ToggleGroup
          type="multiple"
          value={draft.occasion_bands}
          onValueChange={(v) => onChange({ ...draft, occasion_bands: v })}
          aria-label="Occasions"
          className="flex w-full flex-wrap gap-2"
          spacing={2}
        >
          {OCCASION_BANDS.map((o) => (
            <ToggleGroupItem key={o} value={o} className={pillClass}>
              {OCCASION_LABELS[o]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </fieldset>
    </div>
  );
}

function OptionSelect({
  path,
  label,
  value,
  options,
  labels,
  onChange,
  error,
}: {
  path: string;
  label: string;
  value: string;
  options: readonly string[];
  labels: Record<string, string>;
  onChange: (v: string) => void;
  error?: string;
}) {
  return (
    <Field path={path} label={label} error={error}>
      {(a) => (
        <select {...a} name={path} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Not set</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {labels[o] ?? o}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function ItemDetailFields({
  draft,
  onChange,
  errors,
}: {
  draft: ItemDraft;
  onChange: (next: ItemDraft) => void;
  errors: Errors;
}) {
  const fields = draft.category ? MEASUREMENT_FIELDS[draft.category] : [];
  const setFabric = (key: keyof ItemDraft["fabric"], value: string) =>
    onChange({ ...draft, fabric: { ...draft.fabric, [key]: value } });

  return (
    <div className="grid gap-8">
      {draft.category && (fields.length > 0 || draft.category === "shoes") && (
        <section className="grid gap-3 border-t-2 border-border pt-6">
          <div className="flex min-h-8 items-center justify-between gap-3">
            <h3 className="text-lg">Measurements</h3>
            {fields.length > 0 && <UnitToggle />}
          </div>
          <p className="text-sm text-muted-foreground">
            Measure the garment, not your body. Leave anything you don’t know blank.
          </p>
          {fields.length > 0 && (
            <SizeChartHelper
              category={draft.category}
              unit={draft.unit}
              onUse={(m) => onChange({ ...draft, measurements: { ...draft.measurements, ...m } })}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {draft.category === "shoes" && (
              <div className="grid grid-cols-[6rem_1fr] gap-3">
                <OptionSelect
                  path="size_system"
                  label="Size system"
                  value={draft.size_system}
                  options={SIZE_SYSTEMS}
                  labels={{ UK: "UK", EU: "EU", US: "US" }}
                  onChange={(v) => onChange({ ...draft, size_system: v || "UK" })}
                />
                <Field path="garment_specs.size" label="Size" error={errors["garment_specs.size"]}>
                  {(a) => (
                    <Input
                      {...a}
                      name="size_value"
                      inputMode="decimal"
                      autoComplete="off"
                      className="tabular-nums"
                      value={draft.size_value}
                      onChange={(e) => onChange({ ...draft, size_value: e.target.value })}
                    />
                  )}
                </Field>
              </div>
            )}
            {fields.map((m) => {
              const path = `garment_specs.measurements_cm.${m.key}`;
              return (
                <Field key={m.key} path={path} label={m.core ? m.label : `${m.label} (optional)`} hint={m.hint} error={errors[path]}>
                  {(a) => (
                    <div className="relative">
                      <Input
                        {...a}
                        name={m.key}
                        inputMode="decimal"
                        autoComplete="off"
                        className="pr-10 tabular-nums"
                        value={draft.measurements[m.key] ?? ""}
                        onChange={(e) => onChange({ ...draft, measurements: { ...draft.measurements, [m.key]: e.target.value } })}
                      />
                      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                        {draft.unit}
                      </span>
                    </div>
                  )}
                </Field>
              );
            })}
          </div>
        </section>
      )}

      <section className="grid gap-3 border-t-2 border-border pt-6">
        <h3 className="text-lg">Fabric and finish</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field path="garment_specs.fabric.primary" label="Main fabric" hint="e.g. linen, cotton-poly, khadi" error={errors["garment_specs.fabric.primary"]}>
            {(a) => (
              <Input {...a} name="fabric_primary" autoComplete="off" maxLength={60} value={draft.fabric.primary} onChange={(e) => setFabric("primary", e.target.value)} />
            )}
          </Field>
          <Field path="craft_origin" label="Craft or weave" hint="e.g. ikat, chanderi, block print" error={errors.craft_origin}>
            {(a) => (
              <>
                <Input
                  {...a}
                  name="craft_origin"
                  list="craft-origin-options"
                  autoComplete="off"
                  maxLength={60}
                  value={draft.craft_origin}
                  onChange={(e) => onChange({ ...draft, craft_origin: e.target.value })}
                />
                <datalist id="craft-origin-options">
                  {CRAFT_ORIGIN_SUGGESTIONS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <OptionSelect path="visual_weight" label="Pattern" value={draft.visual_weight} options={VISUAL_WEIGHTS} labels={VISUAL_WEIGHT_LABELS} onChange={(v) => onChange({ ...draft, visual_weight: v })} error={errors.visual_weight} />
          <OptionSelect path="garment_specs.fabric.weight_tier" label="Fabric weight" value={draft.fabric.weight_tier} options={WEIGHT_TIERS} labels={FABRIC_OPTION_LABELS.weight_tier} onChange={(v) => setFabric("weight_tier", v)} />
          <OptionSelect path="garment_specs.fabric.stretch" label="Stretch" value={draft.fabric.stretch} options={STRETCH_LEVELS} labels={FABRIC_OPTION_LABELS.stretch} onChange={(v) => setFabric("stretch", v)} />
          <OptionSelect path="garment_specs.fabric.drape" label="Drape" value={draft.fabric.drape} options={DRAPES} labels={FABRIC_OPTION_LABELS.drape} onChange={(v) => setFabric("drape", v)} />
          <OptionSelect path="garment_specs.fabric.shrinkage_risk" label="Shrinkage risk" value={draft.fabric.shrinkage_risk} options={SHRINKAGE_RISKS} labels={FABRIC_OPTION_LABELS.shrinkage_risk} onChange={(v) => setFabric("shrinkage_risk", v)} />
          <Field path="garment_specs.fabric.blend_notes" label="Blend notes" error={errors["garment_specs.fabric.blend_notes"]}>
            {(a) => (
              <Input {...a} name="blend_notes" autoComplete="off" maxLength={200} placeholder="Optional, e.g. 60% cotton, 40% linen…" value={draft.fabric.blend_notes} onChange={(e) => setFabric("blend_notes", e.target.value)} />
            )}
          </Field>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <Field path="tailoring_note" label="Tailoring note" hint="Anything waiting for the tailor. Items with a note appear in the tailoring queue." error={errors.tailoring_note} className="sm:col-span-2">
          {(a) => (
            <Textarea {...a} name="tailoring_note" rows={2} maxLength={1000} value={draft.tailoring_note} onChange={(e) => onChange({ ...draft, tailoring_note: e.target.value })} />
          )}
        </Field>
        <Field path="wear_test_status" label="Status" error={errors.wear_test_status}>
          {(a) => (
            <select {...a} name="wear_test_status" className={selectClass} value={draft.wear_test_status} onChange={(e) => onChange({ ...draft, wear_test_status: e.target.value })}>
              {WEAR_TEST_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {WEAR_TEST_LABELS[s]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </section>
    </div>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className={cn("rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive")}>
      {message}
    </p>
  );
}

/** Focus the first invalid control after errors render. */
/** Scroll to a field by its path and focus it (a group of buttons focuses its first button). */
export function focusField(container: HTMLElement | null, path: string) {
  const el = container?.querySelector<HTMLElement>(`#${fieldId(path)}`);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  const target = el.matches("input, select, textarea, button") ? el : el.querySelector<HTMLElement>("input, select, textarea, button");
  target?.focus({ preventScroll: true });
}

export function focusFirstError(container: HTMLElement | null) {
  requestAnimationFrame(() => {
    const el = container?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] button');
    el?.focus();
  });
}

export async function readErrors(res: Response): Promise<{ errors: Errors; duplicateOf?: string }> {
  try {
    const body = (await res.json()) as { errors?: Errors; error?: string; duplicateOf?: string };
    return { errors: body.errors ?? { _form: body.error ?? "Something went wrong." }, duplicateOf: body.duplicateOf };
  } catch {
    return { errors: { _form: "Couldn’t save. Check that the database is running (docker compose up -d)." } };
  }
}
