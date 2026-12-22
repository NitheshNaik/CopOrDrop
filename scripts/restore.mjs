#!/usr/bin/env node
// Usage: npm run restore -- backups/<timestamp> [--yes]
// Replaces the database contents and extracts media/ (existing files with the
// same name are overwritten; files not in the backup are left in place).
import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { loadDbEnv, relFromRoot, run } from "./lib.mjs";

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith("--"));
const assumeYes = args.includes("--yes");

if (!target) {
  console.error("Usage: npm run restore -- backups/<timestamp> [--yes]");
  process.exit(1);
}

const dir = path.resolve(target);
const dumpPath = path.join(dir, "db.dump");
const tarPath = path.join(dir, "media.tar");
for (const f of [dumpPath, tarPath]) {
  if (!existsSync(f)) {
    console.error(`Missing ${f}`);
    process.exit(1);
  }
}

if (!assumeYes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`This REPLACES the current database and overwrites media/ from ${target}. Type "restore" to continue: `);
  rl.close();
  if (answer.trim() !== "restore") {
    console.log("Aborted.");
    process.exit(1);
  }
}

const { user, db } = loadDbEnv();
console.log("1/2  Restoring Postgres (pg_restore --clean)…");
await run(
  "docker",
  ["compose", "exec", "-T", "db", "pg_restore", "-U", user, "-d", db, "--clean", "--if-exists", "--no-owner", "--single-transaction"],
  { stdinFrom: createReadStream(dumpPath) },
);

console.log("2/2  Extracting media/ …");
await run("tar", ["-xf", relFromRoot(tarPath)]);
console.log("Restore complete.");
