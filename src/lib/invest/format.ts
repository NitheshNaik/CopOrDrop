const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** "₹2,499" */
export const formatInr = (n: number) => inr.format(n);

/** "₹1,500–3,000" */
export function formatInrRange([min, max]: [number, number]): string {
  if (min === max) return inr.format(min);
  return `${inr.format(min)}–${inr.format(max).replace(/^₹\s?/, "")}`;
}

export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
