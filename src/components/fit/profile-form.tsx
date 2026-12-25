"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Field, selectClass } from "@/components/closet/field";
import { focusFirstError } from "@/components/closet/item-form";
import { useUnsavedChangesWarning } from "@/components/closet/use-unsaved-warning";
import { UnitToggle } from "@/components/closet/unit-toggle";
import { useUnit } from "@/components/closet/use-unit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BodyProfile } from "@/lib/db/schema";
import {
  BODY_FIELDS,
  CONTRAST_LABELS,
  CONTRAST_LEVELS,
  FACIAL_HAIR,
  FACIAL_HAIR_LABELS,
  FIT_PREFERENCE_LABELS,
  FIT_PREFERENCES,
  UNDERTONE_LABELS,
  UNDERTONES,
  type BodyField,
  type FitPreference,
  type Undertone,
} from "@/lib/profile/vocab";
import { cn } from "@/lib/utils";
import { parseLength, toDisplay, type LengthUnit } from "@/lib/wardrobe/units";
import { CitySearch, type HomeLocation } from "./city-search";

type Key = BodyField["key"];
const PROFILE_KEY: Record<Key, keyof BodyProfile> = {
  height_cm: "heightCm",
  chest_cm: "chestCm",
  waist_cm: "waistCm",
  hip_seat_cm: "hipSeatCm",
  shoulder_width_cm: "shoulderWidthCm",
  inseam_cm: "inseamCm",
  neck_cm: "neckCm",
  arm_length_cm: "armLengthCm",
};

const FIT_HINTS: Record<FitPreference, string> = {
  tailored: "Close to the body, clean lines",
  relaxed: "Comfortable room, still neat",
  boxy: "Square, roomy, dropped shoulders",
  editorial: "Deliberate volume or slimness",
};

const text = (cm: number | null, unit: LengthUnit) => (cm === null ? "" : String(toDisplay(cm, unit)));

