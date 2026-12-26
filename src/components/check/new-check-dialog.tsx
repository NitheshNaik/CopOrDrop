"use client";

import { ScanSearch } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/closet/field";
import { FormError, ItemCoreFields, ItemDetailFields, focusFirstError, readErrors, useDraftInUnit } from "@/components/closet/item-form";
import { ProductLinkField } from "@/components/check/product-link-field";
import { PhotoPicker } from "@/components/closet/photo-picker";
import { useUnsavedChangesWarning } from "@/components/closet/use-unsaved-warning";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LINK_ERROR, normalizeProductLink } from "@/lib/candidates/link";
import { draftToPayload, emptyDraft, type ItemDraft } from "@/lib/wardrobe/draft";

export function NewCheckDialog({ label = "Check a garment" }: { label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [stored, setStored] = useState<ItemDraft>(() => emptyDraft("cm"));
  const draft = useDraftInUnit(stored);
  const [price, setPrice] = useState("");
  const [link, setLink] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [owned, setOwned] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useUnsavedChangesWarning(open && (Boolean(file) || Boolean(stored.name.trim())));

  const reset = () => {
    setFile(null);
    setStored(emptyDraft("cm"));
    setPrice("");
    setLink("");
    setErrors({});
    setOwned(null);
    setShowDetails(false);
  };
  const fail = (next: Record<string, string>) => {
    setErrors(next);
    if (Object.keys(next).some((k) => !["photo", "name", "category", "price_inr", "product_url", "_form"].includes(k))) setShowDetails(true);
    requestAnimationFrame(() => focusFirstError(formRef.current));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const { payload, errors: local } = draftToPayload(draft);
    if (!file) local.photo = "Add a photo of the garment.";
    else if (errors.photo) local.photo = errors.photo;
    if (!draft.category) local.category = "Choose a category";
    if (!draft.name.trim()) local.name = "Give it a name";
    if (price.trim() && !/^₹?\s*[\d,]+(\.\d+)?$/.test(price.trim())) local.price_inr = "Enter the price in rupees, e.g. 2499";
    if (link.trim() && !normalizeProductLink(link)) local.product_url = LINK_ERROR;
    if (Object.keys(local).length) return fail(local);
    setSaving(true);
    setOwned(null);
    try {
      const body = new FormData();
      body.set("photo", file!);
      body.set("fields", JSON.stringify({ ...payload, price_inr: price.trim() || null, product_url: link.trim() || null }));
      const res = await fetch("/api/candidates", { method: "POST", body });
      if (res.ok) {
        const { check, duplicate } = (await res.json()) as { check: { id: string }; duplicate: boolean };
        toast.success(duplicate ? "You’re already checking this photo." : "Checking it. Reading the photo in the background…");
        setOpen(false);
        reset();
        router.push(`/check/${check.id}`);
        return;
      }
      const data = (await res.clone().json().catch(() => ({}))) as { ownedItemId?: string };
      setOwned(data.ownedItemId ?? null);
      fail((await readErrors(res)).errors);
    } catch {
      fail({ _form: "Couldn’t reach the app server. Is it still running?" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (saving ? undefined : (setOpen(o), o ? undefined : reset()))}>
      <DialogTrigger asChild>
        <Button>
          <ScanSearch aria-hidden /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto overscroll-contain sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-3xl text-balance">Check before you buy</DialogTitle>
          <DialogDescription>
            A product photo, a category and a name are enough. Nothing is added to your closet unless you choose “Move to closet”.
          </DialogDescription>
        </DialogHeader>
        <form ref={formRef} onSubmit={submit} noValidate className="grid gap-8">
          <div className="grid gap-6 sm:grid-cols-[minmax(0,15rem)_1fr]">
            <PhotoPicker
              file={file}
              error={errors.photo}
              onFile={(f, err) => {
                setFile(f);
                setOwned(null);
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.photo;
                  if (err) next.photo = err;
                  return next;
                });
              }}
            />
            <div className="grid content-start gap-6">
              <ItemCoreFields draft={draft} onChange={setStored} errors={errors} />
              <Field path="price_inr" label="Price (₹, optional)" hint="Used to compare it with cheaper routes." error={errors.price_inr}>
                {(p) => (
                  <Input
                    {...p}
                    name="price_inr"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="2,499…"
                    className="max-w-40 tabular-nums"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                )}
              </Field>
              <ProductLinkField value={link} onChange={setLink} error={errors.product_url} optional />
            </div>
          </div>
          {owned && (
            <p className="text-sm">
              <Link href={`/closet?item=${owned}`} className="underline underline-offset-4">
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
            <Button type="submit" disabled={saving}>
              {saving ? "Checking…" : "Check it"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
