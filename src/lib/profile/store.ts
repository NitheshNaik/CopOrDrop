import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { bodyProfiles, type BodyProfile } from "@/lib/db/schema";
import type { BodyMeasurements } from "@/lib/engine/types";
import { roundCoord } from "@/lib/weather/open-meteo";
import type { ProfileInput } from "./validation";

export async function getProfile(): Promise<BodyProfile | null> {
  const [row] = await getDb().select().from(bodyProfiles).where(eq(bodyProfiles.id, 1)).limit(1);
  return row ?? null;
}

const MEASURE_KEYS = ["height_cm", "chest_cm", "waist_cm", "hip_seat_cm", "shoulder_width_cm", "inseam_cm", "neck_cm", "arm_length_cm"] as const;

export async function saveProfile(input: ProfileInput, previous: BodyProfile | null): Promise<BodyProfile> {
  const measurementsChanged = !previous || MEASURE_KEYS.some((k) => input[k] !== previous[camel(k)]);
  const values = {
    id: 1,
    heightCm: input.height_cm,
    chestCm: input.chest_cm,
    waistCm: input.waist_cm,
    hipSeatCm: input.hip_seat_cm,
    shoulderWidthCm: input.shoulder_width_cm,
    inseamCm: input.inseam_cm,
    neckCm: input.neck_cm,
    armLengthCm: input.arm_length_cm,
    hairstyle: input.hairstyle || null,
    facialHair: input.facial_hair,
    skinUndertone: input.skin_undertone,
    contrastLevel: input.contrast_level,
    fitPreference: input.fit_preference,
    homeCity: input.home_city || null,
    homeLat: input.home_lat === null ? null : roundCoord(input.home_lat),
    homeLon: input.home_lon === null ? null : roundCoord(input.home_lon),
    measuredAt: measurementsChanged ? new Date() : (previous?.measuredAt ?? null),
    updatedAt: new Date(),
  };
  const [row] = await getDb()
    .insert(bodyProfiles)
    .values(values)
    .onConflictDoUpdate({ target: bodyProfiles.id, set: values })
    .returning();
  return row!;
}

function camel<K extends (typeof MEASURE_KEYS)[number]>(k: K) {
  return k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()) as keyof BodyProfile;
}

/** Engine view of the profile; null when no measurements or preferences exist at all. */
export function toBodyMeasurements(p: BodyProfile | null): BodyMeasurements | null {
  if (!p) return null;
  return {
    heightCm: p.heightCm,
    chestCm: p.chestCm,
    waistCm: p.waistCm,
    hipSeatCm: p.hipSeatCm,
    shoulderWidthCm: p.shoulderWidthCm,
    inseamCm: p.inseamCm,
    neckCm: p.neckCm,
    armLengthCm: p.armLengthCm,
    fitPreference: p.fitPreference,
    undertone: p.skinUndertone,
    contrastLevel: p.contrastLevel,
  };
}
