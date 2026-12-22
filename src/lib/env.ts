import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.url(),
  WORKER_URL: z.url().default("http://127.0.0.1:8000"),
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
