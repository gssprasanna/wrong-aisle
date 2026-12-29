/**
 * Shared types between parts of the game. Change these only on purpose:
 * several modules are written against them.
 */
import type { GhostKind } from "../mall/layout";

export type { GhostKind } from "../mall/layout";

/** `escape`: you and Ravi get out. `alone`: a ghost took Ravi, you got out alone. */
export type EndingId = "escape" | "alone";

export const ENDING_IDS: readonly EndingId[] = ["escape", "alone"];

/** Story phases, in order. See docs/escape-design.md. */
export type Phase = "intro" | "waiting" | "dark" | "call" | "hunt" | "freed" | "escaping" | "over";

export const PHASES: readonly Phase[] = ["intro", "waiting", "dark", "call", "hunt", "freed", "escaping", "over"];

/** What killed the player. */
export type DeathCause = GhostKind;

/** Player-facing settings. Stored by SaveManager, applied by Game. */
export interface GameSettings {
  /** 0..1 */
  masterVolume: number;
  /** Multiplier on mouse look, 0.2..2 */
  mouseSensitivity: number;
  /** Vertical field of view in degrees, 60..90 */
  fov: number;
  /** Exposure multiplier, 0.6..1.6 */
  brightness: number;
  /** Film grain and vignette on or off */
  effects: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.8,
  mouseSensitivity: 1,
  fov: 70,
  brightness: 1,
  effects: true,
};

/** What is saved between plays (localStorage). */
export interface SaveData {
  version: 1;
  settings: GameSettings;
  endingsFound: EndingId[];
}

/** A sound a ghost can hear. Radius in metres. */
export type NoiseKind = "step" | "run" | "pant" | "door" | "drawer" | "key" | "gasp" | "keypad" | "roller" | "breath";
