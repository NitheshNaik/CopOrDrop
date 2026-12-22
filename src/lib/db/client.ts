import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getServerEnv } from "@/lib/env";
import * as schema from "./schema";

type Db = PostgresJsDatabase<typeof schema>;

// Survive Next.js dev hot-reloads without leaking connection pools.
const globalForDb = globalThis as unknown as { __copordropSql?: postgres.Sql; __copordropDb?: Db };

export function getSql(): postgres.Sql {
  globalForDb.__copordropSql ??= postgres(getServerEnv().DATABASE_URL, {
    max: 5,
    connect_timeout: 3,
    idle_timeout: 20,
  });
  return globalForDb.__copordropSql;
}

export function getDb(): Db {
  globalForDb.__copordropDb ??= drizzle(getSql(), { schema });
  return globalForDb.__copordropDb;
}
