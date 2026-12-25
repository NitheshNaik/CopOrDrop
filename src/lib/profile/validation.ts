import { z } from "zod";
import { CONTRAST_LEVELS, FACIAL_HAIR, FIT_PREFERENCES, UNDERTONES } from "./vocab";

const cm = (min: number, max: number) => z.number().finite().min(min).max(max).nullable();

/** Everything optional except the enums with defaults: a partial profile is still useful. */
export const profileSchema = z
  .object({
    height_cm: cm(120, 230),
    chest_cm: cm(60, 180),
    waist_cm: cm(50, 180),
    hip_seat_cm: cm(60, 190),
    shoulder_width_cm: cm(30, 70),
    inseam_cm: cm(55, 110),
    neck_cm: cm(28, 60),
    arm_length_cm: cm(45, 90),
    hairstyle: z.string().trim().max(60).nullable(),
    facial_hair: z.enum(FACIAL_HAIR).nullable(),
    skin_undertone: z.enum(UNDERTONES),
    contrast_level: z.enum(CONTRAST_LEVELS).nullable(),
    fit_preference: z.enum(FIT_PREFERENCES),
    home_city: z.string().trim().max(80).nullable(),
    home_lat: z.number().min(-90).max(90).nullable(),
    home_lon: z.number().min(-180).max(180).nullable(),
  })
  .strict()
  .refine((p) => (p.home_lat === null) === (p.home_lon === null), { message: "Latitude and longitude go together", path: ["home_lat"] });

export type ProfileInput = z.infer<typeof profileSchema>;
