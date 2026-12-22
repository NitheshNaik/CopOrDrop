import { isNull, asc } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { wardrobeItems } from "@/lib/db/schema";
import { buildExport } from "@/lib/wardrobe/export";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await getDb()
    .select()
    .from(wardrobeItems)
    .where(isNull(wardrobeItems.deletedAt))
    .orderBy(asc(wardrobeItems.createdAt));
  const file = buildExport(rows);
  const date = file.exported_at.slice(0, 10);
  return new Response(JSON.stringify(file, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="copordrop-wardrobe-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
