"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { useUnsavedChangesWarning } from "./use-unsaved-warning";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { emptyDraft, draftToPayload, type ItemDraft } from "@/lib/wardrobe/draft";
import { filtersToSearch, type ClosetFilters } from "@/lib/wardrobe/filters";
import { FormError, ItemCoreFields, ItemDetailFields, focusFirstError, readErrors, useDraftInUnit } from "./item-form";
import type { PhotoMode } from "@/lib/wardrobe/taxonomy";
import { PhotoModeChoice } from "./photo-mode-choice";
import { PhotoPicker } from "./photo-picker";

export function AddItemDialog({ filters, triggerLabel = "Add garment" }: { filters: ClosetFilters; triggerLabel?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [photoMode, setPhotoMode] = useState<PhotoMode>("cutout");
  const [stored, setStored] = useState<ItemDraft>(() => emptyDraft("cm"));
  const draft = useDraftInUnit(stored);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [duplicateOf, setDuplicateOf] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  useUnsavedChangesWarning(open && (Boolean(file) || Boolean(stored.name.trim())));

  const reset = () => {
    setFile(null);
    setPhotoMode("cutout");
    setStored(emptyDraft("cm"));
    setErrors({});
    setDuplicateOf(null);
    setShowDetails(false);
  };

  const fail = (next: Record<string, string>) => {
    setErrors(next);
    if (Object.keys(next).some((k) => k !== "photo" && k !== "name" && k !== "category" && k !== "_form")) setShowDetails(true);
    focusFirstError(formRef.current);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const { payload, errors: local } = draftToPayload(draft);
    if (!file) local.photo = "Add a photo of the garment.";
    else if (errors.photo) local.photo = errors.photo;
    if (!draft.category) local.category = "Choose a category";
    if (!draft.name.trim()) local.name = "Give it a name";
    if (Object.keys(local).length) return fail(local);

    setSaving(true);
    setDuplicateOf(null);
    try {
      const body = new FormData();
      body.set("photo", file!);
      body.set("fields", JSON.stringify(payload));
      body.set("photo_mode", photoMode);
      const res = await fetch("/api/items", { method: "POST", body });
      if (res.ok) {
        const { item } = (await res.json()) as { item: { id: string } };
        toast.success(`Added “${draft.name.trim()}”`);
        setOpen(false);
        reset();
        startTransition(() => {
          router.replace(`/closet${filtersToSearch(filters, item.id)}`, { scroll: false });
          router.refresh();
        });
        return;
      }
      const { errors: server, duplicateOf: dup } = await readErrors(res);
      setDuplicateOf(dup ?? null);
      fail(server);
    } catch {
      fail({ _form: "Couldn’t reach the app server. Is it still running?" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (saving ? undefined : setOpen(o))}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden /> {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto overscroll-contain sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-3xl text-balance">Add a garment</DialogTitle>
          <DialogDescription>A photo, a category and a name are enough. Measurements can wait.</DialogDescription>
        </DialogHeader>

        <form ref={formRef} onSubmit={submit} noValidate className="grid gap-8">
          <div className="grid gap-6 sm:grid-cols-[minmax(0,15rem)_1fr]">
            <div className="grid content-start gap-4">
              <PhotoPicker
                file={file}
                error={errors.photo}
                onFile={(f, err) => {
                  setFile(f);
                  setDuplicateOf(null);
                  setErrors((prev) => {
                    const next = { ...prev };
                    delete next.photo;
                    if (err) next.photo = err;
                    return next;
                  });
                }}
              />
              <PhotoModeChoice value={photoMode} onChange={setPhotoMode} disabled={saving} />
            </div>
            <ItemCoreFields draft={draft} onChange={setStored} errors={errors} />
          </div>

          {duplicateOf && (
            <p className="text-sm">
              <Link
                href={`/closet${filtersToSearch(filters, duplicateOf)}`}
                scroll={false}
                className="underline underline-offset-4"
                onClick={() => {
                  setOpen(false);
                  reset();
                }}
              >
                Open the garment that already uses this photo
              </Link>
            </p>
          )}

          {showDetails ? (
            <ItemDetailFields draft={draft} onChange={setStored} errors={errors} />
          ) : (
            <Button type="button" variant="outline" className="justify-self-start" onClick={() => setShowDetails(true)} disabled={!draft.category}>
              Add measurements and fabric
            </Button>
          )}

          <FormError message={errors._form} />

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Add to closet"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
