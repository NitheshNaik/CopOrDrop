"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { motion, type Variants } from "motion/react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { WardrobeItem } from "@/lib/db/schema";
import { garmentUrl, mediaUrl } from "@/lib/media/url";
import { draftFromItem, draftToPayload, type ItemDraft } from "@/lib/wardrobe/draft";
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
import { cn } from "@/lib/utils";
import { FormError, ItemCoreFields, ItemDetailFields, focusField, focusFirstError, readErrors, useDraftInUnit } from "./item-form";
import type { ItemAiStatus } from "@/lib/ai/jobs";
import { AiPanel } from "./ai-panel";
import { PhotoModeChoice } from "./photo-mode-choice";
import type { PhotoMode } from "@/lib/wardrobe/taxonomy";
import { SwatchStrip } from "./swatch-strip";
import { useUnit } from "./use-unit";
import { useUnsavedChangesWarning } from "./use-unsaved-warning";

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

const FIT_LEVELS = ["low", "medium", "high"] as const;

function fitSummary(item: WardrobeItem) {
  const level = item.garmentSpecs.fit_confidence;
  if (!level) return null;
  const core = MEASUREMENT_FIELDS[item.category].filter((m) => m.core);
  const have = core.filter((m) => typeof item.garmentSpecs.measurements_cm[m.key] === "number").length;
  const parts: string[] = [];
  if (item.category === "shoes") parts.push(item.garmentSpecs.size ? "size recorded" : "no size yet");
  else parts.push(`${have} of ${core.length} key measurements`);
  if (FABRIC_FIT_CATEGORIES.has(item.category)) {
    const f = item.garmentSpecs.fabric;
    parts.push(f.stretch && f.drape ? "stretch and drape known" : "stretch or drape missing");
  }
  const note = parts.join(", ");
  return { level, label: { low: "Low", medium: "Medium", high: "High" }[level], note: note.charAt(0).toUpperCase() + note.slice(1) };
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-0.5 text-sm">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-medium break-words">{children}</dd>
    </div>
  );
}

// The panel's sections arrive just behind each other, from the side you're moving towards.
const EASE = [0.16, 1, 0.3, 1] as const;
const stack: Variants = { hidden: {}, shown: { transition: { staggerChildren: 0.045 } } };
const rise: Variants = {
  hidden: (direction: number) => ({ opacity: 0, x: direction * 36, y: direction ? 0 : 14 }),
  shown: { opacity: 1, x: 0, y: 0, transition: { duration: 0.38, ease: EASE } },
};

