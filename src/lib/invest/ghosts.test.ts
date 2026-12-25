import { describe, expect, it } from "vitest";
import { CLOSETS } from "@/lib/engine/__fixtures__/fixtures";
import { ghostsFor } from "./ghosts";

describe("ghost cards", () => {
  it("suggests the staple that unlocks the most looks for the occasion", () => {
    const [g] = ghostsFor(CLOSETS.kurtaOnly, "festive_day", ["shoes"], new Set());
    // Three shoes tie on festive looks; kolhapuris win as they also close daily and casual gaps.
    expect(g).toMatchObject({ slot: "shoes", looks: 3, stapleKey: "staple:brown_kolhapuris" });
  });

  it("skips dismissed staples and slots with nothing suitable", () => {
    const all = ghostsFor(CLOSETS.kurtaOnly, "festive_day", ["shoes"], new Set(["staple:brown_kolhapuris", "staple:ivory_juttis", "staple:tan_loafers"]));
    expect(all).toEqual([]);
  });
});
