"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/closet/field";
import { FormError, ItemCoreFields, ItemDetailFields, ItemNameField, focusFirstError, readErrors, useDraftInUnit } from "@/components/closet/item-form";
import { ProductLinkField } from "@/components/check/product-link-field";
import { PhotoModeChoice } from "@/components/closet/photo-mode-choice";
import { useUnsavedChangesWarning } from "@/components/closet/use-unsaved-warning";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LINK_ERROR, normalizeProductLink } from "@/lib/candidates/link";
import { draftFromItem, draftToPayload, type DraftSource, type ItemDraft } from "@/lib/wardrobe/draft";
import type { PhotoMode } from "@/lib/wardrobe/taxonomy";

/** Edit the garment details while deciding. Saved fields are yours: re-reading the photo won't change them. */
export function CheckDetails({
  id,
  source,
  price,
  productUrl,
  photoMode,
}: {
  id: string;
  source: DraftSource;
  price: number | null;
  productUrl: string | null;
  photoMode: PhotoMode;
}) {
  const router = useRouter();
  const [initial, setInitial] = useState<ItemDraft>(() => draftFromItem(source, "cm"));
  const [stored, setStored] = useState<ItemDraft>(initial);
  const draft = useDraftInUnit(stored);
  const [priceText, setPriceText] = useState(price === null ? "" : String(price));
  const [link, setLink] = useState(productUrl ?? "");
  const [photo, setPhoto] = useState<PhotoMode>(photoMode);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty =
    JSON.stringify(stored) !== JSON.stringify(initial) ||
    priceText !== (price === null ? "" : String(price)) ||
    link !== (productUrl ?? "") ||
    photo !== photoMode;
  useUnsavedChangesWarning(open && dirty);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { payload, errors: local } = draftToPayload(draft);
    if (link.trim() && !normalizeProductLink(link)) local.product_url = LINK_ERROR;
    if (Object.keys(local).length) {
      setErrors(local);
      return requestAnimationFrame(() => focusFirstError(formRef.current));
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/candidates/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, price_inr: priceText.trim() || null, product_url: link.trim() || null, photo_mode: photo }),
      });
      if (!res.ok) {
        setErrors((await readErrors(res)).errors);
        return requestAnimationFrame(() => focusFirstError(formRef.current));
      }
      toast.success("Saved. The verdict is updated.");
      setInitial(stored);
      setErrors({});
      setOpen(false);
      router.refresh();
    } catch {
      setErrors({ _form: "Lost contact with the app server." });
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setOpen(true)}>
        Edit name, details and measurements
      </Button>
    );
  }
  return (
    <form ref={formRef} onSubmit={save} noValidate className="grid gap-6 border-t border-border pt-5">
      <ItemNameField draft={draft} onChange={setStored} errors={errors} />
      <ProductLinkField value={link} onChange={setLink} error={errors.product_url} />
      <PhotoModeChoice value={photo} onChange={setPhoto} disabled={saving} />
      <ItemCoreFields draft={draft} onChange={setStored} errors={errors} showName={false} />
      <Field path="price_inr" label="Price (₹)" error={errors.price_inr}>
        {(p) => (
          <Input {...p} name="price_inr" inputMode="numeric" autoComplete="off" className="max-w-40 tabular-nums" value={priceText} onChange={(e) => setPriceText(e.target.value)} />
        )}
      </Field>
      <ItemDetailFields draft={draft} onChange={setStored} errors={errors} />
      <FormError message={errors._form} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving…" : "Save and re-check"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setStored(initial);
            setPriceText(price === null ? "" : String(price));
            setLink(productUrl ?? "");
            setPhoto(photoMode);
            setErrors({});
            setOpen(false);
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
