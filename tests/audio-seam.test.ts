import { describe, expect, it } from "vitest";
import { ONE_SHOT_KINDS } from "../src/audio/AudioManager";
import { SOUNDS } from "../src/audio/synth";
import { FREEZER_FULL, FREEZER_GONE, FREEZER_SPOTS, HUM_FULL, HUM_GONE, HUM_SPOTS, RAIN_FULL, RAIN_GONE, RAIN_SPOTS, falloff, spotGain } from "../src/story/audioSeam";

describe("ambient falloff", () => {
  it("is full close, silent far, and a ramp between", () => {
    expect(falloff(0, 1.5, 6)).toBe(1);
    expect(falloff(1.5, 1.5, 6)).toBe(1);
    expect(falloff(6, 1.5, 6)).toBe(0);
    expect(falloff(100, 1.5, 6)).toBe(0);
    expect(falloff(3.75, 1.5, 6)).toBeCloseTo(0.5);
  });

  it("makes the light hum audible only near a lamp", () => {
    const [x, , z] = HUM_SPOTS[0];
    expect(spotGain(HUM_SPOTS[0], x, z, HUM_FULL, HUM_GONE)).toBe(1);
    expect(spotGain(HUM_SPOTS[0], x + HUM_GONE + 1, z, HUM_FULL, HUM_GONE)).toBe(0);
  });

  it("silences freezers and rain away from their spots", () => {
    expect(spotGain(FREEZER_SPOTS[0], 0, 0, FREEZER_FULL, FREEZER_GONE)).toBe(0);
    const [rx, , rz] = RAIN_SPOTS[0];
    expect(spotGain(RAIN_SPOTS[0], rx, rz - 2, RAIN_FULL, RAIN_GONE)).toBe(1);
    expect(spotGain(RAIN_SPOTS[0], 0, 0, RAIN_FULL, RAIN_GONE)).toBe(0); // mid-shop: no rain
  });

  it("finds every lamp in the layout", () => {
    expect(HUM_SPOTS).toHaveLength(6);
    for (const s of HUM_SPOTS) expect(s).toBeDefined();
  });
});

describe("sound registry", () => {
  it("has no constant drones or tension music", () => {
    const names = Object.keys(SOUNDS);
    expect(names).not.toContain("droneLow");
    expect(names).not.toContain("droneHigh");
  });

  it("offers every sound the ghost system plays through sfx", () => {
    for (const k of ["grab", "crunch", "neckCrack", "drag", "bodyFall", "screech"]) expect(ONE_SHOT_KINDS).toContain(k);
  });

  it("has the per-ghost loops, and they loop", () => {
    for (const k of ["clerkLoop", "listenerLoop", "mannequinLoop", "heartbeat", "pant"] as const) expect(SOUNDS[k].loop).toBe(true);
  });

  it("does not list loops among the one-shots", () => {
    for (const k of ONE_SHOT_KINDS) expect(SOUNDS[k].loop).toBe(false);
  });
});
