// Shared helpers for backup/restore. Plain Node (no shell) so it behaves the
// same on Windows PowerShell, cmd, Git Bash, macOS and Linux.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const BACKUPS_DIR = path.join(ROOT, "backups");

export function loadDbEnv() {
  const envFile = path.join(ROOT, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  return {
    user: process.env.POSTGRES_USER ?? "copordrop",
    db: process.env.POSTGRES_DB ?? "copordrop",
  };
}

/** Filesystem-safe UTC timestamp, e.g. 2026-12-22T14-03-09Z. */
export function backupStamp(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/:/g, "-");
}

/**
 * Run a command; optionally stream a file into stdin or stdout into a file.
 * Binary-safe (no shell re-encoding, unlike PowerShell 5.1 `>` redirection).
 */
export function run(cmd, args, { stdinFrom, stdoutTo, cwd = ROOT } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      stdio: [stdinFrom ? "pipe" : "ignore", stdoutTo ? "pipe" : "inherit", "inherit"],
    });
    if (stdinFrom) stdinFrom.pipe(child.stdin);
    if (stdoutTo) child.stdout.pipe(stdoutTo);
    child.on("error", reject);
    child.on("close", (code) => {
      const finish = () => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args[0] ?? ""} exited with code ${code}`)));
      if (stdoutTo && !stdoutTo.writableFinished) stdoutTo.once("finish", finish);
      else finish();
    });
  });
}

/** Path relative to ROOT with forward slashes (keeps GNU tar from reading `D:` as a remote host). */
export function relFromRoot(p) {
  const rel = path.relative(ROOT, p);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Backup path must be inside the project folder: ${p}`);
  }
  return rel.split(path.sep).join("/");
}
