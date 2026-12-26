import { Field } from "@/components/closet/field";
import { Input } from "@/components/ui/input";

/** Where the garment is sold, so the check can link back to it. */
export function ProductLinkField({ value, onChange, error, optional = false }: { value: string; onChange: (next: string) => void; error?: string; optional?: boolean }) {
  return (
    <Field path="product_url" label={optional ? "Product link (optional)" : "Product link"} hint="Paste the shop page to open it again from this check." error={error}>
      {(p) => (
        <Input
          {...p}
          name="product_url"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://www.myntra.com/…"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}
