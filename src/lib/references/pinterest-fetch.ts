// Server only: imported from API routes. Network access to Pinterest for the board link import.
import { MAX_UPLOAD_BYTES } from "@/lib/media/upload";
import { feedUrl, imageCandidates, parseBoardFeed, parseBoardLink, pinterestAllowed, type BoardPin, type BoardRef } from "./pinterest";

// A generic client name: nothing about the user goes to Pinterest.
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; CopOrDrop local wardrobe)", Accept: "*/*" };
const MAX_FEED_BYTES = 4 * 1024 * 1024;

export class PinterestError extends Error {}

/** Read a body with a byte cap, so a wrong or hostile response can't fill memory. */
async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > max) throw new PinterestError("too large");
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new PinterestError("too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** Fetch on Pinterest's own hosts only; redirects are followed by hand and re-checked. */
async function get(url: string, timeoutMs: number): Promise<Response> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    if (!pinterestAllowed(current)) throw new PinterestError("Pinterest sent the request somewhere unexpected");
    const res = await fetch(current, { headers: HEADERS, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) return res;
    current = new URL(next, current).toString();
  }
  throw new PinterestError("Too many redirects");
}

/** A pasted link → board, following a pin.it short link if needed. */
export async function resolveBoard(input: string): Promise<BoardRef> {
  let parsed = parseBoardLink(input);
  if (parsed.kind === "short") {
    let res: Response;
    try {
      res = await fetch(parsed.url, { headers: HEADERS, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(8000) });
    } catch {
      throw new PinterestError("Couldn’t reach Pinterest to open that short link");
    }
    const target = res.headers.get("location");
    if (!target) throw new PinterestError("That short link didn’t lead anywhere");
    parsed = parseBoardLink(new URL(target, parsed.url).toString());
  }
  if (parsed.kind !== "board") throw new PinterestError(parsed.kind === "error" ? parsed.message : "Paste the full board link");
  return parsed.ref;
}

export async function fetchBoard(ref: BoardRef): Promise<{ title: string; pins: BoardPin[] }> {
  let res: Response;
  try {
    res = await get(feedUrl(ref), 12000);
  } catch (e) {
    throw e instanceof PinterestError ? e : new PinterestError("Couldn’t reach Pinterest. Check the connection and try again");
  }
  if (res.status === 404) throw new PinterestError("Pinterest didn’t find that board. It may be secret, renamed or deleted");
  if (!res.ok) throw new PinterestError(`Pinterest refused the request (${res.status}). Try again later, or save the pins to a folder and drop it here`);
  let xml: string;
  try {
    xml = new TextDecoder().decode(await readCapped(res, MAX_FEED_BYTES));
  } catch {
    throw new PinterestError("The board feed was too large to read");
  }
  if (!/<rss\b|<channel\b/i.test(xml)) throw new PinterestError("Pinterest didn’t send a board feed. It may have changed how boards are shared");
  return parseBoardFeed(xml);
}

/** The largest available version of a pin image, as bytes. */
export async function fetchPinImage(imageUrl: string): Promise<Uint8Array> {
  const candidates = imageCandidates(imageUrl);
  if (!candidates.length) throw new PinterestError("Not a Pinterest image");
  for (const url of candidates) {
    try {
      const res = await get(url, 20000);
      if (!res.ok) continue;
      return await readCapped(res, MAX_UPLOAD_BYTES);
    } catch (e) {
      if (e instanceof PinterestError && e.message === "too large") throw new PinterestError("Photos must be 25 MB or smaller.");
    }
  }
  throw new PinterestError("Couldn’t download that pin’s image");
}
