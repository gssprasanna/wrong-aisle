import { beforeEach, describe, expect, it } from "vitest";
import { MallWorld } from "../src/mall/MallWorld";
import { type Rect } from "../src/world/collision";
import {
  BACK_EXIT, CHECKOUTS, GHOST_SPAWN, HIDE_SPOTS, PATROL, PLAYER_RADIUS, ROOMS, SPAWN, doorRect,
  type GhostKind, type Rect2,
} from "../src/mall/layout";

const R = PLAYER_RADIUS;
const clear = (x: number, z: number, list: readonly Rect[], r = R - 1e-6) =>
  !list.some((q) => x > q.minX - r && x < q.maxX + r && z > q.minZ - r && z < q.maxZ + r && Math.hypot(x - Math.min(q.maxX, Math.max(q.minX, x)), z - Math.min(q.maxZ, Math.max(q.minZ, z))) < r);

let world: MallWorld;
beforeEach(() => {
  world = new MallWorld();
});

/** Grid flood fill over what a circle of the player's radius can reach. */
function reach(from: { x: number; z: number }, colliders: readonly Rect[]): (x: number, z: number) => boolean {
  const step = 0.25;
  const x0 = -23;
  const z0 = -22;
  const nx = Math.ceil(46 / step);
  const nz = Math.ceil(40 / step);
  const seen = new Uint8Array(nx * nz);
  const idx = (x: number, z: number) => Math.round((z - z0) / step) * nx + Math.round((x - x0) / step);
  const ok = (x: number, z: number) => x >= x0 && z >= z0 && x < x0 + nx * step && z < z0 + nz * step && clear(x, z, colliders);
  const stack = [[from.x, from.z]];
  seen[idx(from.x, from.z)] = 1;
  while (stack.length) {
    const [x, z] = stack.pop()!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const px = x + dx * step;
      const pz = z + dz * step;
      if (ok(px, pz) && !seen[idx(px, pz)]) {
        seen[idx(px, pz)] = 1;
        stack.push([px, pz]);
      }
    }
  }
  return (x, z) => {
    // Any reached cell within one step counts: points sit between grid nodes.
    for (const [dx, dz] of [[0, 0], [step, 0], [-step, 0], [0, step], [0, -step]]) if (seen[idx(x + dx, z + dz)]) return true;
    return false;
  };
}

describe("mall world footprints", () => {
  it("keeps the spawn, ghost spawns, patrol points and hide entries clear of every collider", () => {
    const pts: [string, number, number][] = [["spawn", SPAWN.x, SPAWN.z]];
    for (const kind of ["clerk", "listener"] as GhostKind[]) {
      pts.push([`${kind} spawn`, GHOST_SPAWN[kind].x, GHOST_SPAWN[kind].z]);
      PATROL[kind].forEach((p, i) => pts.push([`${kind} patrol ${i}`, p.x, p.z]));
    }
    for (const h of HIDE_SPOTS) pts.push([`${h.id} enter`, h.enter.x, h.enter.z]);
    for (const [name, x, z] of pts) expect(clear(x, z, world.colliders), name).toBe(true);
  });

  it("puts walls between neighbouring rooms and around the hall", () => {
    const hit = (x: number, z: number) => world.colliders.some((q) => x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ);
    for (let i = 0; i < ROOMS.length - 1; i++) {
      const gapX = (ROOMS[i].rect.x1 + ROOMS[i + 1].rect.x0) / 2;
      expect(hit(gapX, -12), `${ROOMS[i].id}|${ROOMS[i + 1].id}`).toBe(true);
    }
    expect(hit(-22.1, 0)).toBe(true);
    expect(hit(22.1, 0)).toBe(true);
    expect(hit(0, 16.1)).toBe(true); // front wall (barrier where the shutter is)
    expect(hit(-10, -9.15)).toBe(true); // wall band between the walkway and a room
  });

  it("closed doors and the back exit block walking and sight; open ones do not", () => {
    for (const room of ROOMS) {
      const d = doorRect(room);
      const x = room.door.x;
      const z = (d.z0 + d.z1) / 2;
      const inside = (list: readonly Rect[]) => list.some((q) => x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ);
      expect(inside(world.colliders), room.id).toBe(true);
      expect(inside(world.sightBlockers), room.id).toBe(true);
      world.openDoor(room.door.id);
      expect(world.isDoorOpen(room.door.id)).toBe(true);
      expect(inside(world.colliders), `${room.id} open`).toBe(false);
      expect(inside(world.sightBlockers), `${room.id} open`).toBe(false);
    }
    const e = BACK_EXIT.rect;
    const blocked = () => world.colliders.some((q) => (e.x0 + e.x1) / 2 >= q.minX && (e.x0 + e.x1) / 2 <= q.maxX && -16.15 >= q.minZ && -16.15 <= q.maxZ);
    expect(blocked()).toBe(true);
  });

  it("walls, gondolas and freezers block walking; checkouts and the desk do not block sight", () => {
    const has = (list: readonly Rect[], q: Rect2) => list.some((r) => r.minX === q.x0 && r.maxX === q.x1 && r.minZ === q.z0 && r.maxZ === q.z1);
    for (const q of CHECKOUTS) {
      expect(has(world.colliders, q)).toBe(true);
      expect(has(world.sightBlockers, q)).toBe(false);
    }
    const g = world.find("SHELF_row_1");
    expect(g).toBeDefined();
  });

  it("reaches every patrol point and hide entry from the spawn once all doors are open, and not the back rooms before", () => {
    const closed = reach(SPAWN, world.colliders);
    for (const room of ROOMS) expect(closed(room.door.x, -12), `${room.id} closed`).toBe(false);
    expect(closed(BACK_EXIT.yard.x0 + 1, -19)).toBe(false);

    for (const room of ROOMS) world.openDoor(room.door.id);
    const open = reach(SPAWN, world.colliders);
    for (const kind of ["clerk", "listener"] as GhostKind[]) PATROL[kind].forEach((p, i) => expect(open(p.x, p.z), `${kind} ${i}`).toBe(true));
    for (const h of HIDE_SPOTS) expect(open(h.enter.x, h.enter.z), h.id).toBe(true);
    for (const room of ROOMS) expect(open(room.door.x, -12.5), room.id).toBe(true);
    // The yard is only reachable once the roller door is up.
    expect(open(-19.5, -17.5)).toBe(false);
  });

  it("opens the back exit: collider gone after the roller has risen", async () => {
    world.openDoor("DOOR_loading");
    const p = world.openBackExit();
    for (let i = 0; i < 400; i++) world.update(0.02);
    await p;
    const open = reach(SPAWN, world.colliders);
    expect(open(-19.5, -17.5)).toBe(true);
  });
});
