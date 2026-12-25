import { z } from "zod";
import { STAPLES } from "@/lib/engine/staples";
import { DISMISS_REASONS } from "./vocab";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const KEY = new RegExp(`^(?:staple:[a-z_]+|(?:tailor|dye):${UUID})$`, "i");
const STAPLE_KEYS = new Set(STAPLES.map((s) => s.key));

export const dismissalKey = z
  .string()
  .max(80)
  .regex(KEY, "Unknown suggestion")
  .refine((k) => !k.startsWith("staple:") || STAPLE_KEYS.has(k), "Unknown staple");

export const dismissalSchema = z.strictObject({
  key: dismissalKey,
  reason: z.enum(DISMISS_REASONS),
});
