import { describe, expect, it } from "vitest";
import { pushOut, resolveCircle, type Rect } from "../src/world/collision";

const box: Rect = { minX: 0, maxX: 2, minZ: 0, maxZ: 2 };
const R = 0.3;

describe("pushOut", () => {
  it("leaves a circle alone when it does not touch the box", () => {
    const p = { x: -1, z: 1 };
    expect(pushOut(p, R, box)).toBe(p);
  });

  it("pushes a circle out of a side", () => {
    const out = pushOut({ x: -0.1, z: 1 }, R, box);
    expect(out.x).toBeCloseTo(-R);
    expect(out.z).toBeCloseTo(1);
  });

  it("pushes a circle out of a corner along the diagonal", () => {
    const out = pushOut({ x: -0.1, z: -0.1 }, R, box);
    expect(Math.hypot(out.x, out.z)).toBeCloseTo(R);
    expect(out.x).toBeCloseTo(out.z);
  });

  it("moves a centre that is inside the box out through the nearest side", () => {
    const out = pushOut({ x: 1.9, z: 1 }, R, box);
    expect(out.x).toBeCloseTo(2 + R);
    expect(out.z).toBe(1);
  });
});

describe("resolveCircle", () => {
  it("keeps the player in a corridor between two walls", () => {
    const left: Rect = { minX: -2, maxX: -1.25, minZ: -10, maxZ: 0 };
    const right: Rect = { minX: 1.25, maxX: 2, minZ: -10, maxZ: 0 };
    const out = resolveCircle({ x: 1.2, z: -5 }, R, [left, right]);
    expect(out.x).toBeCloseTo(1.25 - R);
  });

  it("settles in an inside corner without passing through either wall", () => {
    const wallA: Rect = { minX: 1, maxX: 2, minZ: -5, maxZ: 5 };
    const wallB: Rect = { minX: -5, maxX: 2, minZ: 1, maxZ: 2 };
    const out = resolveCircle({ x: 0.9, z: 0.9 }, R, [wallA, wallB]);
    expect(out.x).toBeLessThanOrEqual(1 - R + 1e-9);
    expect(out.z).toBeLessThanOrEqual(1 - R + 1e-9);
  });
});
