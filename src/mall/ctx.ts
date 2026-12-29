import * as THREE from "three";
import type { Rect } from "../world/collision";
import type { Rect2 } from "./layout";
import { Collect } from "./gb";
import type { Mats } from "./mats";

export const toRect = (q: Rect2): Rect => ({ minX: q.x0, maxX: q.x1, minZ: q.z0, maxZ: q.z1 });

/** Remove one rect (by identity) from a live array. */
export function removeRect(list: Rect[], r: Rect): void {
  const i = list.indexOf(r);
  if (i >= 0) list.splice(i, 1);
}

/**
 * What every builder needs: the materials, the static geometry collector, and the two live
 * footprint arrays. Builders add geometry and call solid() so shape and collider stay together.
 */
export class BuildCtx {
  readonly colliders: Rect[] = [];
  readonly sightBlockers: Rect[] = [];
  /** Static geometry, merged per material when the world is assembled. */
  readonly stat = new Collect();
  /** Things other parts look up by name. */
  readonly named = new Map<string, THREE.Object3D>();
  /** Parts added to the root as they are (animated or interactive). */
  readonly root = new THREE.Group();

  constructor(readonly mats: Mats) {}

  /** A footprint that blocks walking, and sight too when `sight` is true. Returns the rect so it can be removed later. */
  solid(q: Rect2, sight = false): Rect {
    const r = toRect(q);
    this.colliders.push(r);
    if (sight) this.sightBlockers.push(r);
    return r;
  }

  /** Same, from a centre and half sizes. */
  solidAt(cx: number, cz: number, hx: number, hz: number, sight = false): Rect {
    return this.solid({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz }, sight);
  }

  name<T extends THREE.Object3D>(o: T, name: string): T {
    o.name = name;
    this.named.set(name, o);
    return o;
  }
}
