import { describe, expect, it } from "vitest";
import { FEATURE_COUNT, FEATURES } from "./style-features";
import { emptyModel, explainTaste, fitTaste, HARMONY_FEATURES, tasteReason, tasteScore, tasteStrength, type Swipe } from "./taste";

const idx = (k: string) => FEATURES.findIndex((f) => f.key === k);
const vec = (over: Record<string, number>) => {
  const v = Array(FEATURE_COUNT).fill(0.5);
  for (const [k, x] of Object.entries(over)) v[idx(k)] = x;
  return v;
};

/** Someone who always picks the more neutral, less contrasty look. */
function neutralFan(n: number): Swipe[] {
  return Array.from({ length: n }, (_, i) => {
    const a = vec({ neutral_share: 0.9, contrast: 0.2, formality: (i % 3) / 3 });
    const b = vec({ neutral_share: 0.3, contrast: 0.7, formality: ((i + 1) % 3) / 3 });
    return { winner: a, loser: b };
  });
}

describe("taste model", () => {
  it("learns the direction of preference", () => {
    const m = fitTaste(neutralFan(20));
    expect(m.weights[idx("neutral_share")]).toBeGreaterThan(0.5);
    expect(m.weights[idx("contrast")]).toBeLessThan(-0.5);
    expect(tasteScore(m, vec({ neutral_share: 0.9, contrast: 0.2 }))).toBeGreaterThan(0.6);
    expect(tasteScore(m, vec({ neutral_share: 0.2, contrast: 0.8 }))).toBeLessThan(0.4);
  });

  it("each swipe nudges the weights further the same way", () => {
    const few = fitTaste(neutralFan(3)).weights[idx("neutral_share")]!;
    const more = fitTaste(neutralFan(15)).weights[idx("neutral_share")]!;
    expect(more).toBeGreaterThan(few);
    const flipped = fitTaste(neutralFan(6).map((s) => ({ winner: s.loser, loser: s.winner })));
    expect(flipped.weights[idx("neutral_share")]).toBeLessThan(0);
  });

  it("is deterministic and neutral with no data", () => {
    expect(fitTaste(neutralFan(12))).toEqual(fitTaste(neutralFan(12)));
    expect(fitTaste([])).toEqual(emptyModel());
    expect(tasteScore(emptyModel(), vec({ neutral_share: 1 }))).toBe(0.5);
  });

  it("ignores swipes from another feature version (wrong length)", () => {
    const m = fitTaste([{ winner: [1, 0], loser: [0, 1] }, ...neutralFan(4)]);
    expect(m.count).toBe(4);
  });

  it("fades in: nothing before 10 swipes, full at 40", () => {
    expect([0, 9, 10, 25, 40, 100].map(tasteStrength)).toEqual([0, 0, 0, 0.5, 1, 1]);
  });

  it("explains the strongest preferences in words", () => {
    const traits = explainTaste(fitTaste(neutralFan(20)));
    expect(traits.map((t) => t.text)).toEqual(expect.arrayContaining(["mostly neutral palettes", "soft, low contrast"]));
  });
});

describe("taste reason for one look", () => {
  it("names the preference that drove this look's score", () => {
    const m = fitTaste(neutralFan(20));
    expect(tasteReason(m, vec({ neutral_share: 1, contrast: 0.5 }))).toEqual({ tone: "plus", text: "Matches your taste for mostly neutral palettes" });
    expect(tasteReason(m, vec({ neutral_share: 0.5, contrast: 1 }))).toEqual({ tone: "minus", text: "You usually pick soft, low contrast" });
    expect(tasteReason(emptyModel(), vec({}))).toBeNull();
  });
});

describe("no double counting with colour harmony", () => {
  it("never learns the hue-relationship features the colour score already judges", () => {
    const idx = FEATURES.map((f, i) => [f.key, i] as const).filter(([k]) => HARMONY_FEATURES.has(k)).map(([, i]) => i);
    expect(idx.length).toBe(3);
    // Every swipe picks the tonal look: the model still learns nothing from it.
    const tonalWins = Array.from({ length: 30 }, () => {
      const winner = FEATURES.map(() => 0.5);
      const loser = FEATURES.map(() => 0.5);
      for (const i of idx) {
        winner[i] = 1;
        loser[i] = 0;
      }
      return { winner, loser };
    });
    const m = fitTaste(tonalWins);
    for (const i of idx) expect(m.weights[i]).toBe(0);
    expect(explainTaste(m)).toEqual([]);
  });
});
