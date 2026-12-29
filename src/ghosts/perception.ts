/** Pure senses: sight lines, view cones, hearing, and "can the player see this ghost". No Three, no DOM. */
import type { GhostKind } from "../mall/layout";
import type { NoiseKind } from "../game/contracts";
import type { Rect } from "../world/collision";

export interface P2 {
  x: number;
  z: number;
}

/** Yaw 0 faces -Z, 90 faces -X (same as the layout file and the camera). Returns the unit direction. */
export function yawDir(yaw: number): P2 {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

export function yawTo(from: P2, to: P2): number {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

export function angleDiff(a: number, b: number): number {
  const d = a - b;
  return Math.atan2(Math.sin(d), Math.cos(d));
}

/** Does the segment a→b touch the rectangle? (slab test) */
export function segmentHitsRect(a: P2, b: P2, r: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const axes: [number, number, number, number][] = [
    [dx, a.x, r.minX, r.maxX],
    [dz, a.z, r.minZ, r.maxZ],
  ];
  for (const [d, o, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return false;
    } else {
      let ta = (lo - o) / d;
      let tb = (hi - o) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
  }
  return true;
}

export function lineOfSight(a: P2, b: P2, blockers: readonly Rect[]): boolean {
  for (const r of blockers) if (segmentHitsRect(a, b, r)) return false;
  return true;
}

/** Is `target` inside the cone in front of `from` (facing `yaw`, `halfAngle` radians each side)? */
export function inCone(from: P2, yaw: number, halfAngle: number, target: P2): boolean {
  if (Math.hypot(target.x - from.x, target.z - from.z) < 0.05) return true;
  return Math.abs(angleDiff(yawTo(from, target), yaw)) <= halfAngle;
}

// ---------------------------------------------------------------- sight of the player

export const CLERK_CONE = (70 * Math.PI) / 180 / 2; // 70° wide
export const CLERK_SIGHT_TORCH = 12;
export const CLERK_SIGHT_DARK = 5;

export interface SightInput {
  ghost: P2;
  ghostYaw: number;
  player: P2;
  playerHidden: boolean;
  torchOn: boolean;
  blockers: readonly Rect[];
}

/** The clerk sees the player: 70° cone, 12 m with the torch on, 5 m with it off, line of sight clear. */
export function clerkSees(s: SightInput): boolean {
  if (s.playerHidden) return false;
  const range = s.torchOn ? CLERK_SIGHT_TORCH : CLERK_SIGHT_DARK;
  const d = Math.hypot(s.player.x - s.ghost.x, s.player.z - s.ghost.z);
  if (d > range) return false;
  if (!inCone(s.ghost, s.ghostYaw, CLERK_CONE, s.player)) return false;
  return lineOfSight(s.ghost, s.player, s.blockers);
}

// ---------------------------------------------------------------- hearing

/** Per ghost: which noises it reacts to and the furthest it can hear them (metres). */
export const HEARING: Record<GhostKind, { kinds: readonly NoiseKind[] | "all"; maxRange: number }> = {
  clerk: { kinds: ["run", "pant", "gasp", "door"], maxRange: 8 },
  listener: { kinds: "all", maxRange: Infinity },
  mannequin: { kinds: [], maxRange: 0 },
};

/** Does a ghost of this kind at `at` hear a noise made at `src` with `radius`? */
export function hears(kind: GhostKind, at: P2, src: P2, radius: number, noise: NoiseKind): boolean {
  const h = HEARING[kind];
  if (h.kinds !== "all" && !h.kinds.includes(noise)) return false;
  return Math.hypot(src.x - at.x, src.z - at.z) <= Math.min(radius, h.maxRange);
}

/** Hidden player breathing: a ghost within 4 m of a hidden player who is not holding breath hears it. */
export const BREATH_HEARD_RANGE = 4;
export function hearsBreathing(ghost: P2, player: P2, hidden: boolean, holding: boolean): boolean {
  return hidden && !holding && Math.hypot(ghost.x - player.x, ghost.z - player.z) <= BREATH_HEARD_RANGE;
}

// ---------------------------------------------------------------- can the player see the ghost

export interface CameraPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** Vertical field of view in radians. */
  vfov: number;
  aspect: number;
}

/** Is the world point inside the camera's view (ignores walls)? */
export function inView(cam: CameraPose, px: number, py: number, pz: number): boolean {
  const cp = Math.cos(cam.pitch);
  const fwd = [-Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), -Math.cos(cam.yaw) * cp];
  const right = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)];
  const up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  // right × fwd points down for a right-handed camera; flip so `up` has +y.
  if (up[1] < 0) for (let i = 0; i < 3; i++) up[i] = -up[i];
  const d = [px - cam.x, py - cam.y, pz - cam.z];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const depth = dot(d, fwd);
  if (depth < 0.05) return false;
  const ty = Math.tan(cam.vfov / 2);
  return Math.abs(dot(d, right)) / depth <= ty * cam.aspect && Math.abs(dot(d, up)) / depth <= ty;
}

