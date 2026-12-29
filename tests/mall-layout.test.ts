import { describe, expect, it } from "vitest";
import {
  BOUNDS, CHECKOUTS, DESK, GHOST_SPAWN, GONDOLAS, HIDE_SPOTS, KEY_SPOTS, PATROL, PLAYER_RADIUS,
  RAVI_ROOMS, ROOMS, SPAWN, ZONES, inRect, inRects, roomAt, type GhostKind, type Rect2,
} from "../src/mall/layout";

const solid: Rect2[] = [...GONDOLAS.map((g) => g.rect), ...CHECKOUTS, DESK.rect];
const grow = (q: Rect2, m: number): Rect2 => ({ x0: q.x0 - m, x1: q.x1 + m, z0: q.z0 - m, z1: q.z1 + m });
const blocked = (x: number, z: number) => solid.some((q) => inRect(x, z, grow(q, PLAYER_RADIUS)));
const overlap = (a: Rect2, b: Rect2) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

describe("mall layout", () => {
  it("rooms do not overlap and sit inside the bounds", () => {
    for (const a of ROOMS) {
      expect(inRect(a.rect.x0, a.rect.z0, BOUNDS) && inRect(a.rect.x1, a.rect.z1, BOUNDS)).toBe(true);
      for (const b of ROOMS) if (a !== b) expect(overlap(a.rect, b.rect)).toBe(false);
      expect(a.door.x - a.door.width / 2).toBeGreaterThan(a.rect.x0);
      expect(a.door.x + a.door.width / 2).toBeLessThan(a.rect.x1);
    }
  });

  it("the spawn and every hide entry point are free to stand on", () => {
    expect(blocked(SPAWN.x, SPAWN.z)).toBe(false);
    for (const h of HIDE_SPOTS) expect(blocked(h.enter.x, h.enter.z), h.id).toBe(false);
  });

  it("hide spots and key spots say the right room", () => {
    for (const h of HIDE_SPOTS) expect(roomAt(h.eye[0], h.eye[2]), h.id).toBe(h.room);
    for (const k of KEY_SPOTS) expect(roomAt(k.position[0], k.position[2]), k.id).toBe(k.room);
  });

  it("every Ravi room leaves at least one key spot outside it", () => {
    for (const room of RAVI_ROOMS) expect(KEY_SPOTS.filter((k) => k.room !== room).length).toBeGreaterThan(5);
    expect(RAVI_ROOMS).not.toContain("loading");
  });

  it("ghost spawns and patrol points are inside their zone and not inside shelves", () => {
    for (const kind of Object.keys(ZONES) as GhostKind[]) {
      const pts = [GHOST_SPAWN[kind], ...PATROL[kind]];
      for (const p of pts) {
        expect(inRects(p.x, p.z, ZONES[kind]), `${kind} ${p.x},${p.z}`).toBe(true);
        if (kind !== "mannequin") expect(blocked(p.x, p.z), `${kind} ${p.x},${p.z}`).toBe(false);
      }
    }
  });

  it("ids are unique", () => {
    const ids = [...HIDE_SPOTS.map((h) => h.id), ...KEY_SPOTS.map((k) => k.id), ...ROOMS.map((r) => r.door.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
