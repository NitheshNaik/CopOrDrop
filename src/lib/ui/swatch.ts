/** The dominant colour of a stored palette, if any. */
export function dominantHex(colors: readonly { hex: string; role?: string }[] | null | undefined): string | null {
  if (!colors?.length) return null;
  return (colors.find((c) => c.role === "dominant") ?? colors[0])!.hex;
}
