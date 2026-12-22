import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, backupStamp, relFromRoot } from "./lib.mjs";

describe("backup helpers", () => {
  it("makes a filesystem-safe UTC stamp", () => {
    expect(backupStamp(new Date("2026-12-22T14:03:09.123Z"))).toBe("2026-12-22T14-03-09Z");
  });

  it("returns forward-slash paths relative to the project root", () => {
    expect(relFromRoot(path.join(ROOT, "backups", "x", "media.tar"))).toBe("backups/x/media.tar");
  });

  it("rejects paths outside the project", () => {
    expect(() => relFromRoot(path.resolve(ROOT, "..", "elsewhere.tar"))).toThrow(/inside the project/);
  });
});
