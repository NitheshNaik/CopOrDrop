import { describe, expect, it } from "vitest";
import { crossSiteRejection, tooLarge } from "./guard";

const req = (headers: Record<string, string>) => new Request("http://127.0.0.1:3000/api/items", { method: "POST", headers });

describe("crossSiteRejection", () => {
  it("allows same-origin and header-less (CLI) requests", () => {
    expect(crossSiteRejection(req({ host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", "sec-fetch-site": "same-origin" }))).toBeNull();
    expect(crossSiteRejection(req({ host: "127.0.0.1:3000" }))).toBeNull();
  });

  it("blocks other sites", () => {
    expect(crossSiteRejection(req({ host: "127.0.0.1:3000", "sec-fetch-site": "cross-site" }))?.status).toBe(403);
    expect(crossSiteRejection(req({ host: "127.0.0.1:3000", origin: "https://evil.example" }))?.status).toBe(403);
    expect(crossSiteRejection(req({ host: "127.0.0.1:3000", origin: "null" }))?.status).toBe(403);
  });
});

describe("tooLarge", () => {
  it("rejects declared bodies over the limit", () => {
    expect(tooLarge(req({ "content-length": "11" }), 10, "too big")?.status).toBe(413);
    expect(tooLarge(req({ "content-length": "10" }), 10, "too big")).toBeNull();
  });
});
