import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.url(),
  WORKER_URL: z.url().default("http://127.0.0.1:8000"),
  CUTOUT_MODEL: z.string().min(1).default("isnet-general-use"),
  OLLAMA_MODEL: z.string().min(1).default("qwen3-vl:4b-instruct-q4_K_M"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/** Validated lazily so `next build` never needs a live .env. */
export function getServerEnv(): ServerEnv {
  if (!cached) {
    const parsed = serverEnvSchema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(`Invalid server environment:\n${z.prettifyError(parsed.error)}`);
    }
    cached = parsed.data;
  }
  return cached;
}
