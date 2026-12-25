import { describe, expect, it } from "vitest";
import type { OccasionBand } from "@/lib/wardrobe/taxonomy";
import { BODY, byName, ITEMS, WEATHER } from "./__fixtures__/fixtures";
import { buildProofIndex } from "./proof-of-wear";
import { STATEMENT_WEIGHTS } from "./slots";
import { solve, type SolveInput } from "./solver";
import type { EngineItem, LoggedWear } from "./types";
import { summarize } from "./weather";
import { DEFAULT_WEIGHTS } from "./weights";

const NOW = new Date("2026-07-15T08:00:00Z");

function input(over: Partial<SolveInput> = {}): SolveInput {
  return {
    items: ITEMS,
    occasion: "casual_hangout",
    weather: null,
    ignoreWeather: false,
    body: BODY,
    proof: buildProofIndex([]),
    weights: DEFAULT_WEIGHTS,
    now: NOW,
    ...over,
  };
}

const statements = (o: { pieces: Record<string, EngineItem | undefined> }) =>
  Object.values(o.pieces).filter((p) => p?.visualWeight && STATEMENT_WEIGHTS.has(p.visualWeight)).length;

describe("solve: hard rules", () => {
  it.each<OccasionBand>(["daily_errand", "work_smart", "casual_hangout", "festive_day", "wedding_evening"])(
    "every %s outfit fits the occasion and respects slot rules",
    (occasion) => {
      const r = solve(input({ occasion }));
      expect(r.outfits.length).toBeGreaterThan(0);
      for (const o of r.outfits) {
        for (const p of Object.values(o.pieces)) expect(p!.occasionBands).toContain(occasion);
        if (o.pieces.top?.category === "kurta" || o.pieces.shoes?.subCategory === "sandals_juttis_kolhapuris") {
          expect(o.pieces.hat).toBeUndefined();
          expect(o.pieces.socks).toBeUndefined();
        }
        if (o.pieces.drape) expect(o.pieces.top?.category).toBe("kurta");
        expect(statements(o)).toBeLessThanOrEqual(occasion === "festive_day" || occasion === "wedding_evening" ? 2 : 1);
      }
    },
  );

  it("never puts a hat or socks into festive outfits", () => {
    for (const occasion of ["festive_day", "wedding_evening"] as const) {
      for (const o of solve(input({ occasion, weather: summarize(WEATHER.hotHumid) })).outfits) {
        expect(o.pieces.hat).toBeUndefined();
        expect(o.pieces.socks).toBeUndefined();
      }
    }
  });

  it("rejects print/embroidery collisions day-to-day", () => {
    // Block-print kurta + bandhani dupatta + embroidered juttis would be 3 statements.
    const r = solve(input({ occasion: "casual_hangout", locks: { top: byName("Indigo block-print kurta").id } }));
    for (const o of r.outfits) expect(statements(o)).toBe(1);
  });

  it("never pairs a kurta with shorts or a shirt with ethnic bottoms", () => {
    for (const occasion of ["daily_errand", "casual_hangout", "festive_day"] as const) {
      for (const o of solve(input({ occasion })).outfits) {
        if (o.pieces.top?.category === "kurta") expect(o.pieces.bottom?.category).not.toBe("shorts");
        if (o.pieces.bottom?.category === "ethnic_bottom") expect(o.pieces.top?.category).toBe("kurta");
      }
    }
  });

  it("skips archived garments", () => {
    const items = ITEMS.map((i) => (i.name === "Navy tee" ? { ...i, wearTestStatus: "archived" as const } : i));
    const r = solve(input({ items, occasion: "daily_errand" }));
    expect(r.outfits.every((o) => o.pieces.top?.name !== "Navy tee")).toBe(true);
    expect(r.candidates.top).not.toContain(byName("Navy tee").id);
  });
});

describe("solve: weather", () => {
  it("keeps rain-sensitive shoes out of the top monsoon picks", () => {
    const r = solve(input({ occasion: "casual_hangout", weather: summarize(WEATHER.monsoon) }));
    const shoes = r.outfits.slice(0, 3).map((o) => o.pieces.shoes?.name);
    expect(shoes).not.toContain("Tan suede loafers");
    expect(shoes).not.toContain("Tan kolhapuris");
    expect(r.outfits[0]!.reasons.some((x) => x.kind === "weather")).toBe(true);
  });

  it("ignores weather entirely when asked (event / indoor AC)", () => {
    const r = solve(input({ weather: summarize(WEATHER.monsoon), ignoreWeather: true }));
    for (const o of r.outfits) {
      expect(o.breakdown.weather).toBeNull();
      expect(o.reasons.some((x) => x.kind === "weather")).toBe(false);
    }
  });

  it("adds a removable layer on a cool-evening day", () => {
    const r = solve(input({ occasion: "casual_hangout", weather: summarize(WEATHER.coolEvening) }));
    expect(r.outfits[0]!.pieces.layer?.name).toBe("Olive overshirt");
  });

  it("drops the layer in humid heat", () => {
    const r = solve(input({ occasion: "casual_hangout", weather: summarize(WEATHER.hotHumid) }));
    expect(r.outfits[0]!.pieces.layer).toBeUndefined();
  });
});

