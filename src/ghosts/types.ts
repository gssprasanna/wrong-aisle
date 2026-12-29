import type * as THREE from "three";
import type { GhostKind } from "../mall/layout";

/** A ghost as other parts see it. */
export interface GhostView {
  kind: GhostKind;
  x: number;
  z: number;
  chasing: boolean;
}

/** What the story needs from the ghost system (src/ghosts/GhostSystem.ts). */
export interface GhostSystemApi {
  /** Put these ghosts in the mall and start them roaming. */
  spawn(kinds: readonly GhostKind[]): void;
  readonly ghosts: readonly GhostView[];
  /** Every ghost comes toward this point, ignoring zones (the roller door at the end). */
  alert(x: number, z: number): void;
  /** Freeze and hide all ghosts (ending). */
  stop(): void;
  /** The ghost's scene object (audio hangs its looping sounds on it), or null before spawn. */
  object(kind: GhostKind): THREE.Object3D | null;
  /** True while that ghost is walking or running (its sounds play only then). */
  moving(kind: GhostKind): boolean;
}
