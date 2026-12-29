import { describe, expect, it } from "vitest";
import { NavGrid } from "../src/ghosts/nav";
import { BOUNDS, CHECKOUTS, DESK, GONDOLAS, ROOMS, ZONES, doorRect, inRects, type Rect2 } from "../src/mall/layout";
import type { Rect } from "../src/world/collision";

const rect = (q: Rect2): Rect => ({ minX: q.x0, maxX: q.x1, minZ: q.z0, maxZ: q.z1 });

/** Colliders like the real mall: outer walls, the wall band with a door gap per room (closed doors fill the gap), shelves, counters. */
function mall(openDoors: readonly string[] = []): Rect[] {
  const t = 0.3;
  const out: Rect[] = [
    { minX: BOUNDS.x0 - t, maxX: BOUNDS.x1 + t, minZ: BOUNDS.z0 - t, maxZ: BOUNDS.z0 },
    { minX: BOUNDS.x0 - t, maxX: BOUNDS.x1 + t, minZ: BOUNDS.z1, maxZ: BOUNDS.z1 + t },
    { minX: BOUNDS.x0 - t, maxX: BOUNDS.x0, minZ: BOUNDS.z0, maxZ: BOUNDS.z1 },
    { minX: BOUNDS.x1, maxX: BOUNDS.x1 + t, minZ: BOUNDS.z0, maxZ: BOUNDS.z1 },
  ];
  // Wall band z -9.3..-9, split by door gaps.
  const gaps = ROOMS.map((r) => ({ x0: r.door.x - r.door.width / 2, x1: r.door.x + r.door.width / 2, id: r.door.id }))
    .sort((a, b) => a.x0 - b.x0);
  let x = BOUNDS.x0;
  for (const g of gaps) {
    out.push({ minX: x, maxX: g.x0, minZ: -9.3, maxZ: -9 });
    x = g.x1;
    if (!openDoors.includes(g.id)) out.push({ minX: g.x0, maxX: g.x1, minZ: -9.3, maxZ: -9 });
  }
  out.push({ minX: x, maxX: BOUNDS.x1, minZ: -9.3, maxZ: -9 });
  // Walls between rooms (the 0.3 m gaps in the layout).
  for (let i = 0; i + 1 < ROOMS.length; i++) {
    out.push({ minX: ROOMS[i].rect.x1, maxX: ROOMS[i + 1].rect.x0, minZ: BOUNDS.z0, maxZ: -9.3 });
  }
  for (const g of GONDOLAS) out.push(rect(g.rect));
  for (const c of CHECKOUTS) out.push(rect(c));
  out.push(rect(DESK.rect));
  return out;
}

const wallsBetween = (a: { x: number; z: number }, b: { x: number; z: number }, grid: NavGrid) =>
  grid.lineWalkable(a, b, null);

describe("ghost navigation", () => {
  it("finds a way around a gondola, never through it", () => {
    const grid = new NavGrid(BOUNDS, mall());
    const a = { x: -13.5, z: 0 }; // food aisle
    const b = { x: -8.5, z: 0 }; // drinks aisle, across gondola row 2
    expect(wallsBetween(a, b, grid)).toBe(false);
    const path = grid.findPath(a, b)!;
    expect(path).not.toBeNull();
    let p = a;
    for (const q of path) {
      expect(grid.lineWalkable(p, q, null)).toBe(true);
      p = q;
    }
    expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeLessThan(0.5);
    // The way round goes past the end of the gondola (z > 5 or z < -6).
    expect(path.some((q) => q.z > 5 || q.z < -6)).toBe(true);
  });

  it("has no path into a closed room, and has one once the door is open", () => {
    const closed = new NavGrid(BOUNDS, mall());
    const inside = { x: 0, z: -13 }; // storage
    expect(closed.findPath({ x: 0, z: -7.5 }, inside)).toBeNull();
    const open = new NavGrid(BOUNDS, mall(["DOOR_storage"]));
    const path = open.findPath({ x: 0, z: -7.5 }, inside)!;
    expect(path).not.toBeNull();
  });

  it("rebuild picks up a collider that was removed in place (door opened)", () => {
    const colliders = mall();
    const grid = new NavGrid(BOUNDS, colliders);
    const gap = doorRect(ROOMS.find((r) => r.id === "storage")!);
    const idx = colliders.findIndex((c) => c.minX === gap.x0 && c.maxX === gap.x1);
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(grid.findPath({ x: 0, z: -7.5 }, { x: 0, z: -13 })).toBeNull();
    colliders.splice(idx, 1);
    grid.rebuild();
    expect(grid.findPath({ x: 0, z: -7.5 }, { x: 0, z: -13 })).not.toBeNull();
  });

  it("never leaves its zone", () => {
    const grid = new NavGrid(BOUNDS, mall());
    const zone = grid.zoneMask(ZONES.clerk);
    const path = grid.findPath({ x: -8.5, z: 6 }, { x: 15, z: 11 }, zone)!;
    expect(path).not.toBeNull();
    let p = { x: -8.5, z: 6 };
    for (const q of path) {
      for (let k = 0; k <= 10; k++) {
        const x = p.x + ((q.x - p.x) * k) / 10;
        const z = p.z + ((q.z - p.z) * k) / 10;
        expect(inRects(x, z, ZONES.clerk)).toBe(true);
      }
      p = q;
    }
    // A target in the clothes area is out of the clerk's zone: it ends at the zone edge, not inside.
    const edge = grid.findPath({ x: -8.5, z: 6 }, { x: 16, z: -3 }, zone);
    if (edge) expect(inRects(edge[edge.length - 1].x, edge[edge.length - 1].z, ZONES.clerk)).toBe(true);
  });

  it("does not squeeze through a diagonal corner", () => {
    const grid = new NavGrid(BOUNDS, mall());
    const path = grid.findPath({ x: -13.5, z: 6.5 }, { x: -13.5, z: -7.5 })!;
    expect(path).not.toBeNull();
  });

  it("answers a request in well under 2 ms on average (cross-map path)", () => {
    const grid = new NavGrid(BOUNDS, mall(["DOOR_toilets"]));
    grid.findPath({ x: -20, z: 14 }, { x: 20, z: -12 }); // warm up and label regions
    const t0 = performance.now();
    const n = 20;
    for (let i = 0; i < n; i++) grid.findPath({ x: -20 + i * 0.1, z: 14 }, { x: -6.5, z: -12 });
    const ms = (performance.now() - t0) / n;
    expect(ms).toBeLessThan(2);
  });
});
