import type { CSSProperties } from "react";

const HEX = /^#[0-9a-f]{6}$/i;

/** How much of the garment's own colour tints its tile, like a fabric swatch card. */
export const SWATCH_MIX = 14;

/**
 * Tile background tinted toward a garment's dominant colour. The clothes carry the colour;
 * the ground around them stays the cabinet. Mixes into the --well step, one lighter than the ground,
 * so dark garments still read.
 */
export function swatchStyle(hex: string | null | undefined): CSSProperties | undefined {
  if (!hex || !HEX.test(hex)) return undefined;
  return { backgroundColor: `color-mix(in oklch, ${hex} ${SWATCH_MIX}%, var(--well))` };
}

/** The dominant colour of a stored palette, if any. */
export function dominantHex(colors: readonly { hex: string; role?: string }[] | null | undefined): string | null {
  if (!colors?.length) return null;
  return (colors.find((c) => c.role === "dominant") ?? colors[0])!.hex;
}
