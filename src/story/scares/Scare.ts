import * as THREE from "three";
import type { Game } from "../../game/Game";
import type { Flashlight } from "../../player/Flashlight";

/** What a scare may touch. */
export interface ScareCtx {
  game: Game;
  camera: THREE.PerspectiveCamera;
  torch: Flashlight;
  /** Play a one-shot sound (AudioManager kind) at a world point. */
  sfx(kind: string, at?: readonly [number, number, number]): void;
}

/**
 * One door scare. `root` is placed by the ScarePlayer: its origin is on the floor, local +Z points at the
 * player, local -Z is into the room. update() is a pure function of `t` (seconds since the start), so a
 * slow frame rate or a held frame (`&scarehold=1`) shows exactly the same picture.
 */
export abstract class Scare {
  abstract readonly id: string;
  abstract readonly strength: 1 | 2 | 3;
  /** Seconds the scare lasts. */
  abstract readonly duration: number;
  /** The moment it looks its worst; `&scarehold=1` freezes here for screenshots. */
  abstract readonly peak: number;
  /** True: the game stops (no walking) while it plays. */
  readonly freeze: boolean = false;
  /** When the `scare` event (stinger sound and screen flash) fires, in seconds. */
  readonly stingerAt: number = 0;
  readonly root = new THREE.Group();
  private built = false;

  /** Builds the meshes the first time it is needed. */
  ensureBuilt(): void {
    if (this.built) return;
    this.built = true;
    this.root.visible = false;
    this.build();
  }

  protected abstract build(): void;
  abstract update(t: number, ctx: ScareCtx): void;

  begin(_ctx: ScareCtx): void {
    this.root.visible = true;
  }

  end(ctx: ScareCtx): void {
    this.root.visible = false;
    ctx.torch.setFlicker(1);
  }

  /** A local point of this scare as a world point (for positional sound). */
  protected at(x: number, y: number, z: number): [number, number, number] {
    const v = this.root.localToWorld(new THREE.Vector3(x, y, z));
    return [v.x, v.y, v.z];
  }
}

/** Cheap deterministic noise for flicker (same t gives the same value). */
export function hash(t: number): number {
  const s = Math.sin(t * 91.7) * 43758.5453;
  return s - Math.floor(s);
}

export const ease = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;
export const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
