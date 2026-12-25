export const DISMISS_REASONS = ["own_similar", "not_my_style"] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];

export const DISMISS_REASON_LABELS: Record<DismissReason, string> = {
  own_similar: "I already own something like it",
  not_my_style: "Not my style",
};
