import { z } from "zod";
import { PHOTO_MODES, type PhotoMode } from "@/lib/wardrobe/taxonomy";
import { LINK_ERROR, normalizeProductLink } from "./link";
import { itemFieldsSchema, type ItemFields } from "@/lib/wardrobe/validation";

export const MAX_PRICE_INR = 10_000_000;

const price = z
  .union([z.number(), z.string().trim()])
  .nullish()
  .transform((v, ctx) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(v.replace(/[₹,\s]/g, ""));
    if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE_INR) {
      ctx.addIssue({ code: "custom", message: "Enter the price in rupees, e.g. 2499" });
      return z.NEVER;
    }
    return Math.round(n);
  });

export interface CandidateFields {
  fields: ItemFields;
  priceInr: number | null;
  /** Left out = keep what the check already uses. */
  photoMode?: PhotoMode;
  /** Left out = keep the saved link; null = no link. */
  productUrl?: string | null;
}

const productUrl = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (v === undefined) return undefined;
    if (v === null || !v.trim()) return null;
    const url = normalizeProductLink(v);
    if (url) return url;
    ctx.addIssue({ code: "custom", message: LINK_ERROR });
    return z.NEVER;
  });

const photoMode = z.enum(PHOTO_MODES).optional();

/** Same garment fields as a closet item, plus an optional price, product link and photo choice. Item-only fields are ignored. */
export function parseCandidateFields(raw: unknown): { ok: true; data: CandidateFields } | { ok: false; error: z.ZodError } {
  const obj = raw && typeof raw === "object" ? { ...(raw as Record<string, unknown>) } : {};
  const priceRaw = obj.price_inr;
  const modeRaw = obj.photo_mode;
  const linkRaw = obj.product_url;
  delete obj.price_inr;
  delete obj.product_url;
  delete obj.photo_mode;
  delete obj.wear_test_status;
  delete obj.tailoring_note;
  const f = itemFieldsSchema.safeParse(obj);
  const p = price.safeParse(priceRaw);
  const m = photoMode.safeParse(modeRaw);
  const l = productUrl.safeParse(linkRaw);
  if (!f.success || !p.success || !m.success || !l.success) {
    const issues = [
      ...(f.success ? [] : f.error.issues),
      ...(p.success ? [] : p.error.issues.map((i) => ({ ...i, path: ["price_inr"] }))),
      ...(m.success ? [] : m.error.issues.map((i) => ({ ...i, path: ["photo_mode"] }))),
      ...(l.success ? [] : l.error.issues.map((i) => ({ ...i, path: ["product_url"] }))),
    ];
    return { ok: false, error: new z.ZodError(issues) };
  }
  return {
    ok: true,
    data: {
      fields: f.data,
      priceInr: p.data,
      ...(m.data ? { photoMode: m.data } : {}),
      ...(l.data !== undefined ? { productUrl: l.data } : {}),
    },
  };
}

export const decisionSchema = z.strictObject({ action: z.enum(["promote", "pass"]) });
