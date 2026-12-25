#!/usr/bin/env node
// Usage: npm run backup
// Creates backups/<timestamp>/{db.dump, media.tar, manifest.json}.
// Model weights (model_cache/) are not backed up; they can be re-downloaded.
import { createWriteStream, mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BACKUPS_DIR, backupStamp, loadDbEnv, relFromRoot, run } from "./lib.mjs";

const { user, db } = loadDbEnv();
const dir = path.join(BACKUPS_DIR, backupStamp());
mkdirSync(dir, { recursive: true });

const dumpPath = path.join(dir, "db.dump");
console.log("1/2  Dumping Postgres (pg_dump -Fc inside the db container)…");
await run("docker", ["compose", "exec", "-T", "db", "pg_dump", "-U", user, "-d", db, "-Fc"], {
  stdoutTo: createWriteStream(dumpPath),
});

// Photos are already compressed, so a plain (uncompressed) tar is faster and just as small.
const tarPath = path.join(dir, "media.tar");
console.log("2/2  Archiving media/ …");
// Resized copies (media/.thumbs) are rebuilt on demand: leave them out.
await run("tar", ["-cf", relFromRoot(tarPath), "--exclude=media/.thumbs", "media"]);

const manifest = {
  createdAt: new Date().toISOString(),
  database: db,
  files: {
    "db.dump": statSync(dumpPath).size,
    "media.tar": statSync(tarPath).size,
  },
};
writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`Backup written to ${path.relative(process.cwd(), dir) || dir}`);
