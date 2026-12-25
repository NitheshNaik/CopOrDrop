// Reads a pasted reply from a free AI chat. The brief asks for a JSON block at the end;
// if it's missing or broken, keywords give a best guess that the user confirms.
import { z } from "zod";
import { COUNCIL_VERDICTS, type CouncilVerdict } from "./vocab";

const text = (max: number) => z.string().trim().min(1).max(max);
const list = z
  .array(z.unknown())
  .transform((xs) => xs.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean).slice(0, 6).map((x) => x.slice(0, 300)));

const verdictSchema = z
  .string()
  .transform((v) => v.trim().toLowerCase().replace(/[\s-]+/g, "_"))
  .transform((v) => (v === "tailor" || v === "alter" ? "tailor_instead" : v === "pass" || v === "drop" ? "skip" : v === "cop" ? "buy" : v))
  .pipe(z.enum(COUNCIL_VERDICTS));

export const replySchema = z.object({
  verdict: verdictSchema,
  confidence: z.coerce.number().min(0).max(100).transform(Math.round).nullable().catch(null),
  pros: list.catch([]),
  risks: list.catch([]),
  swap_suggestion: text(300).nullable().catch(null),
  notes: z
    .object({ drape: text(300).nullable().catch(null), fabric: text(300).nullable().catch(null), cultural_fit: text(300).nullable().catch(null) })
    .partial()
    .nullable()
    .catch(null),
});

export interface ParsedReply {
  method: "json" | "keywords" | "none";
  verdict: CouncilVerdict | null;
  confidence: number | null;
  pros: string[];
  risks: string[];
  swapSuggestion: string | null;
  notes: { drape?: string | null; fabric?: string | null; cultural_fit?: string | null } | null;
}

/** JSON candidates, last first: fenced ```json blocks, then any {...} that mentions "verdict". */
function jsonCandidates(raw: string): string[] {
  const out: string[] = [];
  for (const m of raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) out.push(m[1]!);
  // Balanced-brace scan for bare objects.
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== "{") continue;
    let depth = 0;
    let inStr = false;
    for (let j = i; j < raw.length; j++) {
      const c = raw[j];
      if (inStr) {
        if (c === "\\") j++;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        const chunk = raw.slice(i, j + 1);
        if (/"verdict"/i.test(chunk)) out.push(chunk);
        i = j;
        break;
      }
    }
  }
  return out.reverse();
}

const KEYWORDS: [CouncilVerdict, RegExp][] = [
  ["tailor_instead", /\b(tailor (?:your|the|an?) (?:existing|own)|alter (?:your|the) existing|tailor instead|skip (?:it )?and tailor)\b/gi],
  ["skip", /\b(skip(?: it)?|pass on (?:it|this)|don'?t buy|do not buy|not worth|drop it|i'?d pass)\b/gi],
  ["buy", /\b(buy it|go for it|worth (?:buying|it)|cop it|recommend buying|yes,? buy|definitely buy)\b/gi],
];

/** "Verdict: Skip" style lines are the strongest signal; otherwise count phrases. */
function keywordVerdict(raw: string): CouncilVerdict | null {
  const line = /verdict\s*[:\-–]\s*\**\s*(buy|skip|pass|tailor(?:[ _]instead)?|cop|drop)\b/i.exec(raw);
  if (line) {
    const v = line[1]!.toLowerCase();
    return v.startsWith("tailor") ? "tailor_instead" : v === "pass" || v === "drop" ? "skip" : v === "cop" ? "buy" : (v as CouncilVerdict);
  }
  const counts = KEYWORDS.map(([v, re]) => [v, raw.match(re)?.length ?? 0] as const).filter(([, n]) => n > 0);
  if (!counts.length) return null;
  counts.sort((a, b) => b[1] - a[1]);
  // A tie between different verdicts is too ambiguous to guess.
  if (counts.length > 1 && counts[0]![1] === counts[1]![1]) return null;
  return counts[0]![0];
}

export function parseReply(raw: string): ParsedReply {
  for (const chunk of jsonCandidates(raw)) {
    let data: unknown;
    try {
      data = JSON.parse(chunk.trim().replace(/,\s*([}\]])/g, "$1"));
    } catch {
      continue;
    }
    const r = replySchema.safeParse(data);
    if (r.success) {
      return {
        method: "json",
        verdict: r.data.verdict,
        confidence: r.data.confidence,
        pros: r.data.pros,
        risks: r.data.risks,
        swapSuggestion: r.data.swap_suggestion,
        notes: r.data.notes,
      };
    }
  }
  const verdict = keywordVerdict(raw);
  return { method: verdict ? "keywords" : "none", verdict, confidence: null, pros: [], risks: [], swapSuggestion: null, notes: null };
}
