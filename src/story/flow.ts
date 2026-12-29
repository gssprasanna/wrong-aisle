/**
 * Pure story decisions (no THREE, no DOM): random picks, what a dev start phase has already done.
 * EscapeStory calls these, tests check them in Node.
 */
import { PHASES, type Phase } from "../game/contracts";
import { KEY_SPOTS, RAVI_ROOMS, type KeySpotSpec, type RoomId } from "../mall/layout";

export type Rng = () => number;

const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

/** Ravi's room: the dev override if it names a valid room, else a random one of RAVI_ROOMS. */
export function pickRaviRoom(rng: Rng, override?: string): RoomId {
  const forced = RAVI_ROOMS.find((r) => r === override);
  return forced ?? pick(RAVI_ROOMS, rng);
}

/** The key spot: the dev override if valid (dev knows what it asks for), else random and never in Ravi's room. */
export function pickKeySpot(raviRoom: RoomId, rng: Rng, override?: string): KeySpotSpec {
  const forced = KEY_SPOTS.find((s) => s.id === override);
  if (forced) return forced;
  return pick(KEY_SPOTS.filter((s) => s.room !== raviRoom), rng);
}

/** Which of the 3 desk drawers holds the torch. */
export function pickTorchDrawer(rng: Rng): number {
  return Math.min(2, Math.floor(rng() * 3));
}

/** What has already happened when the game starts at `phase` (the `&phase=` dev option). */
export interface StartState {
  ownerGone: boolean;
  dark: boolean;
  torchFound: boolean;
  callDone: boolean;
  keyTaken: boolean;
  raviFreed: boolean;
}

export function startState(phase: Phase | undefined): StartState {
  const i = PHASES.indexOf(phase ?? "intro");
  const at = (p: Phase) => i >= PHASES.indexOf(p);
  return {
    ownerGone: at("waiting"),
    dark: at("dark"),
    torchFound: at("call"),
    callDone: at("hunt"),
    keyTaken: at("freed"),
    raviFreed: at("freed"),
  };
}

/** Reading time for a caption: long enough to read, never under 2.2 s. */
export function captionSeconds(text: string): number {
  return Math.max(2.2, 1.1 + text.length * 0.055);
}
