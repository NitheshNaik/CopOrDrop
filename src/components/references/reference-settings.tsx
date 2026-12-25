"use client";

import { RotateCw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Field, selectClass } from "@/components/closet/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { REFERENCE_WEIGHTS, REFERENCE_WEIGHT_LABELS } from "@/lib/references/vocab";
import { OCCASION_BANDS, OCCASION_LABELS, type OccasionBand } from "@/lib/wardrobe/taxonomy";
import { useUnsavedChangesWarning } from "@/components/closet/use-unsaved-warning";
import { usePatchReference } from "./use-patch";

const WEIGHT_HINT: Record<string, string> = {
  "0": "Kept on the board, ignored by suggestions",
  "1": "A normal nudge",
  "1.5": "The strongest nudge, still below weather and fit",
};

export function ReferenceSettings({
  id,
  label,
  occasion,
  weight,
}: {
  id: string;
  label: string;
  occasion: OccasionBand | null;
  weight: number;
}) {
  const router = useRouter();
  const { patch, saving } = usePatchReference(id);
  const [name, setName] = useState(label);
  const [occ, setOcc] = useState<string>(occasion ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = name.trim() !== label || (occ || null) !== occasion;
  useUnsavedChangesWarning(dirty);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErrors({ label: "Give it a short name" });
    const errs = await patch({ label: name.trim(), occasion_tag: occ || null }, "Saved");
    setErrors(errs ?? {});
  }

  async function remove() {
    if (!window.confirm(`Remove “${label}” from your board? The photo is deleted from this computer.`)) return;
    const res = await fetch(`/api/references/${id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return void toast.error("Couldn’t remove it. Try again.");
    toast.success("Removed from the board");
    router.push("/references");
    router.refresh();
  }

  async function reread() {
    const res = await fetch(`/api/references/${id}`, { method: "POST" }).catch(() => null);
    if (!res?.ok) return void toast.error("Couldn’t queue it. Is the worker running?");
    toast.success("Reading the photo again…");
    router.refresh();
  }

  return (
    <div className="grid gap-6">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">How much should it steer suggestions?</legend>
        <div className="flex flex-wrap gap-2">
          {REFERENCE_WEIGHTS.map((w) => (
            <label
              key={w}
              className={cn(
                "cursor-pointer rounded-none border-2 px-3 py-1.5 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                weight === w ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border hover:border-foreground/40",
              )}
            >
              <input
                type="radio"
                name="weight"
                className="sr-only"
                checked={weight === w}
                disabled={saving}
                onChange={() => void patch({ weight: w }, `Set to ${REFERENCE_WEIGHT_LABELS[String(w)]!.toLowerCase()}`)}
              />
              {REFERENCE_WEIGHT_LABELS[String(w)]}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{WEIGHT_HINT[String(weight)]}</p>
      </fieldset>

      <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field path="label" label="Name" error={errors.label}>
          {(p) => <Input {...p} name="label" value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field path="occasion_tag" label="Occasion" error={errors.occasion_tag}>
          {(p) => (
            <select {...p} name="occasion_tag" className={selectClass} value={occ} onChange={(e) => setOcc(e.target.value)}>
              <option value="">Any occasion</option>
              {OCCASION_BANDS.map((o) => (
                <option key={o} value={o}>
                  {OCCASION_LABELS[o]}
                </option>
              ))}
            </select>
          )}
        </Field>
        {dirty && (
          <div className="sm:col-span-2">
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Saving…" : "Save name and occasion"}
            </Button>
          </div>
        )}
      </form>

      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" size="sm" onClick={reread}>
          <RotateCw aria-hidden />
          Read photo again
        </Button>
        <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={remove}>
          <Trash2 aria-hidden />
          Remove
        </Button>
      </div>
    </div>
  );
}
