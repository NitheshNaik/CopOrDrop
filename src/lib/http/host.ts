// DNS-rebinding guard. A website can point its own domain at 127.0.0.1; the browser
// then treats requests to this app as same-origin with that site (Origin and Host both
// say evil.example), which slips past the cross-site check. Only answering requests
// addressed to a local name closes that hole for reads and writes alike.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** "127.0.0.1:3000" → "127.0.0.1"; "[::1]:3000" → "[::1]". Lower-cased. */
export function hostName(hostHeader: string): string {
  const h = hostHeader.trim().toLowerCase();
  if (h.startsWith("[")) return h.slice(0, h.indexOf("]") + 1);
  const colon = h.lastIndexOf(":");
  return colon === -1 ? h : h.slice(0, colon);
}

/** `extra` is a comma-separated list of additional host names (e.g. a LAN name). */
export function isAllowedHost(hostHeader: string | null, extra = ""): boolean {
  if (!hostHeader) return false;
  const name = hostName(hostHeader);
  if (LOCAL_HOSTS.has(name) || name.endsWith(".localhost")) return true;
  return extra
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .includes(name);
}
