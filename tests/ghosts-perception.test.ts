import { describe, expect, it } from "vitest";
import {
  clerkSees, ghostLit, hears, hearsBreathing, inCone, inView, lineOfSight, playerCanSee, segmentHitsRect, yawTo,
  type CameraPose,
} from "../src/ghosts/perception";

const wall = { minX: -1, maxX: 1, minZ: -5, maxZ: -4 };
const cam = (o: Partial<CameraPose> = {}): CameraPose => ({
  x: 0, y: 1.65, z: 0, yaw: 0, pitch: 0, vfov: (70 * Math.PI) / 180, aspect: 16 / 9, ...o,
});

describe("line of sight", () => {
  it("is blocked by a rect on the segment and clear beside it", () => {
    expect(segmentHitsRect({ x: 0, z: 0 }, { x: 0, z: -10 }, wall)).toBe(true);
    expect(lineOfSight({ x: 0, z: 0 }, { x: 0, z: -10 }, [wall])).toBe(false);
    expect(lineOfSight({ x: 3, z: 0 }, { x: 3, z: -10 }, [wall])).toBe(true);
    expect(lineOfSight({ x: 0, z: 0 }, { x: 0, z: -3 }, [wall])).toBe(true);
  });
});

describe("view cone", () => {
  it("faces -Z at yaw 0", () => {
    const o = { x: 0, z: 0 };
    expect(inCone(o, 0, 0.6, { x: 0, z: -5 })).toBe(true);
    expect(inCone(o, 0, 0.6, { x: 0, z: 5 })).toBe(false);
    expect(inCone(o, Math.PI / 2, 0.6, { x: -5, z: 0 })).toBe(true);
    expect(yawTo(o, { x: -5, z: 0 })).toBeCloseTo(Math.PI / 2);
  });
});

describe("clerk sight", () => {
  const base = { ghost: { x: 0, z: 0 }, ghostYaw: 0, playerHidden: false, blockers: [] as never[] };
  it("sees 12 m with the torch on and only 5 m with it off", () => {
    const p = { x: 0, z: -9 };
    expect(clerkSees({ ...base, player: p, torchOn: true })).toBe(true);
    expect(clerkSees({ ...base, player: p, torchOn: false })).toBe(false);
    expect(clerkSees({ ...base, player: { x: 0, z: -4 }, torchOn: false })).toBe(true);
    expect(clerkSees({ ...base, player: { x: 0, z: -13 }, torchOn: true })).toBe(false);
  });
  it("needs the cone, a clear line and a player who is not hidden", () => {
    expect(clerkSees({ ...base, player: { x: 0, z: 4 }, torchOn: true })).toBe(false);
    expect(clerkSees({ ...base, player: { x: 0, z: -8 }, torchOn: true, blockers: [wall] })).toBe(false);
    expect(clerkSees({ ...base, player: { x: 0, z: -3 }, torchOn: true, playerHidden: true })).toBe(false);
  });
});

describe("hearing", () => {
  const at = { x: 0, z: 0 };
  it("the clerk hears running only within 8 m, never footsteps", () => {
    expect(hears("clerk", at, { x: 7, z: 0 }, 10, "run")).toBe(true);
    expect(hears("clerk", at, { x: 9, z: 0 }, 10, "run")).toBe(false);
    expect(hears("clerk", at, { x: 2, z: 0 }, 3, "step")).toBe(false);
  });
  it("the listener hears anything inside its radius; the mannequin nothing", () => {
    expect(hears("listener", at, { x: 2.5, z: 0 }, 3, "step")).toBe(true);
    expect(hears("listener", at, { x: 3.5, z: 0 }, 3, "step")).toBe(false);
    expect(hears("listener", at, { x: 25, z: 0 }, 30, "roller")).toBe(true);
    expect(hears("mannequin", at, { x: 1, z: 0 }, 30, "roller")).toBe(false);
  });
  it("breathing is heard within 4 m by a hidden player who is not holding breath", () => {
    expect(hearsBreathing(at, { x: 3, z: 0 }, true, false)).toBe(true);
    expect(hearsBreathing(at, { x: 3, z: 0 }, true, true)).toBe(false);
    expect(hearsBreathing(at, { x: 5, z: 0 }, true, false)).toBe(false);
    expect(hearsBreathing(at, { x: 3, z: 0 }, false, false)).toBe(false);
  });
});

describe("can the player see a ghost", () => {
  const ghost = (z: number, x = 0) => ({ x, z });
  const see = (o: Partial<Parameters<typeof playerCanSee>[0]>) =>
    playerCanSee({ cam: cam(), ghost: ghost(-8), height: 1.9, kind: "clerk", torchOn: true, blockers: [], ...o });
  it("view frustum", () => {
    expect(inView(cam(), 0, 1.5, -5)).toBe(true);
    expect(inView(cam(), 0, 1.5, 5)).toBe(false);
    expect(inView(cam(), 20, 1.5, -5)).toBe(false);
    expect(inView(cam({ yaw: Math.PI / 2 }), -5, 1.5, 0)).toBe(true);
  });
  it("18 m with the torch, 6 m without", () => {
    expect(see({ ghost: ghost(-15) })).toBe(true);
    expect(see({ ghost: ghost(-15), torchOn: false })).toBe(false);
    expect(see({ ghost: ghost(-5), torchOn: false })).toBe(true);
    expect(see({ ghost: ghost(-20) })).toBe(false);
  });
  it("the mannequin counts as seen in the dark, a wall hides it", () => {
    expect(see({ kind: "mannequin", ghost: ghost(-12), torchOn: false })).toBe(true);
    expect(see({ kind: "mannequin", ghost: ghost(-12), blockers: [wall] })).toBe(false);
    expect(see({ kind: "mannequin", ghost: ghost(5) })).toBe(false);
  });
});

describe("the name label shows only for a lit ghost", () => {
  const lit = (o: Partial<Parameters<typeof ghostLit>[0]>) =>
    ghostLit({ cam: cam(), ghost: { x: 0, z: -8 }, height: 1.9, kind: "mannequin", torchOn: true, blockers: [], ...o });
  it("in the beam: yes", () => expect(lit({})).toBe(true));
  it("on screen but outside the beam: no", () => expect(lit({ ghost: { x: 6.5, z: -8 } })).toBe(false));
  it("torch off, far away: no (the screenshot bug)", () => expect(lit({ torchOn: false })).toBe(false));
  it("too far for the beam: no", () => expect(lit({ ghost: { x: 0, z: -17.5 } })).toBe(false));
  it("right next to you, even in the dark: yes", () => expect(lit({ torchOn: false, ghost: { x: 0.5, z: -1.8 } })).toBe(true));
  it("behind a wall: no", () => expect(lit({ blockers: [wall] })).toBe(false));
});
