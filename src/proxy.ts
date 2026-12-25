import { NextResponse, type NextRequest } from "next/server";
import { isAllowedHost } from "@/lib/http/host";

/**
 * Answer only requests addressed to this computer (see lib/http/host.ts: DNS rebinding).
 * Set ALLOWED_HOSTS=name1,name2 to reach the app under another name, e.g. on your LAN.
 */
export function proxy(request: NextRequest) {
  if (isAllowedHost(request.headers.get("host"), process.env.ALLOWED_HOSTS ?? "")) return NextResponse.next();
  return new NextResponse("This app only answers on localhost / 127.0.0.1.", { status: 421, headers: { "Content-Type": "text/plain" } });
}