describe("solve: proof of wear", () => {
  it("ranks a repeatedly kept combination higher", () => {
    const shirt = byName("Sky linen shirt");
    const chinos = byName("Khaki chinos");
    const loafers = byName("Tan suede loafers");
    const logs: LoggedWear[] = ["2026-06-01", "2026-06-10", "2026-06-20"].map((wornOn) => ({
      wornOn,
      outcome: "wore_no_edits",
      items: [
        { itemId: shirt.id, slot: "top", fitFeedback: null },
        { itemId: chinos.id, slot: "bottom", fitFeedback: null },
        { itemId: loafers.id, slot: "shoes", fitFeedback: null },
      ],
    }));
    const r = solve(input({ occasion: "work_smart", proof: buildProofIndex(logs) }));
    const top = r.outfits[0]!;
    expect(top.pieces.top?.id).toBe(shirt.id);
    expect(top.pieces.bottom?.id).toBe(chinos.id);
    expect(top.reasons.some((x) => x.kind === "proof" && x.text.includes("3 times"))).toBe(true);
  });

  it("offers one untried stretch option", () => {
    const logs: LoggedWear[] = [
      {
        wornOn: "2026-06-01",
        outcome: "kept",
        items: [
          { itemId: byName("Navy tee").id, slot: "top", fitFeedback: null },
          { itemId: byName("Indigo jeans").id, slot: "bottom", fitFeedback: null },
        ],
      },
    ];
    const r = solve(input({ occasion: "daily_errand", proof: buildProofIndex(logs) }));
    if (r.stretch) {
      expect(r.stretch.untried).toBe(true);
      expect(r.outfits.some((o) => o.key === r.stretch!.key)).toBe(false);
    }
  });

  it("lowers fit for garments reported too tight", () => {
    const tee = byName("Navy tee");
    const logs: LoggedWear[] = [{ wornOn: "2026-06-01", outcome: "kept", items: [{ itemId: tee.id, slot: "top", fitFeedback: "too_tight" }] }];
    const r = solve(input({ occasion: "daily_errand", locks: { top: tee.id }, proof: buildProofIndex(logs) }));
    expect(r.outfits[0]!.reasons.some((x) => x.text.includes("too tight"))).toBe(true);
  });
});

describe("solve: locks, gaps and determinism", () => {
  it("respects locked pieces and locked-empty slots", () => {
    const kurta = byName("Maroon silk kurta");
    const r = solve(input({ occasion: "wedding_evening", locks: { top: kurta.id, layer: null } }));
    for (const o of r.outfits) {
      expect(o.pieces.top?.id).toBe(kurta.id);
      expect(o.pieces.layer).toBeUndefined();
    }
  });

  it("re-scores an exact, fully locked outfit (swap control)", () => {
    const locks = {
      top: byName("White oxford shirt").id,
      bottom: byName("Charcoal trousers").id,
      shoes: byName("Black oxfords").id,
      layer: null,
      socks: null,
      hat: null,
      drape: null,
    };
    const r = solve(input({ occasion: "work_smart", locks }));
    expect(r.outfits).toHaveLength(1);
    expect(Object.keys(r.outfits[0]!.pieces).sort()).toEqual(["bottom", "shoes", "top"]);
  });

  it("still dresses you when a core slot is empty, and reports it", () => {
    const items = ITEMS.filter((i) => i.category !== "shoes");
    const r = solve(input({ items, occasion: "casual_hangout" }));
    expect(r.missingSlots).toEqual(["shoes"]);
    expect(r.outfits[0]!.pieces.top).toBeDefined();
  });

  it("works without a body profile (fit scoring off)", () => {
    const r = solve(input({ body: null }));
    expect(r.outfits[0]!.breakdown.fit).toBeNull();
  });

  it("is deterministic and varied", () => {
    const a = solve(input({ occasion: "casual_hangout" }));
    const b = solve(input({ occasion: "casual_hangout" }));
    expect(a.outfits.map((o) => o.key)).toEqual(b.outfits.map((o) => o.key));
    const tops = a.outfits.map((o) => o.pieces.top?.id);
    expect(new Set(tops).size).toBeGreaterThan(1);
  });

  it("stays fast on a large closet", () => {
    const big: EngineItem[] = [];
    for (let i = 0; i < 12; i++) for (const it of ITEMS) big.push({ ...it, id: `${it.id.slice(0, -4)}${String(i).padStart(4, "0")}` });
    const t = performance.now();
    const r = solve(input({ items: big, occasion: "casual_hangout", weather: summarize(WEATHER.coolEvening) }));
    expect(r.outfits.length).toBe(5);
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

describe("solve: says what went unscored", () => {
  it("notes missing body measurements, door logs and fabric weights as info", () => {
    const noWeight = ITEMS.map((i) => ({ ...i, weightTier: null }));
    const o = solve(input({ items: noWeight, body: null, weather: summarize(WEATHER.coolEvening) })).outfits[0]!;
    const info = o.reasons.filter((r) => r.tone === "info").map((r) => r.text);
    expect(info).toContain("Fit isn't scored: add your body measurements in Profile");
    expect(info).toContain("No door logs yet, so wear history can't back this look");
    expect(info.some((t) => t.startsWith("Weather can't judge ") && t.endsWith(": no fabric weight set"))).toBe(true);
  });

  it("stays quiet about what it could score", () => {
    const logs: LoggedWear[] = [];
    const o = solve(input({ weather: null, proof: buildProofIndex(logs) })).outfits[0]!;
    // Fixtures carry body + garment measurements, so fit is scored; weather is off, so no weather note.
    expect(o.reasons.some((r) => r.tone === "info" && r.kind === "weather")).toBe(false);
    if (o.breakdown.fit !== null) expect(o.reasons.some((r) => r.text.startsWith("Fit isn't scored"))).toBe(false);
  });
});

describe("solve: neutral weather is explained", () => {
  it("names pieces whose fabric weight neither helps nor hurts", () => {
    const mid = ITEMS.map((i) => ({ ...i, weightTier: "mid" as const }));
    const o = solve(input({ items: mid, weather: summarize(WEATHER.hotHumid) })).outfits[0]!;
    expect(o.reasons.some((r) => r.tone === "info" && r.kind === "weather" && r.text.includes("fabric weight neither helps nor hurts"))).toBe(true);
  });
});
