// CIELAB outfit colour harmony: anchor/accent balance, hue relationships, light-dark contrast,
// and a small optional undertone adjustment near the face. Never a filter.
import type { PaletteColor } from "@/lib/ai/colors";
import type { ContrastLevel, Undertone } from "@/lib/profile/vocab";
import type { Slot } from "@/lib/wear/vocab";

export const NEUTRAL_CHROMA = 12;
export const MUTED_CHROMA = 25;
export const EARTH_CHROMA = 26;

export interface Lab {
  l: number;
  a: number;
  b: number;
}

export const chroma = (c: Lab) => Math.hypot(c.a, c.b);
/** Hue angle in degrees, 0–360. */
export const hue = (c: Lab) => ((Math.atan2(c.b, c.a) * 180) / Math.PI + 360) % 360;
/**
 * Neutral in menswear terms: greys/whites/blacks, plus earthy muted tones (beige, khaki, tan, camel)
 * and very dark muted tones (navy, charcoal, chocolate) that pair like neutrals.
 */
export function isNeutral(c: Lab): boolean {
  const ch = chroma(c);
  if (ch < NEUTRAL_CHROMA) return true;
  if (ch >= EARTH_CHROMA) return false;
  const h = hue(c);
  return c.l < 32 || (h >= 45 && h <= 105);
}

function hueGap(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

export interface ColorPiece {
  slot: Slot;
  name: string;
  colors: PaletteColor[];
}

export interface ColorResult {
  /** 0–1; 0.5 when there isn't enough colour data. */
  score: number;
  notes: string[];
}

const dominant = (p: ColorPiece): Lab | null => p.colors.find((c) => c.role === "dominant")?.lab ?? p.colors[0]?.lab ?? null;

const FACE_SLOTS: ReadonlySet<Slot> = new Set(["top", "layer", "drape"]);
// Small shoes, socks and hats carry little colour weight in the overall look.
const MAIN_SLOTS: ReadonlySet<Slot> = new Set(["top", "layer", "drape", "bottom"]);

export function colorHarmony(
  pieces: ColorPiece[],
  opts: { undertone?: Undertone; contrastLevel?: ContrastLevel | null } = {},
): ColorResult {
  const main = pieces.filter((p) => MAIN_SLOTS.has(p.slot)).map((p) => ({ p, lab: dominant(p) })).filter((x) => x.lab);
  if (main.length < 2) return { score: 0.5, notes: [] };

  const notes: string[] = [];
  const chromatic = main.filter((x) => !isNeutral(x.lab!));
  let score: number;

  // 1. Anchor / accent balance and hue relationships.
  if (chromatic.length === 0) {
    score = 0.8;
    notes.push("All-neutral palette: calm and easy to wear");
  } else if (chromatic.length === 1) {
    score = 0.95;
    notes.push(`Neutral anchors let ${chromatic[0]!.p.name} be the one colour accent`);
  } else {
    const hues = chromatic.map((x) => hue(x.lab!));
    let worst = 1;
    let kind = "";
    for (let i = 0; i < hues.length; i++) {
      for (let j = i + 1; j < hues.length; j++) {
        const gap = hueGap(hues[i]!, hues[j]!);
        let [s, k] =
          gap <= 30 ? [0.85, "tonal"] : gap <= 60 ? [0.75, "analogous"] : gap >= 150 ? [0.7, "complementary"] : [0.35, "clashing"];
        // Muted colours (khaki, sky, olive, dusty rose) behave much like neutrals: soften the judgement.
        const muted = Math.min(chroma(chromatic[i]!.lab!), chroma(chromatic[j]!.lab!)) < MUTED_CHROMA;
        if (muted) {
          s = s + (1 - s) * 0.5;
          if (k === "clashing") k = "muted";
        }
        if (s < worst) {
          worst = s;
          kind = k;
        }
      }
    }
    score = chromatic.length > 2 ? Math.min(worst, 0.45) : worst;
    if (chromatic.length > 2) notes.push("Three or more strong colours compete; one neutral piece would calm it");
    else if (kind === "clashing") notes.push("These two colours sit awkwardly apart on the colour wheel");
    else if (kind === "muted") notes.push("Muted colours sit together easily");
    else notes.push(`${cap(kind)} colours: ${kind === "complementary" ? "a deliberate contrast" : "they flow into each other"}`);
  }

  // 2. Light–dark contrast between top half and bottom, matched to personal contrast level.
  const top = main.find((x) => x.p.slot === "top") ?? main[0]!;
  const bottom = main.find((x) => x.p.slot === "bottom");
  if (bottom && opts.contrastLevel) {
    const dl = Math.abs(top.lab!.l - bottom.lab!.l);
    const fits =
      opts.contrastLevel === "high" ? dl >= 35 : opts.contrastLevel === "low" ? dl <= 25 : dl >= 15 && dl <= 50;
    score += fits ? 0.05 : -0.05;
    if (fits) notes.push(`Light–dark contrast suits your ${opts.contrastLevel} contrast colouring`);
  }

  // 3. Undertone near the face: a nudge of at most ±0.05. "Not sure" and neutral change nothing.
  const u = opts.undertone;
  if (u && u !== "not_sure" && u !== "neutral") {
    const face = main.filter((x) => FACE_SLOTS.has(x.p.slot) && !isNeutral(x.lab!));
    let nudge = 0;
    for (const { lab } of face) {
      const h = hue(lab!);
      const warmHue = h >= 20 && h <= 110;
      const coolHue = h >= 180 && h <= 330;
      if (u === "warm") nudge += warmHue ? 0.05 : coolHue ? -0.03 : 0;
      if (u === "cool") nudge += coolHue ? 0.05 : warmHue ? -0.03 : 0;
      if (u === "olive") nudge += warmHue && chroma(lab!) < 40 ? 0.05 : 0;
    }
    score += Math.max(-0.05, Math.min(0.05, nudge));
    if (nudge > 0) notes.push(`Colours near the face suit a ${u} undertone`);
  }

  return { score: clamp01(score), notes };
}

const clamp01 = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
