import type { GameOptions } from "../game/Game";
import { PHASES, type GhostKind, type Phase } from "../game/contracts";

function num(p: URLSearchParams, k: string): number | undefined {
  const v = p.get(k);
  if (v === null || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * `?debug=1` skips the menu and pointer lock, so the game can be checked
 * in a headless browser. Extra params place the camera:
 *   ?debug=1&x=0&z=-5&yaw=180&pitch=-10
 */
export function readDebug(search = window.location.search): GameOptions["debug"] {
  const p = new URLSearchParams(search);
  if (p.get("debug") !== "1") return undefined;
  return { x: num(p, "x"), z: num(p, "z"), yaw: num(p, "yaw"), pitch: num(p, "pitch") };
}

export interface DevOptions {
  /** `?dev=1`: dev keys and the dev HUD. */
  keys: boolean;
  /** `&phase=<phase>`: start at that story phase (skips what comes before). */
  phase?: Phase;
  /** `&ravi=<roomId>`: Ravi's room instead of a random one. */
  ravi?: string;
  /** `&key=<keySpotId>`: key spot instead of a random one. */
  key?: string;
  /** `&ghosts=none` or `&ghosts=clerk,listener`: which ghosts spawn (default all). */
  ghosts?: GhostKind[];
  /** `&scare=<id>`: play that door scare right away in front of the camera (torch on, lights off). */
  scare?: string;
  /** `&scarehold=1`: freeze the scare at its worst moment, for screenshots. */
  scareHold?: boolean;
  /** `&storyspeed=<n>`: story time runs n times faster (headless frames are slow). Default 1. */
  storySpeed?: number;
}

const GHOSTS: readonly GhostKind[] = ["clerk", "listener", "mannequin"];

/** Dev URL parameters, separate from ?debug=1 so both can be combined. */
export function readDev(search = window.location.search): DevOptions {
  const p = new URLSearchParams(search);
  const phase = p.get("phase");
  const ghosts = p.get("ghosts");
  return {
    keys: p.get("dev") === "1",
    phase: PHASES.includes(phase as Phase) ? (phase as Phase) : undefined,
    ravi: p.get("ravi") || undefined,
    key: p.get("key") || undefined,
    scare: p.get("scare") || undefined,
    scareHold: p.get("scarehold") === "1",
    storySpeed: num(p, "storyspeed"),
    ghosts:
      ghosts === null
        ? undefined
        : ghosts === "none"
          ? []
          : ghosts.split(",").filter((g): g is GhostKind => GHOSTS.includes(g as GhostKind)),
  };
}
