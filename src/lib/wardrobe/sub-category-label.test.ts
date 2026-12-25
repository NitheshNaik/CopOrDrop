import { describe, expect, it } from "vitest";
import { subCategoryLabel } from "./taxonomy";

describe("subCategoryLabel", () => {
  it("uses list labels and shows free text without underscores", () => {
    expect(subCategoryLabel("formal_leather")).not.toContain("_");
    expect(subCategoryLabel("button_down")).toBe("button down");
    expect(subCategoryLabel("oxford")).toBe("oxford");
  });
});
