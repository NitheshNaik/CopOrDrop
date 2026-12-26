export const MAX_LINK_LENGTH = 2048;
export const LINK_ERROR = "Paste the full product link, e.g. https://www.myntra.com/…";

/** A web link as pasted ("www.shop.com/x" works too). Null when it isn't one: only http(s) is ever stored. */
export function normalizeProductLink(text: string): string | null {
  const t = text.trim();
  if (!t || t.length > MAX_LINK_LENGTH || /\s/.test(t)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (!url.hostname.includes(".") || url.username || url.password || url.href.length > MAX_LINK_LENGTH) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Shop name for the link text: "myntra.com". */
export function linkHost(url: string): string {
  return new URL(url).hostname.replace(/^(www|m)\./, "");
}
