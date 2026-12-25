import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { wakeWorker } from "@/lib/ai/jobs";
import { sizeChartJsonSchema, sizeChartPrompt } from "@/lib/ai/size-chart";
import { getDb } from "@/lib/db/client";
import { aiJobs } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";
import { crossSiteRejection, noStore, tooLarge } from "@/lib/http/guard";
import { resolveMediaPath } from "@/lib/media/paths";
import { checkUpload, sha256Hex } from "@/lib/media/upload";
import { isCategory } from "@/lib/wardrobe/taxonomy";

export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: noStore });

/** Queue a size-chart reading from pasted text and/or a screenshot. */
export async function POST(req: Request) {
  const blocked = crossSiteRejection(req) ?? tooLarge(req, 10 * 1024 * 1024, "Screenshots must be 10 MB or smaller.");
  if (blocked) return blocked;
  const form = await req.formData().catch(() => null);
  if (!form) return fail(400, "Couldn’t read the request.");

  const category = String(form.get("category") ?? "");
  if (!isCategory(category)) return fail(422, "Choose a category first.");
  const text = String(form.get("text") ?? "").trim().slice(0, 8000);
  const image = form.get("image");

  let imagePath: string | null = null;
  if (image instanceof File && image.size > 0) {
    const bytes = new Uint8Array(await image.arrayBuffer());
    const check = checkUpload(bytes);
    if (!check.ok) return fail(415, check.message);
    imagePath = `candidates/sizechart-${sha256Hex(bytes)}.${check.kind.ext}`;
    const file = resolveMediaPath(imagePath);
    if (!file) return fail(500, "Couldn’t store the screenshot.");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
  if (!text && !imagePath) return fail(422, "Paste the size chart text or add a screenshot.");

  const [job] = await getDb()
    .insert(aiJobs)
    .values({
      kind: "size_chart",
      model: getServerEnv().OLLAMA_MODEL,
      input: {
        category,
        text: text || null,
        image_path: imagePath,
        prompt: sizeChartPrompt(category),
        schema: sizeChartJsonSchema(category),
      },
    })
    .returning({ id: aiJobs.id });
  await wakeWorker();
  return NextResponse.json({ jobId: job!.id }, { status: 202, headers: noStore });
}
