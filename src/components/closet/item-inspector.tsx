"use client";

import { ArrowLeft, X } from "lucide-react";
import * as motion from "motion/react-client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { WardrobeItem } from "@/lib/db/schema";
import { garmentUrl, mediaUrl } from "@/lib/media/url";
import { draftFromItem, draftToPayload, type ItemDraft } from "@/lib/wardrobe/draft";
import { filtersToSearch, type ClosetFilters } from "@/lib/wardrobe/filters";
import { FABRIC_FIT_CATEGORIES, MEASUREMENT_FIELDS } from "@/lib/wardrobe/measurements";
import {
  CATEGORY_LABELS,
  FABRIC_OPTION_LABELS,
  OCCASION_LABELS,
  subCategoryLabel,
  VISUAL_WEIGHT_LABELS,
  WEAR_TEST_LABELS,
} from "@/lib/wardrobe/taxonomy";
import { formatLength } from "@/lib/wardrobe/units";
import { FormError, ItemCoreFields, ItemDetailFields, focusField, focusFirstError, readErrors, useDraftInUnit } from "./item-form";
import type { ItemAiStatus } from "@/lib/ai/jobs";
import { AiPanel } from "./ai-panel";
import { PhotoModeChoice } from "./photo-mode-choice";
import type { PhotoMode } from "@/lib/wardrobe/taxonomy";
import { SwatchStrip } from "./swatch-strip";
import { useUnit } from "./use-unit";
import { useUnsavedChangesWarning } from "./use-unsaved-warning";

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

