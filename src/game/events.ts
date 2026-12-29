/**
 * One small typed event bus. Parts talk through it so they do not import each other.
 * Add new events here; never emit an event name that is not listed.
 */
import type { DeathCause, EndingId, GhostKind, NoiseKind, Phase } from "./contracts";

export interface GameEvents {
  /** The story moved to a new phase. */
  phase: { phase: Phase };
  /** Footstep, for sound. `speed` is metres per second. */
  "player:step": { speed: number };
  /** Something ghosts can hear, at a floor point. */
  noise: { x: number; z: number; radius: number; kind: NoiseKind };
  /** Player stamina changed state (true = out of breath from running). */
  "player:exhausted": { on: boolean };
  /** The player went into or came out of a hiding spot. */
  "hide:enter": { id: string };
  "hide:exit": { id: string };
  /** Holding breath while hidden. `gasp` is true when it ended in a gasp. */
  breath: { holding: boolean; gasp?: boolean };
  /** A desk drawer was opened. */
  "drawer:open": { index: number; hasTorch: boolean };
  "torch:found": Record<string, never>;
  "key:found": { spotId: string };
  /** A back-room door was opened (by the player). `scare` is true when a scare plays. */
  "door:open": { id: string };
  /** The player tried a locked door. */
  "door:locked": { id: string };
  /** The world unblocked a door: colliders changed, ghosts should refresh their map. */
  "nav:changed": { id: string };
  "phone:ring": { on: boolean };
  "phone:answered": Record<string, never>;
  /** Ghosts the player can see right now (in view, not blocked, in range). Sent on change. */
  "ghost:visible": { kinds: GhostKind[] };
  /** A ghost started or stopped chasing the player. */
  "ghost:chase": { kind: GhostKind; on: boolean };
  /** Distance in metres to the nearest ghost (Infinity when none). Sent every frame in `hunt`+. */
  "ghost:near": { distance: number };
  /** A ghost caught the player. The kill scene runs, then `gameover:screen`. */
  caught: { by: DeathCause };
  /** The kill scene finished; the UI shows the game-over screen. */
  "gameover:screen": { cause: DeathCause };
  /** A ghost took Ravi during the escape. */
  "ravi:taken": { by: GhostKind };
  /** A one-shot scare beat. Sound and screen effects react to it. */
  scare: { id: string; strength: 1 | 2 | 3 };
  ending: { id: EndingId };
  /** Play a one-shot sound by AudioManager kind (e.g. "flicker"), optionally at a world position. */
  sfx: { kind: string; position?: readonly [number, number, number] };
  /** Level for all ceiling lights (0..1). The power cut sets 0. */
  "lights:level": { level: number };
  /** The pause menu opened or closed. */
  pause: { paused: boolean };
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private readonly handlers = new Map<keyof GameEvents, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(name: K, fn: Handler<GameEvents[K]>): () => void {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    set.add(fn as Handler<never>);
    return () => set!.delete(fn as Handler<never>);
  }

  emit<K extends keyof GameEvents>(name: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(name);
    if (!set) return;
    for (const fn of [...set]) (fn as Handler<GameEvents[K]>)(payload);
  }
}
