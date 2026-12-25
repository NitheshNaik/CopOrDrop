import { describe, expect, it } from "vitest";
import { byName, WEATHER } from "./__fixtures__/fixtures";
import { band, itemWeatherScore, localDate, rainSensitiveShoe, summarize } from "./weather";

describe("summarize", () => {
  it("splits day and evening feels-like and takes the peak rain chance", () => {
    expect(summarize(WEATHER.coolEvening)).toEqual({
      dayFeelsC: 24,
      eveningFeelsC: 15,
      dayToEveningDelta: 9,
      humidity: 50,
      precipProb: 5,
    });
    expect(summarize({ ...WEATHER.monsoon, hours: [] })).toBeNull();
  });

  it("only uses today's hours, in the forecast's own timezone", () => {
    // Fixture hours are 2026-07-15 in Asia/Kolkata (UTC+5:30).
    expect(summarize(WEATHER.monsoon, new Date("2026-07-15T06:00:00Z"))).toEqual(summarize(WEATHER.monsoon));
    // 2026-07-15 20:00 UTC is already the 16th in India: yesterday's forecast must not be used.
    expect(summarize(WEATHER.monsoon, new Date("2026-07-15T20:00:00Z"))).toBeNull();
    expect(summarize(WEATHER.monsoon, new Date("2026-07-16T12:00:00Z"))).toBeNull();
  });

  it("falls back to UTC for an unknown timezone", () => {
    expect(localDate(new Date("2026-07-15T23:30:00Z"), "Not/AZone")).toBe("2026-07-15");
    expect(localDate(new Date("2026-07-15T23:30:00Z"), "Asia/Kolkata")).toBe("2026-07-16");
  });

  it("bands temperatures", () => {
    expect([38, 30, 20, 12, 5].map(band)).toEqual(["hot", "warm", "mild", "cool", "cold"]);
  });
});

describe("monsoon footwear", () => {
  const w = summarize(WEATHER.monsoon)!;

  it("detects rain-sensitive shoes from type and material", () => {
    expect(rainSensitiveShoe(byName("Tan suede loafers"))).toBe(true);
    expect(rainSensitiveShoe(byName("Gold embroidered juttis"))).toBe(true);
    expect(rainSensitiveShoe(byName("Tan kolhapuris"))).toBe(true);
    expect(rainSensitiveShoe(byName("Black oxfords"))).toBe(true);
    expect(rainSensitiveShoe(byName("Rubber floaters"))).toBe(false);
    expect(rainSensitiveShoe(byName("White canvas sneakers"))).toBe(false);
    expect(rainSensitiveShoe(byName("Navy tee"))).toBe(false);
  });

  it("penalises suede and juttis, favours rubber sandals", () => {
    expect(itemWeatherScore(byName("Tan suede loafers"), w).score).toBeLessThan(-0.5);
    expect(itemWeatherScore(byName("Gold embroidered juttis"), w).score).toBeLessThan(-0.5);
    const floaters = itemWeatherScore(byName("Rubber floaters"), w);
    expect(floaters.score).toBeGreaterThan(0);
    expect(floaters.notes[0]!.text).toContain("dry quickly");
  });

  it("does not penalise anything for rain on a dry day", () => {
    expect(itemWeatherScore(byName("Tan suede loafers"), summarize(WEATHER.coolEvening)!).score).toBe(0);
  });
});

describe("layers and fabric weight", () => {
  it("suggests a removable layer when the evening cools", () => {
    const r = itemWeatherScore(byName("Olive overshirt"), summarize(WEATHER.coolEvening)!);
    expect(r.score).toBeGreaterThan(0);
    expect(r.notes[0]!.text).toContain("9° cooler");
  });

  it("penalises layers and heavy fabric in heat, rewards light fabric in humid heat", () => {
    const hot = summarize(WEATHER.hotHumid)!;
    expect(itemWeatherScore(byName("Olive overshirt"), hot).score).toBeLessThan(0);
    expect(itemWeatherScore(byName("Indigo jeans"), hot).score).toBeLessThan(0);
    expect(itemWeatherScore(byName("Sky linen shirt"), hot).score).toBeGreaterThan(0);
  });

  it("penalises shorts and light fabric in the cold", () => {
    const cold = summarize(WEATHER.cold)!;
    expect(itemWeatherScore(byName("Navy shorts"), cold).score).toBeLessThan(-0.5);
  });
});
