import { describe, expect, it } from "vitest";
import { hostName, isAllowedHost } from "./host";

describe("host guard", () => {
  it("allows local names with or without a port", () => {
    for (const h of ["127.0.0.1:3000", "localhost:3000", "LOCALHOST", "[::1]:3000", "127.0.0.1", "app.localhost:3000"]) {
      expect(isAllowedHost(h), h).toBe(true);
    }
  });

  it("refuses rebinding domains and missing hosts", () => {
    for (const h of ["evil.example:3000", "127.0.0.1.evil.example", "localhost.evil.example:3000", "192.168.1.20:3000", "", null]) {
      expect(isAllowedHost(h), String(h)).toBe(false);
    }
  });

  it("allows extra names only when configured", () => {
    expect(isAllowedHost("wardrobe.lan:3000", "wardrobe.lan, other.lan")).toBe(true);
    expect(isAllowedHost("evil.lan:3000", "wardrobe.lan")).toBe(false);
  });

  it("parses host names", () => {
    expect(hostName("[::1]:3000")).toBe("[::1]");
    expect(hostName("Example.com:80")).toBe("example.com");
  });
});
