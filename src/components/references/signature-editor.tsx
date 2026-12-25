"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { selectClass } from "@/components/closet/field";
import { Button } from "@/components/ui/button";
import type { SignaturePiece } from "@/lib/engine/signature";
import { slotFor } from "@/lib/engine/slots";
import { REFERENCE_CATEGORIES } from "@/lib/references/tag-schema";
import { COLOR_NAME_LIST, COLOR_NAMES, colorLabel, VIBE_LABELS, VIBES, type ColorName, type Vibe } from "@/lib/references/vocab";
import { cn } from "@/lib/utils";
import { CATEGORY_LABELS, SUB_CATEGORIES, subCategoryLabel, VISUAL_WEIGHT_LABELS, VISUAL_WEIGHTS, type Category, type VisualWeight } from "@/lib/wardrobe/taxonomy";
import { useUnsavedChangesWarning } from "@/components/closet/use-unsaved-warning";
import { usePatchReference } from "./use-patch";

interface Row {
  key: number;
  category: Category;
  sub_category: string | null;
  color: ColorName;
  visual_weight: VisualWeight;
}

const garment = (r: Row) => ({ category: r.category, sub_category: r.sub_category, color: r.color, visual_weight: r.visual_weight });

const toRows = (pieces: SignaturePiece[]): Row[] =>
  pieces.map((p, i) => ({ key: i, category: p.category, sub_category: p.subCategory, color: p.colorName, visual_weight: p.visualWeight }));

/** Read-only list, switching to an editor; saving marks the signature as yours (never overwritten by AI). */
export function SignatureEditor({ id, pieces, vibes, confirmed }: { id: string; pieces: SignaturePiece[]; vibes: Vibe[]; confirmed: boolean }) {
  const { patch, saving } = usePatchReference(id);
  const [editing, setEditing] = useState(pieces.length === 0);
  const [rows, setRows] = useState<Row[]>(() => toRows(pieces));
  const [chosen, setChosen] = useState<Vibe[]>(vibes);
  const [error, setError] = useState<string | null>(null);
  const [nextKey, setNextKey] = useState(pieces.length);

  const dirty =
    editing &&
    (JSON.stringify(rows.map(garment)) !== JSON.stringify(toRows(pieces).map(garment)) ||
      chosen.join() !== vibes.join());
  useUnsavedChangesWarning(dirty);

  const update = (key: number, change: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const usedSlots = new Set(rows.map((r) => slotFor(r.category)));

  async function save() {
    const slots = rows.map((r) => slotFor(r.category));
    if (!rows.length) return setError("Add at least one garment.");
    if (new Set(slots).size !== slots.length) return setError("One garment per slot: a single top, a single bottom, and so on.");
    const errs = await patch(
      { signature: { garments: rows.map(garment), vibes: chosen } },
      "Saved. The AI won’t change this outfit description again.",
    );
    if (errs) return setError(Object.values(errs)[0] ?? "Couldn’t save.");
    setError(null);
    setEditing(false);
  }

  if (!editing) {
    return (
      <div className="grid gap-4">
        <ul className="grid gap-2">
          {pieces.map((p) => (
            <li key={p.slot} className="flex items-center gap-3 text-sm">
              <span aria-hidden className="size-5 shrink-0 rounded-none border-2 border-border" style={{ backgroundColor: p.hex }} />
              <span>
                <span className="capitalize">{colorLabel(p.colorName)}</span>{" "}
                {(p.subCategory ? subCategoryLabel(p.subCategory) : CATEGORY_LABELS[p.category]).toLowerCase()}
                {p.visualWeight !== "plain" && <span className="text-muted-foreground">, {VISUAL_WEIGHT_LABELS[p.visualWeight].toLowerCase()}</span>}
              </span>
            </li>
          ))}
        </ul>
        {vibes.length > 0 && <p className="text-sm text-muted-foreground">{vibes.map((v) => VIBE_LABELS[v]).join(", ")}</p>}
        <p className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {confirmed ? "Edited by you" : "Read by the AI: check it’s right."}
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
            {confirmed ? "Edit" : "Correct it"}
          </Button>
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <ul className="grid gap-3">
        {rows.map((r, i) => {
          const subs = SUB_CATEGORIES[r.category];
          return (
            <li key={r.key} className="grid grid-cols-[1.25rem_repeat(2,minmax(0,1fr))_auto] items-center gap-2 sm:grid-cols-[1.25rem_repeat(4,minmax(0,1fr))_auto]">
              <span aria-hidden className="size-5 rounded-none border-2 border-border" style={{ backgroundColor: COLOR_NAMES[r.color] }} />
              <select
                aria-label={`Garment ${i + 1} type`}
                className={selectClass}
                value={r.category}
                onChange={(e) => update(r.key, { category: e.target.value as Category, sub_category: null })}
              >
                {REFERENCE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
              <select aria-label={`Garment ${i + 1} colour`} className={selectClass} value={r.color} onChange={(e) => update(r.key, { color: e.target.value as ColorName })}>
                {COLOR_NAME_LIST.map((c) => (
                  <option key={c} value={c}>
                    {colorLabel(c)}
                  </option>
                ))}
              </select>
              <select
                aria-label={`Garment ${i + 1} style`}
                className={cn(selectClass, "hidden sm:block", !subs && "invisible")}
                value={r.sub_category ?? ""}
                disabled={!subs}
                onChange={(e) => update(r.key, { sub_category: e.target.value || null })}
              >
                <option value="">Any style</option>
                {subs?.map((s) => (
                  <option key={s} value={s}>
                    {subCategoryLabel(s)}
                  </option>
                ))}
              </select>
              <select
                aria-label={`Garment ${i + 1} pattern`}
                className={cn(selectClass, "hidden sm:block")}
                value={r.visual_weight}
                onChange={(e) => update(r.key, { visual_weight: e.target.value as VisualWeight })}
              >
                {VISUAL_WEIGHTS.map((w) => (
                  <option key={w} value={w}>
                    {VISUAL_WEIGHT_LABELS[w]}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove garment ${i + 1}`}
                onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
              >
                <X aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= 7}
          onClick={() => {
            const free = REFERENCE_CATEGORIES.find((c) => !usedSlots.has(slotFor(c))) ?? "shirt";
            setRows((rs) => [...rs, { key: nextKey, category: free, sub_category: null, color: "white", visual_weight: "plain" }]);
            setNextKey((k) => k + 1);
          }}
        >
          <Plus aria-hidden />
          Add garment
        </Button>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Vibe (up to 4)</legend>
        <div className="flex flex-wrap gap-1.5">
          {VIBES.map((v) => {
            const on = chosen.includes(v);
            return (
              <label
                key={v}
                className={cn(
                  "cursor-pointer rounded-none border-2 px-2.5 py-1 text-xs transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                  on ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border hover:border-foreground/40",
                  !on && chosen.length >= 4 && "cursor-not-allowed opacity-40",
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={on}
                  disabled={!on && chosen.length >= 4}
                  onChange={() => setChosen((c) => (on ? c.filter((x) => x !== v) : [...c, v]))}
                />
                {VIBE_LABELS[v]}
              </label>
            );
          })}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save outfit description"}
        </Button>
        {pieces.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setRows(toRows(pieces));
              setChosen(vibes);
              setError(null);
              setEditing(false);
            }}
          >
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
