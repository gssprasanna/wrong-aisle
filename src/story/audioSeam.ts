/**
 * Where the small ambient sounds can be heard. Pure maths, so it is testable in Node.
 * Silence is the base of the game: each sound is only audible close to its source.
 */
import { BACK_EXIT, CEILING_LIGHTS, FREEZER_WALL, FRONT_SHUTTER, type Vec3 } from "../mall/layout";

/** 1 within `full` metres, 0 beyond `gone`, a straight ramp between. */
export function falloff(distance: number, full: number, gone: number): number {
  return Math.min(1, Math.max(0, (gone - distance) / (gone - full)));
}

/** Flat (floor plane) distance, in metres. */
export function flat(x: number, z: number, p: { x: number; z: number }): number {
  return Math.hypot(x - p.x, z - p.z);
}

/** A few ceiling lamps hum, not all 28: the desk, and one in each of three aisles. */
export const HUM_SPOTS: readonly Vec3[] = [
  CEILING_LIGHTS.find((p) => p[0] === 0 && p[2] === 12)!,
  CEILING_LIGHTS.find((p) => p[0] === -6 && p[2] === 6)!,
  CEILING_LIGHTS.find((p) => p[0] === 6 && p[2] === 6)!,
  CEILING_LIGHTS.find((p) => p[0] === 0 && p[2] === 0)!,
  CEILING_LIGHTS.find((p) => p[0] === -12 && p[2] === 0)!,
  CEILING_LIGHTS.find((p) => p[0] === 12 && p[2] === 0)!,
];
export const HUM_FULL = 1.5;
export const HUM_GONE = 6;

/** Freezer compressors along the west wall. */
export const FREEZER_SPOTS: readonly Vec3[] = [-4, 0, 4].map((z) => [FREEZER_WALL.x1, 1.2, z] as Vec3);
export const FREEZER_FULL = 1.2;
export const FREEZER_GONE = 5;

/** Rain on the metal front shutter and on the loading bay roller door and yard. */
export const RAIN_SPOTS: readonly Vec3[] = [
  [(FRONT_SHUTTER.rect.x0 + FRONT_SHUTTER.rect.x1) / 2, 2, FRONT_SHUTTER.rect.z0 - 0.2],
  [(BACK_EXIT.rect.x0 + BACK_EXIT.rect.x1) / 2, 2, BACK_EXIT.rect.z1 + 0.4],
];
export const RAIN_FULL = 3;
export const RAIN_GONE = 11;

/** Gain 0..1 of one spot for a listener standing at (x, z). */
export function spotGain(spot: Vec3, x: number, z: number, full: number, gone: number): number {
  return falloff(flat(x, z, { x: spot[0], z: spot[2] }), full, gone);
}
