import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_BYTES, checkUpload, originalPathFor, sha256Hex, sniffImage } from "./upload";

const bytes = (...b: number[]) => new Uint8Array(b);
const withAscii = (prefix: number[], text: string, pad = 4) =>
  new Uint8Array([...prefix, ...Array.from(text, (c) => c.charCodeAt(0)), ...new Array(pad).fill(0)]);

const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0);
const WEBP = withAscii([], "RIFF\0\0\0\0WEBPVP8 ");
const HEIC = withAscii([0, 0, 0, 0x18], "ftypheic");
const AVIF = withAscii([0, 0, 0, 0x18], "ftypavif");

describe("sniffImage", () => {
  it("detects JPEG, PNG and WebP from magic bytes", () => {
    expect(sniffImage(JPEG)).toEqual({ mime: "image/jpeg", ext: "jpg" });
    expect(sniffImage(PNG)).toEqual({ mime: "image/png", ext: "png" });
    expect(sniffImage(WEBP)).toEqual({ mime: "image/webp", ext: "webp" });
  });

  it("flags HEIC separately", () => {
    expect(sniffImage(HEIC)).toBe("heic");
  });

  it("returns null for anything else, including renamed files", () => {
    expect(sniffImage(new TextEncoder().encode("<svg xmlns=…>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("%PDF-1.7"))).toBeNull();
    expect(sniffImage(AVIF)).toBeNull();
    expect(sniffImage(bytes(0xff, 0xd8))).toBeNull();
  });
});

describe("checkUpload", () => {
  it("accepts supported images", () => {
    expect(checkUpload(JPEG)).toEqual({ ok: true, kind: { mime: "image/jpeg", ext: "jpg" } });
  });

  it("rejects empty files", () => {
    expect(checkUpload(new Uint8Array())).toMatchObject({ ok: false, code: "empty" });
  });

  it("rejects files over 25 MB", () => {
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    big.set(JPEG);
    expect(checkUpload(big)).toMatchObject({ ok: false, code: "too_large" });
  });

  it("accepts exactly 25 MB", () => {
    const edge = new Uint8Array(MAX_UPLOAD_BYTES);
    edge.set(JPEG);
    expect(checkUpload(edge).ok).toBe(true);
  });

  it("explains how to avoid HEIC", () => {
    const result = checkUpload(HEIC);
    expect(result).toMatchObject({ ok: false, code: "heic" });
    if (!result.ok) expect(result.message).toMatch(/Most Compatible/);
  });

  it("rejects unsupported types", () => {
    expect(checkUpload(new TextEncoder().encode("GIF89a"))).toMatchObject({ ok: false, code: "unsupported" });
  });
});

describe("hashing and naming", () => {
  it("hashes deterministically", () => {
    expect(sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("names originals by hash", () => {
    expect(originalPathFor("abc", { mime: "image/png", ext: "png" })).toBe("originals/abc.png");
  });
});
