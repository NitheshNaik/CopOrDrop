import { describe, expect, it } from "vitest";
import replies from "./__fixtures__/replies.json";
import { mergeReviews, sharedPoints, similarity, type ReviewForMerge } from "./merge";
import { parseReply } from "./parse";

describe("parsing pasted replies", () => {
  it("reads a fenced JSON block", () => {
    const r = parseReply(replies.jsonFenced);
    expect(r).toMatchObject({ method: "json", verdict: "buy", confidence: 80, swapSuggestion: null });
    expect(r.pros).toHaveLength(2);
    expect(r.notes?.cultural_fit).toContain("Nehru");
  });

  it("reads a bare object with a trailing comma and string numbers", () => {
    expect(parseReply(replies.jsonBare)).toMatchObject({ method: "json", verdict: "skip", confidence: 65, swapSuggestion: "Look for olive instead" });
  });

  it("normalises verdict aliases and drops bad values instead of failing", () => {
    const r = parseReply(replies.jsonAliases);
    expect(r).toMatchObject({ method: "json", verdict: "tailor_instead", confidence: null, pros: [] });
    expect(r.risks).toEqual(["Creasing linen"]);
  });

  it("falls back to keywords, verdict lines first", () => {
    expect(parseReply(replies.keywordsVerdictLine)).toMatchObject({ method: "keywords", verdict: "skip" });
    expect(parseReply(replies.keywordsPhrases)).toMatchObject({ method: "keywords", verdict: "buy" });
    expect(parseReply(replies.brokenJson)).toMatchObject({ method: "keywords", verdict: "buy" });
  });

  it("refuses to guess when it's ambiguous or absent", () => {
    expect(parseReply(replies.keywordsTie)).toMatchObject({ method: "none", verdict: null });
    expect(parseReply(replies.nothing)).toMatchObject({ method: "none", verdict: null });
  });
});

const review = (id: string, provider: ReviewForMerge["provider"], verdict: ReviewForMerge["verdict"], over: Partial<ReviewForMerge> = {}): ReviewForMerge => ({
  id,
  provider,
  verdict,
  confidence: null,
  pros: [],
  risks: [],
  swapSuggestion: null,
  ...over,
});

describe("merging verdicts", () => {
  it("unanimous: full agreement, no dissent", () => {
    const m = mergeReviews([review("a", "claude", "buy"), review("b", "gemini", "buy"), review("c", "chatgpt", "buy")]);
    expect(m).toMatchObject({ consensus: "buy", agreement: 1, dissent: [], counted: 3 });
  });

  it("2–1 split: majority wins and the dissenter is named", () => {
    const m = mergeReviews([review("a", "claude", "buy"), review("b", "gemini", "skip"), review("c", "chatgpt", "buy")]);
    expect(m.consensus).toBe("buy");
    expect(m.agreement).toBe(0.67);
    expect(m.dissent).toEqual([{ provider: "gemini", verdict: "skip" }]);
    expect(m.tally.buy).toEqual(["claude", "chatgpt"]);
  });

  it("all different, or 1–1: split, no consensus", () => {
    expect(mergeReviews([review("a", "claude", "buy"), review("b", "gemini", "skip"), review("c", "chatgpt", "tailor_instead")]).consensus).toBe("split");
    expect(mergeReviews([review("a", "claude", "buy"), review("b", "gemini", "skip")]).consensus).toBe("split");
  });

  it("unconfirmed replies wait and don't count", () => {
    const m = mergeReviews([review("a", "claude", "skip"), review("b", "gemini", null), review("c", "chatgpt", "skip")]);
    expect(m).toMatchObject({ consensus: "skip", counted: 2, waiting: ["gemini"], agreement: 1 });
  });

  it("best of 3 is on the consensus side, then most confident, then most specific", () => {
    const m = mergeReviews([
      review("a", "claude", "buy", { confidence: 70 }),
      review("b", "gemini", "skip", { confidence: 95 }),
      review("c", "chatgpt", "buy", { confidence: 70, pros: ["x", "y"], risks: ["z"] }),
    ]);
    expect(m.bestOf).toBe("c");
  });

  it("finds risks raised by two or more models even when worded differently", () => {
    expect(similarity("Linen creases quickly", "Linen wrinkles and creases a lot")).toBeGreaterThan(0.3);
    const shared = sharedPoints([
      { provider: "claude", texts: ["Linen creases quickly"] },
      { provider: "gemini", texts: ["Linen creases a lot", "Too similar to your chinos"] },
      { provider: "chatgpt", texts: ["Pricey for the quality"] },
    ]);
    expect(shared).toEqual([{ text: "Linen creases a lot", providers: ["claude", "gemini"] }]);
  });

  it("the council can't override hard fit and duplicate checks", () => {
    const guard = { easeScore: 20, tightDims: ["chest"], duplicateOf: "Navy tee", outfitDelta: 0, finishes: 0 };
    const m = mergeReviews([review("a", "claude", "buy"), review("b", "gemini", "buy")], guard);
    expect(m.guardrails).toHaveLength(3);
    expect(m.guardrails[0]).toContain("too tight (chest)");
    expect(mergeReviews([review("a", "claude", "skip")], guard).guardrails).toEqual([]);
  });

  it("is deterministic", () => {
    const rs = [review("a", "claude", "buy", { risks: ["Creases"] }), review("b", "gemini", "skip", { risks: ["Creases easily"] })];
    expect(mergeReviews(rs)).toEqual(mergeReviews(rs));
  });
});