export function ItemInspector({
  item,
  ai,
  direction,
  editing,
  onEditingChange,
  onDraftChange,
  onDeleted,
  onRestored,
}: {
  item: WardrobeItem;
  ai?: ItemAiStatus;
  /** 1 came from the previous garment, -1 from the next one, 0 just opened. */
  direction: number;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  /** The edit form has changes that aren't saved. */
  onDraftChange: () => void;
  onDeleted: () => void;
  onRestored: (id: string) => void;
}) {
  const router = useRouter();
  const [unit] = useUnit();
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useUnsavedChangesWarning(editing);

  function changeDraft(next: ItemDraft) {
    onDraftChange();
    setStored(next);
  }

  /** Back to the details, at the top, with the title focused. */
  function finishEdit() {
    onEditingChange(false);
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: 0 });
      titleRef.current?.focus({ preventScroll: true });
    });
  }

  function startEdit(focusPath?: string) {
    setStored(draftFromItem(item, unit));
    setErrors({});
    onEditingChange(true);
    // From an AI suggestion's "Edit": jump to that field once the form is on screen.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (focusPath) focusField(formRef.current, focusPath);
        else {
          scrollRef.current?.scrollTo({ top: 0 });
          titleRef.current?.focus({ preventScroll: true });
        }
      }),
    );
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
        finishEdit();
        startTransition(() => router.refresh());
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
      onDeleted();
      toast(`Deleted “${name}”`, {
        duration: 8000,
        action: {
          label: "Undo",
          onClick: async () => {
            const r = await fetch(`/api/items/${id}/restore`, { method: "POST" });
            if (r.ok) onRestored(id);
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
  const { weight_tier, stretch, drape, shrinkage_risk } = specs.fabric;
  const fabric = [
    { label: "Fabric", value: specs.fabric.primary && specs.fabric.primary.charAt(0).toUpperCase() + specs.fabric.primary.slice(1) },
    { label: "Fabric weight", value: weight_tier && FABRIC_OPTION_LABELS.weight_tier[weight_tier] },
    { label: "Stretch", value: stretch && FABRIC_OPTION_LABELS.stretch[stretch] },
    { label: "Drape", value: drape && FABRIC_OPTION_LABELS.drape[drape] },
    { label: "Shrinkage risk", value: shrinkage_risk && FABRIC_OPTION_LABELS.shrinkage_risk[shrinkage_risk] },
  ].filter((f) => f.value);
  const fit = fitSummary(item);
  const firstMeasurement = MEASUREMENT_FIELDS[item.category][0];
  const kind = `${CATEGORY_LABELS[item.category]}${item.subCategory ? `, ${subCategoryLabel(item.subCategory)}` : ""}`;
  const image = photo === item.originalImagePath ? mediaUrl(photo) : garmentUrl(photo);
  const titleClass = "rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

  if (editing)
    return (
      <motion.form
        key="edit"
        ref={formRef}
        onSubmit={save}
        noValidate
        aria-labelledby="inspector-title"
        initial={{ opacity: 0, x: 36 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.34, ease: EASE }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex shrink-0 items-center gap-4 border-b-2 border-border px-5 py-3 sm:px-6">
          <div className="crt size-16 shrink-0 overflow-hidden rounded-md border-2 border-border bg-well">
            <Image src={image} alt="" fill sizes="64px" className="cutout-shadow object-contain p-1" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Editing</p>
            <h2 id="inspector-title" ref={titleRef} tabIndex={-1} className={cn("truncate text-xl", titleClass)}>
              {item.name}
            </h2>
          </div>
        </div>
        <div ref={scrollRef} className="grid min-h-0 flex-1 content-start gap-8 overflow-y-auto overscroll-contain px-5 py-6 sm:px-6">
          <ItemCoreFields draft={draft} onChange={changeDraft} errors={errors} />
          <ItemDetailFields draft={draft} onChange={changeDraft} errors={errors} />
        </div>
        <div className="grid shrink-0 gap-3 border-t-2 border-border bg-paper-2 px-5 pt-3 pb-4 sm:px-6">
          <FormError message={errors._form} />
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={busy} className="flex-1">
              {busy ? "Saving…" : "Save changes"}
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={finishEdit}>
              Cancel
            </Button>
          </div>
        </div>
      </motion.form>
    );

  return (
    <article aria-labelledby="inspector-title" className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
        <motion.div variants={stack} custom={direction} initial="hidden" animate="shown" className="grid gap-7 pb-8">
          <div className="crt aspect-[6/5] w-full overflow-hidden border-b-2 border-border bg-well">
            <motion.div variants={rise} custom={direction} className="absolute inset-0">
              <Image src={image} alt={item.name} fill sizes="(min-width: 1024px) 480px, 100vw" loading="eager" className="cutout-shadow object-contain p-6" />
            </motion.div>
            {item.cutoutImagePath && (
              <Button
                variant="secondary"
                size="sm"
                className="absolute right-3 bottom-3 z-10 bg-background"
                onClick={() => setShowOriginal((v) => !v)}
                aria-pressed={showOriginal}
              >
                Original photo
              </Button>
            )}
          </div>

          <motion.header variants={rise} custom={direction} className="grid gap-2 px-5 sm:px-6">
            <h2 id="inspector-title" ref={titleRef} tabIndex={-1} className={cn("display text-3xl text-balance", titleClass)}>
              {item.name}
            </h2>
            <p className="text-sm text-muted-foreground">{kind}</p>
            {item.occasionBands.length > 0 && (
              <ul aria-label="Occasions" className="mt-1 flex flex-wrap gap-1.5">
                {item.occasionBands.map((o) => (
                  <li key={o} className="rounded-sm bg-paper-3 px-2 py-1 text-xs font-medium">
                    {OCCASION_LABELS[o]}
                  </li>
                ))}
              </ul>
            )}
          </motion.header>

          {item.colorsLab.length > 0 && (
            <motion.div variants={rise} custom={direction} className="px-5 sm:px-6">
              <SwatchStrip colors={item.colorsLab} />
            </motion.div>
          )}

          <motion.div variants={rise} custom={direction} className="mx-5 grid grid-cols-2 rounded-md border-2 border-border bg-paper-2 sm:mx-6">
            <div className="grid content-start gap-2 border-r-2 border-border p-4">
              <p className="text-sm font-bold">{item.wearCount === 1 ? "Time worn" : "Times worn"}</p>
              <p className="figure text-[40px] text-primary">{item.wearCount}</p>
              <p className="text-xs text-muted-foreground">
                {item.lastWornAt ? `Last on ${dateFmt.format(item.lastWornAt)}` : "Not logged yet"}
              </p>
            </div>
            <div className="grid content-start gap-2 p-4">
              <p className="text-sm font-bold">Fit confidence</p>
              {fit ? (
                <>
                  <div className="flex h-10 items-center gap-3">
                    <span aria-hidden className="flex gap-1">
                      {FIT_LEVELS.map((l, i) => (
                        <span key={l} className={cn("h-6 w-4 rounded-sm", i <= FIT_LEVELS.indexOf(fit.level) ? "bg-answer" : "bg-paper-3")} />
                      ))}
                    </span>
                    <span className="font-bold">{fit.label}</span>
                  </div>
                  <p className="text-xs text-pretty text-muted-foreground">{fit.note}</p>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">Not used for this kind of piece.</p>
              )}
            </div>
          </motion.div>

          {item.tailoringNote && (
            <motion.div variants={rise} custom={direction} className="mx-5 grid gap-1 rounded-md border-2 border-primary p-4 text-sm sm:mx-6">
              <h3 className="text-base text-primary">For the tailor</h3>
              <p className="break-words whitespace-pre-line">{item.tailoringNote}</p>
            </motion.div>
          )}

          <motion.section variants={rise} custom={direction} aria-labelledby="details-heading" className="grid gap-4 px-5 sm:px-6">
            <h3 id="details-heading" className="border-t-2 border-border pt-6 text-lg">
              Details
            </h3>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
              {item.visualWeight && <Fact label="Pattern">{VISUAL_WEIGHT_LABELS[item.visualWeight]}</Fact>}
              {item.craftOrigin && <Fact label="Craft or weave">{item.craftOrigin}</Fact>}
              {fabric.map((f) => (
                <Fact key={f.label} label={f.label}>
                  {f.value}
                </Fact>
              ))}
              {specs.size && (
                <Fact label="Size">
                  <span className="tabular-nums">
                    {specs.size.system} {specs.size.value}
                  </span>
                </Fact>
              )}
              <Fact label="Status">{WEAR_TEST_LABELS[item.wearTestStatus]}</Fact>
              <Fact label="Added">{dateFmt.format(item.createdAt)}</Fact>
            </dl>
          </motion.section>

          {firstMeasurement && (
            <motion.section variants={rise} custom={direction} aria-labelledby="measurements-heading" className="grid gap-3 px-5 sm:px-6">
              <h3 id="measurements-heading" className="border-t-2 border-border pt-6 text-lg">
                Measurements
              </h3>
              {measured.length > 0 ? (
                <ul className="divide-y divide-border text-sm">
                  {measured.map((m) => (
                    <li key={m.key} className="flex justify-between gap-4 py-2">
                      <span className="text-muted-foreground">{m.label}</span>
                      <span className="font-bold tabular-nums">{formatLength(specs.measurements_cm[m.key]!, unit)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  <p className="text-sm text-pretty text-muted-foreground">Add the key measurements and fit suggestions will work for this piece.</p>
                  <Button
                    variant="secondary"
                    className="justify-self-start"
                    onClick={() => startEdit(`garment_specs.measurements_cm.${firstMeasurement.key}`)}
                  >
                    <Plus aria-hidden /> Add measurements
                  </Button>
                </>
              )}
            </motion.section>
          )}

          <motion.div variants={rise} custom={direction} className="px-5 sm:px-6">
            <AiPanel item={item} status={ai} onEdit={startEdit} />
          </motion.div>

          <motion.div variants={rise} custom={direction} className="px-5 sm:px-6">
            <div className="border-t-2 border-border pt-6">
              <PhotoModeChoice value={item.photoMode} onChange={changePhotoMode} disabled={switchingPhoto} />
            </div>
          </motion.div>
        </motion.div>
      </div>

      <div className="flex shrink-0 items-center gap-3 border-t-2 border-border bg-paper-2 px-5 pt-3 pb-4 sm:px-6">
        <Button className="flex-1" onClick={() => startEdit()}>
          <Pencil aria-hidden /> Edit details
        </Button>
        <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={remove} disabled={busy}>
          <Trash2 aria-hidden /> Delete
        </Button>
      </div>
    </article>
  );
}
