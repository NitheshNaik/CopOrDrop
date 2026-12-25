// Public Pinterest boards, read through the board's RSS feed (pinterest.com/<user>/<board>.rss).
// Human-started only: the user pastes a link and confirms the list. Only the board address goes to
// Pinterest, plus image downloads from its image host. No account, no cookies, no page scraping.

export interface BoardRef {
  user: string;
  board: string;
}

export interface BoardPin {
  title: string;
  imageUrl: string;
  pinUrl: string | null;
}

const PINTEREST_HOST = /^([a-z]{2,3}\.|www\.)?pinterest\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/i;
const SHORT_HOST = /^pin\.it$/i;
export const IMAGE_HOST = "i.pinimg.com";
/** First path segments that are Pinterest pages, not usernames. */
const NOT_USERS = new Set(["pin", "search", "ideas", "today", "settings", "business", "_", "explore", "videos", "news_hub"]);

export type ParsedLink = { kind: "board"; ref: BoardRef } | { kind: "short"; url: string } | { kind: "error"; message: string };

/** Board link → user and board slug. Short pin.it links need a redirect lookup first. */
export function parseBoardLink(input: string): ParsedLink {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    return { kind: "error", message: "That doesn’t look like a link" };
  }
  if (SHORT_HOST.test(url.hostname)) return { kind: "short", url: `https://pin.it${url.pathname}` };
  if (!PINTEREST_HOST.test(url.hostname)) return { kind: "error", message: "Paste a pinterest.com board link" };
  const parts = url.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  if (parts[0] === "pin") return { kind: "error", message: "That’s a single pin. Paste the board’s link instead" };
  if (parts.length < 2 || NOT_USERS.has(parts[0]!.toLowerCase())) {
    return { kind: "error", message: parts.length === 1 ? "That’s a profile. Open one of its boards and paste that link" : "Paste a pinterest.com board link" };
  }
  const [user, board] = parts as [string, string];
  const slug = /^[\w.\-%]+$/;
  if (!slug.test(user) || !slug.test(board) || board.endsWith(".rss")) return { kind: "error", message: "Paste a pinterest.com board link" };
  return { kind: "board", ref: { user, board } };
}

export const feedUrl = (r: BoardRef) => `https://www.pinterest.com/${encodeURIComponent(r.user)}/${encodeURIComponent(r.board)}.rss`;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };
const decode = (s: string) =>
  s
    .replace(/^<!\[CDATA\[|\]\]>$/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? m),
    );
const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return m ? decode(m[1]!.trim()) : "";
};

/** Pin image URLs from an RSS feed. Thumbnails only; see `imageCandidates` for larger sizes. */
export function parseBoardFeed(xml: string): { title: string; pins: BoardPin[] } {
  const channel = xml.split(/<item\b/i)[0] ?? "";
  const pins: BoardPin[] = [];
  const seen = new Set<string>();
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const item = m[1]!;
    const description = tag(item, "description");
    const src = /<img[^>]+src=["']([^"']+)["']/i.exec(description)?.[1] ?? /<(?:media:content|enclosure)[^>]+url=["']([^"']+)["']/i.exec(item)?.[1];
    if (!src) continue;
    let image: URL;
    try {
      image = new URL(decode(src));
    } catch {
      continue;
    }
    if (image.protocol !== "https:" || image.hostname !== IMAGE_HOST || seen.has(image.pathname)) continue;
    seen.add(image.pathname);
    const link = tag(item, "link") || tag(item, "guid");
    const text = tag(item, "title") || description.replace(/<[^>]+>/g, " ");
    pins.push({ title: text.replace(/\s+/g, " ").trim(), imageUrl: image.toString(), pinUrl: /^https:\/\//.test(link) ? link : null });
  }
  return { title: tag(channel, "title"), pins };
}

/** Largest first: originals, then 736px, then the feed's own thumbnail. All on the image host. */
export function imageCandidates(imageUrl: string): string[] {
  const url = new URL(imageUrl);
  if (url.hostname !== IMAGE_HOST) return [];
  const size = /^\/(\d+x|originals)\//;
  if (!size.test(url.pathname)) return [url.toString()];
  return [...new Set(["originals", "736x"].map((s) => `https://${IMAGE_HOST}${url.pathname.replace(size, `/${s}/`)}`).concat(url.toString()))];
}

/** A label for an imported pin: its own title when short and real, else the board name and number. */
export function pinLabel(pin: BoardPin, boardTitle: string, index: number): string {
  // Pin titles often carry links or handles; a name is only the words.
  const t = pin.title
    .replace(/https?:\/\/\S+|\bpin\.it\/\S+|@\w+/gi, "")
    .replace(/\s+/g, " ")
    .replace(/[\s:,;\-–]+$/, "")
    .replace(/\s+(by|via|from|on)$/i, "")
    .trim();
  if (t && t.length <= 60 && /[a-z]{3,}/i.test(t)) return t.charAt(0).toUpperCase() + t.slice(1);
  const board = boardTitle.trim() || "Pinterest";
  return `${board.length > 60 ? board.slice(0, 60).trimEnd() : board}, pin ${index + 1}`;
}

export const pinterestAllowed = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === IMAGE_HOST || PINTEREST_HOST.test(u.hostname) || SHORT_HOST.test(u.hostname));
  } catch {
    return false;
  }
};
