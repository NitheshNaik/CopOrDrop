export const COUNCIL_PROVIDERS = ["claude", "gemini", "chatgpt"] as const;
export type CouncilProvider = (typeof COUNCIL_PROVIDERS)[number];
export const PROVIDER_LABELS: Record<CouncilProvider, string> = { claude: "Claude", gemini: "Gemini", chatgpt: "ChatGPT" };

export const COUNCIL_VERDICTS = ["buy", "skip", "tailor_instead"] as const;
export type CouncilVerdict = (typeof COUNCIL_VERDICTS)[number];
export const VERDICT_LABELS: Record<CouncilVerdict, string> = { buy: "Buy", skip: "Skip", tailor_instead: "Tailor something you own instead" };

export const MAX_REPLY_CHARS = 20_000;
