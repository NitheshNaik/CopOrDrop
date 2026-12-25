"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { PhotoPicker } from "@/components/closet/photo-picker";
import { Field, selectClass } from "@/components/closet/field";
import { focusFirstError } from "@/components/closet/item-form";
import { useUnsavedChangesWarning } from "@/components/closet/use-unsaved-warning";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { OCCASION_BANDS, OCCASION_LABELS } from "@/lib/wardrobe/taxonomy";

export function AddReferenceDialog({ label = "Add reference" }: { label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [occasion, setOccasion] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useUnsavedChangesWarning(open && (Boolean(file) || Boolean(name.trim())));

  const reset = () => {
    setFile(null);
    setName("");
    setOccasion("");
    setErrors({});
  };
  const fail = (e: Record<string, string>) => {
    setErrors(e);
    requestAnimationFrame(() => focusFirstError(formRef.current));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const local: Record<string, string> = {};
    if (!file) local.photo = "Add a photo of the outfit.";
    else if (errors.photo) local.photo = errors.photo;
    if (!name.trim()) local.label = "Give it a short name";
    if (Object.keys(local).length) return fail(local);
    setSaving(true);
    try {
      const body = new FormData();
      body.set("photo", file!);
      body.set("fields", JSON.stringify({ label: name.trim(), occasion_tag: occasion || null }));
      const res = await fetch("/api/references", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { reference?: { id: string }; duplicate?: boolean; errors?: Record<string, string>; error?: string };
      if (!res.ok || !data.reference) {
        if (data.errors) return fail(data.errors);
        return fail({ _form: data.error ?? "Couldn’t add the reference. Try again." });
      }
      setOpen(false);
      reset();
      if (data.duplicate) toast.info("That photo is already on your board.");
      else toast.success("Pinned. Reading the outfit in the background…");
      router.push(`/references/${data.reference.id}`);
    } catch {
      fail({ _form: "Lost contact with the app server." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <form ref={formRef} onSubmit={submit} noValidate className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">Pin a look you like</DialogTitle>
            <DialogDescription>
              A screenshot or photo of an outfit. It stays on this computer; location data is removed when it’s saved.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-5 sm:grid-cols-[12rem_1fr]">
            <PhotoPicker
              file={file}
              error={errors.photo}
              onFile={(f, problem) => {
                setFile(problem ? null : f);
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.photo;
                  return problem ? { ...next, photo: problem } : next;
                });
              }}
            />
            <div className="grid content-start gap-4">
              <Field path="label" label="Name" error={errors.label} hint="e.g. “Rust kurta, white pyjama”">
                {(p) => <Input {...p} name="label" value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} />}
              </Field>
              <Field path="occasion_tag" label="Occasion" hint="Leave on “Let the AI guess” if unsure." error={errors.occasion_tag}>
                {(p) => (
                  <select {...p} name="occasion_tag" className={selectClass} value={occasion} onChange={(e) => setOccasion(e.target.value)}>
                    <option value="">Let the AI guess</option>
                    {OCCASION_BANDS.map((o) => (
                      <option key={o} value={o}>
                        {OCCASION_LABELS[o]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          </div>
          {errors._form && (
            <p role="alert" className="text-sm text-destructive">
              {errors._form}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving ? "Pinning…" : "Pin reference"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
