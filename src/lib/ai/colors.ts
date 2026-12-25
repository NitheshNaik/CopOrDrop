// Deterministic garment palette extraction (no AI).
// Pixels → 5-bit bins (weighted) → k-means in OKLab with farthest-point init
// → merge near-identical clusters by CIEDE2000 → CIELAB swatches with roles.
import { converter, differenceCiede2000, formatHex, type Oklab } from "culori";

export interface PaletteColor {
  role: "dominant" | "accent";
  hex: string;
  /** CIELAB (D65), rounded to 0.1. */
  lab: { l: number; a: number; b: number };
  /** Fraction of garment pixels, 0–1, rounded to 0.001. */
  share: number;
}

export interface PaletteOptions {
  k?: number;
  /** Pixels with alpha below this are background. */
  alphaThreshold?: number;
  /** Clusters closer than this (ΔE2000) are merged. */
  mergeDeltaE?: number;
  /** Minimum share for an accent. */
  minAccentShare?: number;
  maxColors?: number;
  iterations?: number;
}

const toOklab = converter("oklab");
const toLab = converter("lab65");
const deltaE = differenceCiede2000();

interface Point {
  l: number;
  a: number;
  b: number;
  w: number;
}

const round = (n: number, step: number) => Math.round(n / step) * step;
const clean = (n: number, digits: number) => Number(n.toFixed(digits));
const dist2 = (p: { l: number; a: number; b: number }, q: { l: number; a: number; b: number }) =>
  (p.l - q.l) ** 2 + (p.a - q.a) ** 2 + (p.b - q.b) ** 2;

const asOklab = (c: { l: number; a: number; b: number }): Oklab => ({ mode: "oklab", l: c.l, a: c.a, b: c.b });

/** Bin RGBA pixels into weighted OKLab points, skipping transparent ones. */
export function binPixels(rgba: Uint8Array | Uint8ClampedArray, alphaThreshold = 128): { points: Point[]; total: number } {
  const bins = new Map<number, number>();
  let total = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3]! < alphaThreshold) continue;
    const key = ((rgba[i]! >> 3) << 10) | ((rgba[i + 1]! >> 3) << 5) | (rgba[i + 2]! >> 3);
    bins.set(key, (bins.get(key) ?? 0) + 1);
    total++;
  }
  const points: Point[] = [];
  // Sorted keys make iteration order (and therefore results) deterministic.
  for (const key of [...bins.keys()].sort((x, y) => x - y)) {
    const r = (((key >> 10) & 31) * 8 + 4) / 255;
    const g = (((key >> 5) & 31) * 8 + 4) / 255;
    const b = ((key & 31) * 8 + 4) / 255;
    const ok = toOklab({ mode: "rgb", r, g, b });
    points.push({ l: ok.l, a: ok.a, b: ok.b, w: bins.get(key)! });
  }
  return { points, total };
}

function kmeans(points: Point[], k: number, iterations: number): Point[] {
  if (points.length === 0) return [];
  const totalW = points.reduce((s, p) => s + p.w, 0);
  const mean = points.reduce(
    (m, p) => ({ l: m.l + (p.l * p.w) / totalW, a: m.a + (p.a * p.w) / totalW, b: m.b + (p.b * p.w) / totalW }),
    { l: 0, a: 0, b: 0 },
  );
  // Farthest-point initialisation starting from the heaviest bin nearest the mean.
  let first = points[0]!;
  for (const p of points) if (p.w > first.w || (p.w === first.w && dist2(p, mean) < dist2(first, mean))) first = p;
  const centers: { l: number; a: number; b: number }[] = [{ l: first.l, a: first.a, b: first.b }];
  while (centers.length < Math.min(k, points.length)) {
    let best: Point | null = null;
    let bestD = -1;
    for (const p of points) {
      const d = Math.min(...centers.map((c) => dist2(p, c)));
      if (d > bestD) {
        bestD = d;
        best = p;
      }
    }
    if (!best || bestD <= 1e-9) break;
    centers.push({ l: best.l, a: best.a, b: best.b });
  }

  let assign = new Array<number>(points.length).fill(0);
  for (let it = 0; it < iterations; it++) {
    assign = points.map((p) => {
      let bi = 0;
      let bd = Infinity;
      centers.forEach((c, i) => {
        const d = dist2(p, c);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      });
      return bi;
    });
    let moved = false;
    centers.forEach((c, i) => {
      let w = 0;
      let l = 0;
      let a = 0;
      let b = 0;
      points.forEach((p, j) => {
        if (assign[j] !== i) return;
        w += p.w;
        l += p.l * p.w;
        a += p.a * p.w;
        b += p.b * p.w;
      });
      if (w === 0) return;
      const next = { l: l / w, a: a / w, b: b / w };
      if (dist2(next, c) > 1e-10) moved = true;
      centers[i] = next;
    });
    if (!moved) break;
  }
  const weights = centers.map((_, i) => points.reduce((s, p, j) => (assign[j] === i ? s + p.w : s), 0));
  return centers.map((c, i) => ({ ...c, w: weights[i]! })).filter((c) => c.w > 0);
}

export function extractPalette(rgba: Uint8Array | Uint8ClampedArray, opts: PaletteOptions = {}): PaletteColor[] {
  const { k = 6, alphaThreshold = 128, mergeDeltaE = 8, minAccentShare = 0.06, maxColors = 4, iterations = 20 } = opts;
  const { points, total } = binPixels(rgba, alphaThreshold);
  if (total < 50) return [];

  // Merge clusters that read as the same colour, heaviest first.
  const clusters = kmeans(points, k, iterations).sort((x, y) => y.w - x.w);
  const merged: Point[] = [];
  for (const c of clusters) {
    const target = merged.find((m) => deltaE(asOklab(m), asOklab(c)) < mergeDeltaE);
    if (!target) {
      merged.push({ ...c });
      continue;
    }
    const w = target.w + c.w;
    target.l = (target.l * target.w + c.l * c.w) / w;
    target.a = (target.a * target.w + c.a * c.w) / w;
    target.b = (target.b * target.w + c.b * c.w) / w;
    target.w = w;
  }
  merged.sort((x, y) => y.w - x.w);

  return merged
    .filter((c, i) => i === 0 || c.w / total >= minAccentShare)
    .slice(0, maxColors)
    .map((c, i) => {
      const lab = toLab(asOklab(c));
      return {
        role: i === 0 ? "dominant" : "accent",
        hex: formatHex(asOklab(c)),
        lab: { l: clean(round(lab.l, 0.1), 1), a: clean(round(lab.a, 0.1), 1), b: clean(round(lab.b, 0.1), 1) },
        share: clean(c.w / total, 3),
      } satisfies PaletteColor;
    });
}
