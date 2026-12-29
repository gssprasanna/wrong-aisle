import type * as THREE from "three";
import type { Rect } from "../world/collision";

/**
 * What the rest of the game needs from the mall world (built by src/mall/MallWorld.ts).
 * Names of the ids come from src/mall/layout.ts.
 */
export interface MallWorldApi {
  readonly root: THREE.Group;
  /**
   * Floor footprints that block walking (walls, shelves, counters, closed doors).
   * A LIVE array: openDoor() removes that door's rect in place, so the Player and the
   * ghost nav, which keep a reference, see the change.
   */
  readonly colliders: Rect[];
  /** Footprints that block sight at eye height (walls, gondolas, closed doors, not counters). Live too. */
  readonly sightBlockers: Rect[];
  find(name: string): THREE.Object3D | undefined;
  /** Ceiling lights 0..1 (the power cut sets 0). Exit signs stay lit. */
  setLightLevel(k: number): void;
  update(dt: number): void;

  /** Back-room doors, by RoomSpec.door.id. Opening animates and removes the collider. */
  doorObject(id: string): THREE.Object3D;
  openDoor(id: string): void;
  isDoorOpen(id: string): boolean;

  /** Front shutter rolls down (after the owner leaves). Resolves when shut. */
  closeShutter(): Promise<void>;
  /** Back exit roller door rises over BACK_EXIT.openSeconds. Resolves when open (collider removed). */
  openBackExit(): Promise<void>;
  keypadObject(): THREE.Object3D;

  /** Desk drawers 0..2. */
  drawerObject(index: number): THREE.Object3D;
  openDrawer(index: number): void;
  /** Torch prop lying in a drawer (shown when that drawer opens). */
  placeTorch(drawerIndex: number): void;
  removeTorch(): void;
  phoneObject(): THREE.Object3D;

  /** The key prop at a KEY_SPOTS spot. It glints in torch light. */
  placeKey(spotId: string): THREE.Object3D;
  removeKey(): void;

  /** Object to look at for a hide spot (stall door, locker, curtain, counter, desk). */
  hideSpotObject(id: string): THREE.Object3D;
}