export const SEE_RANGE_TORCH = 18;
export const SEE_RANGE_DARK = 6;
export const SEE_RANGE_MANNEQUIN = 18;

export interface SeeGhostInput {
  cam: CameraPose;
  ghost: P2;
  /** Ghost height, metres (the head is tested as well as the body). */
  height: number;
  kind: GhostKind;
  torchOn: boolean;
  blockers: readonly Rect[];
}

/**
 * Can the player see this ghost? In the frustum (head or body), line of sight clear, and near enough:
 * 18 m with the torch, 6 m without (the dark hides them). The mannequin's white plastic catches any light.
 */
export function playerCanSee(s: SeeGhostInput): boolean {
  const d = Math.hypot(s.ghost.x - s.cam.x, s.ghost.z - s.cam.z);
  const range = s.kind === "mannequin" ? SEE_RANGE_MANNEQUIN : s.torchOn ? SEE_RANGE_TORCH : SEE_RANGE_DARK;
  if (d > range) return false;
  const seen =
    inView(s.cam, s.ghost.x, s.height * 0.92, s.ghost.z) || inView(s.cam, s.ghost.x, s.height * 0.5, s.ghost.z);
  if (!seen) return false;
  return lineOfSight({ x: s.cam.x, z: s.cam.z }, s.ghost, s.blockers);
}

/** Half-angle of the torch beam (the SpotLight angle) plus a little for the soft edge. */
export const BEAM_HALF_ANGLE = 0.5 + 0.06;
/** How far the beam lights a ghost through the fog well enough to make it out. */
export const BEAM_RANGE = 16;
/** In the dark you can still make out a shape this close. */
export const DARK_SEE_RANGE = 2.2;

/**
 * Can the player actually make the ghost out, not just have it on screen? Only when it is in the torch
 * beam (torch on, inside the cone, near enough) or right next to you. This drives the name label: a name
 * over empty darkness reads as a bug. `playerCanSee` still decides when the mannequin freezes.
 */
export function ghostLit(s: SeeGhostInput): boolean {
  if (!playerCanSee(s)) return false;
  const d = Math.hypot(s.ghost.x - s.cam.x, s.ghost.z - s.cam.z);
  if (d <= DARK_SEE_RANGE) return true;
  if (!s.torchOn || d > BEAM_RANGE) return false;
  const cp = Math.cos(s.cam.pitch);
  const fwd = [-Math.sin(s.cam.yaw) * cp, Math.sin(s.cam.pitch), -Math.cos(s.cam.yaw) * cp];
  for (const h of [s.height * 0.6, s.height * 0.9]) {
    const v = [s.ghost.x - s.cam.x, h - s.cam.y, s.ghost.z - s.cam.z];
    const cos = (v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2]) / Math.hypot(v[0], v[1], v[2]);
    if (Math.acos(Math.min(1, cos)) <= BEAM_HALF_ANGLE) return true;
  }
  return false;
}