export function ProfileForm({ profile }: { profile: BodyProfile | null }) {
  const router = useRouter();
  const [unit] = useUnit();
  const [, startTransition] = useTransition();
  const initialCm = Object.fromEntries(BODY_FIELDS.map((f) => [f.key, (profile?.[PROFILE_KEY[f.key]] as number | null) ?? null])) as Record<Key, number | null>;
  const [cm, setCm] = useState(initialCm);
  const [texts, setTexts] = useState<Record<Key, string>>(() => Object.fromEntries(BODY_FIELDS.map((f) => [f.key, text(initialCm[f.key], "cm")])) as Record<Key, string>);
  const shownUnit = useRef<LengthUnit>("cm");
  const [fit, setFit] = useState<FitPreference>(profile?.fitPreference ?? "relaxed");
  const [undertone, setUndertone] = useState<Undertone>(profile?.skinUndertone ?? "not_sure");
  const [contrast, setContrast] = useState(profile?.contrastLevel ?? "");
  const [facialHair, setFacialHair] = useState(profile?.facialHair ?? "");
  const [hairstyle, setHairstyle] = useState(profile?.hairstyle ?? "");
  const [home, setHome] = useState<HomeLocation>({ city: profile?.homeCity ?? null, lat: profile?.homeLat ?? null, lon: profile?.homeLon ?? null });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const snapshot = JSON.stringify({ texts, fit, undertone, contrast, facialHair, hairstyle, home });
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);
  useUnsavedChangesWarning(snapshot !== savedSnapshot);

  // Re-display lengths when the cm/in preference changes; stored values stay exact cm.
  useEffect(() => {
    if (shownUnit.current === unit) return;
    shownUnit.current = unit;
    setTexts(Object.fromEntries(BODY_FIELDS.map((f) => [f.key, text(cm[f.key], unit)])) as Record<Key, string>);
  }, [unit, cm]);

  const commit = (key: Key): number | null | "error" => {
    const raw = texts[key].trim();
    if (raw === text(cm[key], unit)) return cm[key]; // untouched: keep exact stored cm
    const parsed = parseLength(raw, unit);
    if ("error" in parsed) {
      setErrors((e) => ({ ...e, [key]: parsed.error }));
      return "error";
    }
    setErrors((e) => withoutKey(e, key));
    setCm((c) => ({ ...c, [key]: parsed.cm }));
    return parsed.cm;
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const values: Partial<Record<Key, number | null>> = {};
    let bad = false;
    for (const f of BODY_FIELDS) {
      const v = commit(f.key);
      if (v === "error") bad = true;
      else values[f.key] = v;
    }
    if (bad) {
      focusFirstError(formRef.current);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          hairstyle: hairstyle.trim() || null,
          facial_hair: facialHair || null,
          skin_undertone: undertone,
          contrast_level: contrast || null,
          fit_preference: fit,
          home_city: home.city,
          home_lat: home.lat,
          home_lon: home.lon,
        }),
      });
      if (res.status === 422) {
        const body = (await res.json()) as { errors: Record<string, string> };
        setErrors(body.errors);
        focusFirstError(formRef.current);
        toast.error("Some values look off. Check the highlighted fields.");
        return;
      }
      if (!res.ok) {
        toast.error("Couldn’t save. Try again.");
        return;
      }
      setErrors({});
      setSavedSnapshot(snapshot);
      toast.success("Profile saved");
      startTransition(() => router.refresh());
    } finally {
      setSaving(false);
    }
  }

  const unitLabel = unit === "in" ? "in" : "cm";

  return (
    <form ref={formRef} onSubmit={save} noValidate className="grid gap-8">
      <fieldset className="grid gap-4">
        <legend className="mb-2 font-heading text-2xl">Measurements</legend>
        <div className="-mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-sm text-muted-foreground">Measure over light clothing, tape snug but not tight.</p>
          {/* The app-wide cm/in preference: garment measurements in the closet follow it too. */}
          <UnitToggle />
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          {BODY_FIELDS.map((f) => (
            <Field key={f.key} path={f.key} label={`${f.label}${f.required ? "" : " (optional)"}`} hint={f.hint} error={errors[f.key]}>
              {(p) => (
                <div className="relative">
                  <Input
                    {...p}
                    name={f.key}
                    inputMode="decimal"
                    autoComplete="off"
                    className="pr-9 tabular-nums"
                    value={texts[f.key]}
                    onChange={(e) => setTexts((t) => ({ ...t, [f.key]: e.target.value }))}
                    onBlur={() => commit(f.key)}
                  />
                  <span aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">
                    {unitLabel}
                  </span>
                </div>
              )}
            </Field>
          ))}
        </div>
        {profile?.measuredAt && (
          <p className="text-xs text-muted-foreground">
            Last measured {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(profile.measuredAt)}
          </p>
        )}
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-2 font-heading text-2xl">How you like clothes to fit</legend>
        <div className="grid grid-cols-2 gap-2">
          {FIT_PREFERENCES.map((f) => (
            <label
              key={f}
              className={cn(
                "grid cursor-pointer gap-0.5 rounded-md border px-3 py-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                // Same selected state as the chips: ink fill.
                fit === f ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border hover:border-foreground/40",
              )}
            >
              <input type="radio" name="fit_preference" value={f} className="sr-only" checked={fit === f} onChange={() => setFit(f)} />
              <span className="text-sm font-medium">{FIT_PREFERENCE_LABELS[f]}</span>
              <span className={cn("text-xs", fit === f ? "text-primary-foreground/80" : "text-muted-foreground")}>{FIT_HINTS[f]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-2 font-heading text-2xl">Colouring &amp; grooming</legend>
        <p className="-mt-2 text-sm text-muted-foreground">
          Used only as a light colour nudge, never to hide outfits. “Not sure” is perfectly fine.
        </p>
        <div className="grid gap-1.5">
          <span id="undertone-label" className="text-sm font-medium">
            Skin undertone
          </span>
          <div role="radiogroup" aria-labelledby="undertone-label" className="flex flex-wrap gap-2">
            {UNDERTONES.map((u) => (
              <label
                key={u}
                className={cn(
                  "cursor-pointer rounded-none border-2 px-3 py-1 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  undertone === u ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border hover:border-foreground/40",
                )}
              >
                <input type="radio" name="skin_undertone" value={u} className="sr-only" checked={undertone === u} onChange={() => setUndertone(u)} />
                {UNDERTONE_LABELS[u]}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Tip: veins look greenish → warm; bluish → cool; both → neutral.</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field path="contrast_level" label="Contrast" error={errors.contrast_level}>
            {(p) => (
              <select {...p} name="contrast_level" className={selectClass} value={contrast} onChange={(e) => setContrast(e.target.value as typeof contrast)}>
                <option value="">Not set</option>
                {CONTRAST_LEVELS.map((c) => (
                  <option key={c} value={c}>
                    {CONTRAST_LABELS[c]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field path="facial_hair" label="Facial hair" error={errors.facial_hair}>
            {(p) => (
              <select {...p} name="facial_hair" className={selectClass} value={facialHair} onChange={(e) => setFacialHair(e.target.value as typeof facialHair)}>
                <option value="">Not set</option>
                {FACIAL_HAIR.map((f) => (
                  <option key={f} value={f}>
                    {FACIAL_HAIR_LABELS[f]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field path="hairstyle" label="Hairstyle (optional)" error={errors.hairstyle} className="col-span-2">
            {(p) => <Input {...p} name="hairstyle" autoComplete="off" placeholder="e.g. short crop, curly, long…" value={hairstyle} onChange={(e) => setHairstyle(e.target.value)} />}
          </Field>
        </div>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-heading text-2xl">Home, for the weather</legend>
        <CitySearch value={home} onChange={setHome} />
        {errors.home_lat && <p className="text-xs text-destructive">{errors.home_lat}</p>}
      </fieldset>

      <div>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </form>
  );
}

function withoutKey<T extends object>(obj: T, key: PropertyKey): T {
  const copy = { ...obj };
  delete copy[key as keyof T];
  return copy;
}
