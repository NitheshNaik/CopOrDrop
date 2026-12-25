// Server only: loads what calibrate() needs to check the scores against your door logs.
import { getDb } from "@/lib/db/client";
import { styleWeights, wardrobeItems } from "@/lib/db/schema";
import { activeScopedRules } from "@/lib/council/store";
import { calibrate, type Calibration } from "@/lib/engine/calibration";
import { toEngineItem } from "@/lib/engine/types";
import { resolveWeights } from "@/lib/engine/weights";
import { getProfile, toBodyMeasurements } from "@/lib/profile/store";
import { loggedWears } from "@/lib/wear/store";

export type ScoreCheck = Omit<Calibration, "decisions"> & { count: number };

export async function scoreCheck(now = new Date()): Promise<ScoreCheck> {
  const db = getDb();
  const [rows, profile, weightRows, logs, scopedRules] = await Promise.all([
    // Deleted pieces included: an old log may name them, and they still say what you chose.
    db.select().from(wardrobeItems),
    getProfile(),
    db.select({ key: styleWeights.key, value: styleWeights.value }).from(styleWeights),
    loggedWears(),
    activeScopedRules(),
  ]);
  const { decisions, ...rest } = calibrate(logs, rows.map(toEngineItem), {
    body: toBodyMeasurements(profile),
    weights: resolveWeights(weightRows),
    scopedRules,
    now,
  });
  return { ...rest, count: decisions.length };
}
