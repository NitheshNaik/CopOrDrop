import { z } from "zod";
import { OCCASION_BANDS } from "@/lib/wardrobe/taxonomy";
import { FIT_FEEDBACK, SLOTS, WEAR_OUTCOMES } from "./vocab";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const wearLogSchema = z
  .object({
    occasion: z.enum(OCCASION_BANDS).nullable(),
    outcome: z.enum(WEAR_OUTCOMES),
    weather_ignored: z.boolean(),
    note: z.string().trim().max(280).nullable(),
    items: z
      .array(
        z
          .object({
            item_id: z.string().regex(UUID),
            slot: z.enum(SLOTS),
            fit_feedback: z.enum(FIT_FEEDBACK).nullable(),
            rejected: z.boolean(),
          })
          .strict(),
      )
      .min(1)
      .max(12),
  })
  .strict()
  .superRefine((v, ctx) => {
    const ids = v.items.map((i) => i.item_id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "A garment appears twice", path: ["items"] });
    if (!v.items.some((i) => !i.rejected)) ctx.addIssue({ code: "custom", message: "Log at least one garment you wore", path: ["items"] });
    const rejected = v.items.filter((i) => i.rejected);
    const allowed = v.outcome === "swapped_top" ? "top" : v.outcome === "changed_shoes" ? "shoes" : null;
    for (const r of rejected) {
      if (r.slot !== allowed) ctx.addIssue({ code: "custom", message: "Only the swapped top or changed shoes can be marked as not worn", path: ["items"] });
      if (r.fit_feedback) ctx.addIssue({ code: "custom", message: "Fit feedback is only for garments you wore", path: ["items"] });
    }
  });

export type WearLogInput = z.infer<typeof wearLogSchema>;