function fitSummary(item: WardrobeItem): string | null {
  const conf = item.garmentSpecs.fit_confidence;
  if (!conf) return null;
  const core = MEASUREMENT_FIELDS[item.category].filter((m) => m.core);
  const have = core.filter((m) => typeof item.garmentSpecs.measurements_cm[m.key] === "number").length;
  const parts: string[] = [];
  if (item.category === "shoes") parts.push(item.garmentSpecs.size ? "size recorded" : "no size yet");
  else parts.push(`${have} of ${core.length} key measurements`);
  if (FABRIC_FIT_CATEGORIES.has(item.category)) {
    const f = item.garmentSpecs.fabric;
    parts.push(f.stretch && f.drape ? "stretch and drape known" : "stretch or drape missing");
  }
  const label = { low: "Low", medium: "Medium", high: "High" }[conf];
  return `${label} — ${parts.join(", ")}`;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export function ItemInspector({
  item,
  filters,
  nextId,
  ai,
}: {
  ai?: ItemAiStatus;
  item: WardrobeItem;
  filters: ClosetFilters;
  /** Item to select after a delete. */
  nextId: string | null;
}) {
  const router = useRouter();
  const [unit] = useUnit();
  const [editing, setEditing] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [switchingPhoto, setSwitchingPhoto] = useState(false);

  async function changePhotoMode(mode: PhotoMode) {
    if (mode === item.photoMode || switchingPhoto) return;
    setSwitchingPhoto(true);
    try {
      const res = await fetch(`/api/items/${item.id}/photo-mode`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (!res.ok) {
        toast.error("Couldn’t change the photo.");
        return;
      }
      setShowOriginal(false);
      toast(mode === "original" ? "Using your photo as is. Colours re-read from it." : "Cutting out the background…");
      startTransition(() => router.refresh());
    } catch {
      toast.error("Couldn’t reach the app server.");
    } finally {
      setSwitchingPhoto(false);
    }
  }
  const photo = showOriginal || !item.cutoutImagePath ? item.originalImagePath : item.cutoutImagePath;
  const [stored, setStored] = useState<ItemDraft>(() => draftFromItem(item, "cm"));
  const draft = useDraftInUnit(stored);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useUnsavedChangesWarning(editing);

  const closeHref = `/closet${filtersToSearch(filters)}`;
  const go = (id: string | null) =>
    startTransition(() => {
      router.replace(`/closet${filtersToSearch(filters, id)}`, { scroll: false });
      router.refresh();
    });

  function startEdit(focusPath?: string) {
    setStored(draftFromItem(item, unit));
    setErrors({});
    setEditing(true);
    // From an AI suggestion's "Edit": jump to that field once the form is on screen.
    if (focusPath)
      requestAnimationFrame(() => requestAnimationFrame(() => focusField(formRef.current, focusPath)));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const { payload, errors: local } = draftToPayload(draft);
    if (!draft.name.trim()) local.name = "Give it a name";
    if (Object.keys(local).length) {
      setErrors(local);
      focusFirstError(formRef.current);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        toast.success("Saved");
        setEditing(false);
        startTransition(() => router.refresh());
        requestAnimationFrame(() => titleRef.current?.focus());
        return;
      }
      const { errors: server } = await readErrors(res);
      setErrors(server);
      focusFirstError(formRef.current);
    } catch {
      setErrors({ _form: "Couldn’t reach the app server. Your changes are still here; try again." });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Couldn’t delete. Try again.");
        return;
      }
      const name = item.name;
      const id = item.id;
      go(nextId);
      toast(`Deleted “${name}”`, {
        duration: 8000,
        action: {
          label: "Undo",
          onClick: async () => {
            const r = await fetch(`/api/items/${id}/restore`, { method: "POST" });
            if (r.ok) go(id);
            else toast.error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn’t restore.");
          },
        },
      });
    } finally {
      setBusy(false);
    }
  }

  const specs = item.garmentSpecs;
  const measured = MEASUREMENT_FIELDS[item.category].filter((m) => typeof specs.measurements_cm[m.key] === "number");
  const fabricBits = [
    specs.fabric.primary,
    specs.fabric.weight_tier && FABRIC_OPTION_LABELS.weight_tier[specs.fabric.weight_tier],
    specs.fabric.stretch && `stretch: ${FABRIC_OPTION_LABELS.stretch[specs.fabric.stretch].toLowerCase()}`,
    specs.fabric.drape && `drape: ${FABRIC_OPTION_LABELS.drape[specs.fabric.drape].toLowerCase()}`,
    specs.fabric.shrinkage_risk && `shrinkage: ${FABRIC_OPTION_LABELS.shrinkage_risk[specs.fabric.shrinkage_risk].toLowerCase()}`,
  ].filter(Boolean);
  const fit = fitSummary(item);

  return (
    <motion.article
      key={item.id}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      aria-labelledby="inspector-title"
      className="grid gap-6"
    >
      <div className="flex items-center justify-between">
        <Button asChild variant="ghost" size="sm" className="-ml-3 lg:hidden">
          <Link href={closeHref} scroll={false} replace>
            <ArrowLeft aria-hidden /> All garments
          </Link>
        </Button>
        <Button asChild variant="ghost" size="icon-sm" className="ml-auto max-lg:hidden">
          <Link href={closeHref} scroll={false} replace aria-label="Close details">
            <X aria-hidden />
          </Link>
        </Button>
      </div>

      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-md bg-muted ring-1 ring-border">
        <Image src={photo === item.originalImagePath ? mediaUrl(photo) : garmentUrl(photo)} alt={item.name} fill sizes="(min-width: 1024px) 420px, 100vw" loading="eager" className="object-contain p-3 cutout-shadow" />
      </div>
      {item.cutoutImagePath && (
        <button
          type="button"
          className="-mt-4 justify-self-start text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
          onClick={() => setShowOriginal((v) => !v)}
          aria-pressed={showOriginal}
        >
          {showOriginal ? "Show cut-out" : "Show original photo"}
        </button>
      )}
      <PhotoModeChoice value={item.photoMode} onChange={changePhotoMode} disabled={switchingPhoto} />
      <SwatchStrip colors={item.colorsLab} />

      <h2 id="inspector-title" ref={titleRef} tabIndex={-1} className="text-3xl leading-tight font-normal text-balance break-words rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {item.name}
      </h2>

      {editing ? (
        <form ref={formRef} onSubmit={save} noValidate className="grid gap-8">
          <ItemCoreFields draft={draft} onChange={setStored} errors={errors} />
          <ItemDetailFields draft={draft} onChange={setStored} errors={errors} />
          <FormError message={errors._form} />
          <div className="sticky bottom-0 -mx-1 flex gap-2 border-t border-border bg-background px-1 py-3">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save changes"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                requestAnimationFrame(() => titleRef.current?.focus());
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <dl className="divide-y divide-border border-y border-border">
            <Fact label="Category">
              {CATEGORY_LABELS[item.category]}
              {item.subCategory ? `, ${subCategoryLabel(item.subCategory)}` : ""}
            </Fact>
            {item.occasionBands.length > 0 && (
              <Fact label="Occasions">{item.occasionBands.map((o) => OCCASION_LABELS[o]).join(", ")}</Fact>
            )}
            {item.visualWeight && <Fact label="Pattern">{VISUAL_WEIGHT_LABELS[item.visualWeight]}</Fact>}
            {item.craftOrigin && <Fact label="Craft or weave">{item.craftOrigin}</Fact>}
            {fabricBits.length > 0 && <Fact label="Fabric">{fabricBits.join(", ")}</Fact>}
            {specs.size && (
              <Fact label="Size">
                <span className="tabular-nums">
                  {specs.size.system} {specs.size.value}
                </span>
              </Fact>
            )}
            {measured.length > 0 && (
              <Fact label="Measurements">
                <ul className="grid gap-1">
                  {measured.map((m) => (
                    <li key={m.key} className="flex justify-between gap-4">
                      <span>{m.label}</span>
                      <span className="tabular-nums">{formatLength(specs.measurements_cm[m.key]!, unit)}</span>
                    </li>
                  ))}
                </ul>
              </Fact>
            )}
            {fit && <Fact label="Fit confidence">{fit}</Fact>}
            {item.tailoringNote && <Fact label="Tailoring">{item.tailoringNote}</Fact>}
            <Fact label="Status">{WEAR_TEST_LABELS[item.wearTestStatus]}</Fact>
            <Fact label="Worn">
              <span className="tabular-nums">
                {item.wearCount === 0 ? "Not logged yet" : `${item.wearCount} ${item.wearCount === 1 ? "time" : "times"}`}
              </span>
              {item.lastWornAt ? `, last on ${dateFmt.format(item.lastWornAt)}` : ""}
            </Fact>
            <Fact label="Added">{dateFmt.format(item.createdAt)}</Fact>
          </dl>

          {measured.length === 0 && MEASUREMENT_FIELDS[item.category].length > 0 && (
            <p className="text-sm text-muted-foreground">
              No measurements yet. Adding chest, length and the other key measurements lets fit suggestions work for this piece.
            </p>
          )}

          <AiPanel item={item} status={ai} onEdit={startEdit} />

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => startEdit()}>Edit details</Button>
            <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={remove} disabled={busy}>
              Delete
            </Button>
          </div>
        </>
      )}
    </motion.article>
  );
}
