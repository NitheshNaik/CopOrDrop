import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { feedUrl, imageCandidates, parseBoardFeed, parseBoardLink, pinLabel, pinterestAllowed } from "./pinterest";

const FEED = readFileSync(join(__dirname, "__fixtures__", "pinterest-board.rss"), "utf8");

describe("parseBoardLink", () => {
  it.each([
    ["https://www.pinterest.com/someone/wedding-looks/", "someone", "wedding-looks"],
    ["https://in.pinterest.com/someone/wedding-looks/?invite_code=abc", "someone", "wedding-looks"],
    ["pinterest.co.uk/someone/linen_summer", "someone", "linen_summer"],
    ["https://pinterest.com/some.one/kurta-sets/section-a/", "some.one", "kurta-sets"],
  ])("%s", (link, user, board) => expect(parseBoardLink(link)).toEqual({ kind: "board", ref: { user, board } }));

  it("hands short links on for a redirect lookup", () => {
    expect(parseBoardLink("https://pin.it/3abcDEF")).toEqual({ kind: "short", url: "https://pin.it/3abcDEF" });
  });

  it.each([
    ["https://www.pinterest.com/pin/123456/", "single pin"],
    ["https://www.pinterest.com/someone/", "profile"],
    ["https://www.pinterest.com/search/pins/?q=kurta", "board link"],
    ["https://example.com/someone/board/", "pinterest.com board link"],
    ["https://pinterest.com.evil.example/someone/board/", "pinterest.com board link"],
    ["not a link at all", "look like a link"],
  ])("rejects %s", (link, says) => {
    const r = parseBoardLink(link);
    expect(r.kind).toBe("error");
    expect(r.kind === "error" && r.message).toContain(says);
  });

  it("builds the feed address on www.pinterest.com", () => {
    expect(feedUrl({ user: "someone", board: "wedding-looks" })).toBe("https://www.pinterest.com/someone/wedding-looks.rss");
  });
});

describe("parseBoardFeed", () => {
  const { title, pins } = parseBoardFeed(FEED);

  it("reads the board title, decoding entities", () => expect(title).toBe("Wedding & festive looks"));

  it("keeps pins with a Pinterest image, once each, in feed order", () => {
    expect(pins.map((p) => p.imageUrl)).toEqual(["https://i.pinimg.com/236x/aa/bb/cc/aabbcc0011.jpg", "https://i.pinimg.com/236x/dd/ee/ff/ddeeff0022.png"]);
  });

  it("reads escaped and CDATA descriptions, and keeps pin links", () => {
    expect(pins[0]).toMatchObject({ title: "Ivory chikankari kurta with a mint dupatta", pinUrl: "https://www.pinterest.com/pin/111111111111111111/" });
    expect(pins[1]!.title).toBe("");
  });

  it("returns nothing for a page that isn't a feed", () => expect(parseBoardFeed("<html><body>Log in</body></html>").pins).toEqual([]));
});

describe("imageCandidates", () => {
  it("tries the original, then 736px, then the thumbnail", () => {
    expect(imageCandidates("https://i.pinimg.com/236x/aa/bb/cc/x.jpg")).toEqual([
      "https://i.pinimg.com/originals/aa/bb/cc/x.jpg",
      "https://i.pinimg.com/736x/aa/bb/cc/x.jpg",
      "https://i.pinimg.com/236x/aa/bb/cc/x.jpg",
    ]);
  });
  it("refuses other hosts", () => expect(imageCandidates("https://example.com/236x/x.jpg")).toEqual([]));
});

describe("pinLabel", () => {
  it("uses a short real title", () => expect(pinLabel({ title: "rust kurta, white pyjama", imageUrl: "", pinUrl: null }, "Board", 0)).toBe("Rust kurta, white pyjama"));
  it("drops links and handles from a title", () => {
    expect(pinLabel({ title: "Learn more about our recent updates: https://pin.it/3eZQ4dx", imageUrl: "", pinUrl: null }, "B", 0)).toBe("Learn more about our recent updates");
    expect(pinLabel({ title: "Linen co-ord by @someone", imageUrl: "", pinUrl: null }, "B", 0)).toBe("Linen co-ord");
  });
  it("falls back to the board and number", () => {
    expect(pinLabel({ title: "", imageUrl: "", pinUrl: null }, "Wedding looks", 1)).toBe("Wedding looks, pin 2");
    expect(pinLabel({ title: "x".repeat(200), imageUrl: "", pinUrl: null }, "Wedding looks", 0)).toBe("Wedding looks, pin 1");
  });
});

describe("pinterestAllowed", () => {
  it.each([
    ["https://i.pinimg.com/originals/a.jpg", true],
    ["https://www.pinterest.com/a/b.rss", true],
    ["https://in.pinterest.com/a/b/", true],
    ["http://i.pinimg.com/a.jpg", false],
    ["https://i.pinimg.com.evil.example/a.jpg", false],
    ["https://127.0.0.1/a", false],
  ])("%s → %s", (url, ok) => expect(pinterestAllowed(url)).toBe(ok));
});
