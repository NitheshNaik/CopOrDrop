/**
 * Reject cross-site writes. The app has no login and listens on localhost,
 * so any website open in the browser could otherwise POST to it.
 */
export function crossSiteRejection(req: Request): Response | null {
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return Response.json({ error: "Cross-site request blocked" }, { status: 403 });
  }
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("host");
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    if (!host || originHost !== host) {
      return Response.json({ error: "Cross-site request blocked" }, { status: 403 });
    }
  }
  return null;
}

/** Reject bodies above a byte limit using Content-Length before reading them. */
export function tooLarge(req: Request, maxBytes: number, message: string): Response | null {
  const length = Number(req.headers.get("content-length") ?? "0");
  return length > maxBytes ? Response.json({ error: message }, { status: 413 }) : null;
}

export const noStore = { "Cache-Control": "no-store" } as const;
