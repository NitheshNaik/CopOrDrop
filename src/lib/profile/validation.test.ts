import { describe, expect, it } from "vitest";
import { profileSchema } from "./validation";

const empty = {
  height_cm: null, chest_cm: null, waist_cm: null, hip_seat_cm: null, shoulder_width_cm: null,
  inseam_cm: null, neck_cm: null, arm_length_cm: null, hairstyle: null, facial_hair: null,
  skin_undertone: "not_sure", contrast_level: null, fit_preference: "relaxed", home_city: null, home_lat: null, home_lon: null,
};

describe("profileSchema", () => {
  it("accepts a partial profile", () => {
    expect(profileSchema.safeParse(empty).success).toBe(true);
    expect(profileSchema.safeParse({ ...empty, height_cm: 175, chest_cm: 98 }).success).toBe(true);
  });

  it("rejects implausible measurements (likely inches typed as cm, or typos)", () => {
    expect(profileSchema.safeParse({ ...empty, height_cm: 69 }).success).toBe(false);
    expect(profileSchema.safeParse({ ...empty, chest_cm: 980 }).success).toBe(false);
  });

  it("requires latitude and longitude together", () => {
    expect(profileSchema.safeParse({ ...empty, home_lat: 18.52 }).success).toBe(false);
    expect(profileSchema.safeParse({ ...empty, home_lat: 18.52, home_lon: 73.86, home_city: "Pune" }).success).toBe(true);
  });
});
