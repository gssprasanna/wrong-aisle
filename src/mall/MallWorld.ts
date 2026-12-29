import * as THREE from "three";
import type { Rect } from "../world/collision";
import type { Rain } from "../world/street";
import { Actors } from "./actors";
import { BuildCtx } from "./ctx";
import { MallLights } from "./lights";
import { createMats } from "./mats";
import { buildOutside } from "./outside";
import { buildRooms } from "./rooms";
import { buildShell } from "./shell";
import { buildShop } from "./shop";
import type { MallWorldApi } from "./types";

const FOG_LIT = 0.03;
const FOG_DARK = 0.055; // thin enough for the torch to reach ~15 m, thick enough to hide the far end

/** Dev-only URL flags (need ?debug=1): &lights=0 starts dark, &torch=1 forces the torch on for screenshots. */
function devFlags(): { lights: number; torch: boolean } {
  if (typeof window === "undefined") return { lights: 1, torch: false };
  const p = new URLSearchParams(window.location.search);
  if (p.get("debug") !== "1") return { lights: 1, torch: false };
  return { lights: p.get("lights") === "0" ? 0 : 1, torch: p.get("torch") === "1" };
}

/**
 * Lucky Mart, built from src/mall/layout.ts. Static geometry is merged per material; things that move
 * (doors, drawers, shutter, roller door, key) are their own objects. See MallWorldApi for what others use.
 */
export class MallWorld implements MallWorldApi {
  readonly root = new THREE.Group();
  readonly colliders: Rect[];
  readonly sightBlockers: Rect[];
  private readonly ctx: BuildCtx;
  private readonly actors: Actors;
  private readonly lights: MallLights;
  private readonly rains: Rain[];
  private readonly flags = devFlags();

  constructor() {
    this.root.name = "MALL";
    const mats = createMats();
    const ctx = new BuildCtx(mats);
    this.ctx = ctx;
    buildShell(ctx);
    buildShop(ctx);
    buildRooms(ctx);
    this.rains = buildOutside(ctx);
    this.actors = new Actors(ctx);
    ctx.stat.build(this.root, "STATIC");
    this.root.add(ctx.root);
    this.lights = new MallLights(this.root, mats);
    this.colliders = ctx.colliders;
    this.sightBlockers = ctx.sightBlockers;
    if (this.flags.lights === 0) this.setLightLevel(0);
    if (mats.signs.texture) mats.signs.texture.needsUpdate = true;
  }

  find(name: string): THREE.Object3D | undefined {
    return this.ctx.named.get(name) ?? this.root.getObjectByName(name) ?? undefined;
  }

  setLightLevel(k: number): void {
    // &lights=0 (debug only) keeps the shop dark for screenshots, whatever the story asks for.
    this.lights.setLevel(this.flags.lights === 0 ? 0 : k);
  }

  update(dt: number): void {
    this.lights.update(dt);
    this.actors.update(dt);
    for (const r of this.rains) r.update(dt);
    // The shop reads as lit only when the fog is thin; the dark hall wants it thick.
    const scene = this.root.parent;
    if (scene instanceof THREE.Scene && scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = FOG_DARK + (FOG_LIT - FOG_DARK) * this.lights.level;
      if (this.flags.torch) {
        const torch = scene.getObjectByName("FLASHLIGHT");
        if (torch instanceof THREE.SpotLight) torch.intensity = 34; // Flashlight ON
      }
    }
  }

  doorObject(id: string): THREE.Object3D {
    return this.actors.doorObject(id);
  }
  openDoor(id: string): void {
    this.actors.openDoor(id);
  }
  isDoorOpen(id: string): boolean {
    return this.actors.isDoorOpen(id);
  }
  closeShutter(): Promise<void> {
    return this.actors.closeShutter();
  }
  openBackExit(): Promise<void> {
    return this.actors.openBackExit();
  }
  keypadObject(): THREE.Object3D {
    return this.actors.keypadObject();
  }
  drawerObject(index: number): THREE.Object3D {
    return this.actors.drawerObject(index);
  }
  openDrawer(index: number): void {
    this.actors.openDrawer(index);
  }
  placeTorch(drawerIndex: number): void {
    this.actors.placeTorch(drawerIndex);
  }
  removeTorch(): void {
    this.actors.removeTorch();
  }
  phoneObject(): THREE.Object3D {
    return this.actors.phoneObject();
  }
  placeKey(spotId: string): THREE.Object3D {
    return this.actors.placeKey(spotId);
  }
  removeKey(): void {
    this.actors.removeKey();
  }
  hideSpotObject(id: string): THREE.Object3D {
    return this.actors.hideSpotObject(id);
  }
}
