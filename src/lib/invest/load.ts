import { isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { wardrobeItems } from "@/lib/db/schema";
import { toEngineItem } from "@/lib/engine/types";
import { getProfile, toBodyMeasurements } from "@/lib/profile/store";
import { buildReport, type InvestReport } from "./report";
import { listDismissals } from "./store";

export async function investReport(): Promise<InvestReport> {
  const [rows, profile, dismissals] = await Promise.all([
    getDb().select().from(wardrobeItems).where(isNull(wardrobeItems.deletedAt)),
    getProfile(),
    listDismissals(),
  ]);
  return buildReport(rows.map(toEngineItem), toBodyMeasurements(profile), dismissals);
}
