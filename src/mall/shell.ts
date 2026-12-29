import * as THREE from "three";
import {
  BACK_EXIT, FRONT_SHUTTER, HALL, HALL_CEILING_Y, ROOMS, ROOM_CEILING_Y, SECTIONS, doorRect, inRect, roomAt, type Rect2, type RoomId,
} from "./layout";
import { Raster, planWalls, type Hole } from "../world/walls";
import { BuildCtx, toRect } from "./ctx";
import { box, boxMM, worldUV } from "./gb";
import { paint } from "../world/geo";

export const SHUTTER_H = 2.7;
export const ROLLER_H = 2.45;
export const DOOR_H = 2.1;
const FENCE_H = 2.4;

/** Every walkable region: the hall, rooms, door gaps, the back exit gap and the yard. */
export function walkRegions(): Rect2[] {
  return [HALL, ...ROOMS.map((r) => r.rect), ...ROOMS.map(doorRect), BACK_EXIT.rect, BACK_EXIT.yard];
}

export const FRONT_HOLE: Hole = { name: "shutter", rect: FRONT_SHUTTER.rect, y0: 0, y1: SHUTTER_H, door: true };

/** Wall boxes and collider rects from the floor plan. Pure, so tests can use it. */
export function planShell() {
  const raster = new Raster(walkRegions());
  return { raster, plan: planWalls(raster, [FRONT_HOLE], HALL_CEILING_Y) };
}

const WALL_TINT: Partial<Record<RoomId | "hall", number>> = {
  hall: 0xffffff,
  loading: 0xb4b4ae,
  staff: 0xe6d8b4,
  toilets: 0xdfe8e6,
  storage: 0xa8a8a0,
  office: 0xd8d0c0,
  security: 0x8a8e94,
  cold: 0xb8d0e0,
};

/** Wall colour by the room the box mostly serves (boxes sit just outside their room). */
function tintAt(x: number, z: number): number {
  for (const room of ROOMS) {
    const r = room.rect;
    if (inRect(x, z, { x0: r.x0 - 0.25, x1: r.x1 + 0.25, z0: r.z0 - 0.25, z1: r.z1 + 0.15 }) && roomAt(x, z) !== null) return WALL_TINT[room.id]!;
  }
  const near = ROOMS.find((room) => {
    const r = room.rect;
    return x >= r.x0 - 0.25 && x <= r.x1 + 0.25 && z >= r.z0 - 0.25 && z <= r.z1 + 0.01;
  });
  return near ? WALL_TINT[near.id]! : WALL_TINT.hall!;
}

const floorQuad = (q: Rect2, y = 0): THREE.BufferGeometry => {
  const g = new THREE.PlaneGeometry(q.x1 - q.x0, q.z1 - q.z0);
  g.rotateX(-Math.PI / 2);
  g.translate((q.x0 + q.x1) / 2, y, (q.z0 + q.z1) / 2);
  return g;
};
const ceilQuad = (q: Rect2, y: number): THREE.BufferGeometry => {
  const g = new THREE.PlaneGeometry(q.x1 - q.x0, q.z1 - q.z0);
  g.rotateX(Math.PI / 2);
  g.translate((q.x0 + q.x1) / 2, y, (q.z0 + q.z1) / 2);
  return g;
};

/** Floors, ceilings, walls, door frames and lintels. */
export function buildShell(c: BuildCtx): void {
  const { mats, stat } = c;
  const F = mats.floors;
  const clothes = SECTIONS.find((s) => s.id === "clothes")!.rect;
  const carpetHall: Rect2 = { x0: clothes.x0, x1: HALL.x1, z0: HALL.z0, z1: clothes.z1 };

  const floor = (mat: THREE.Material, q: Rect2, scale: number, color = 0xffffff) =>
    stat.add(mat, paint(worldUV(floorQuad(q), scale), color));

  // Hall: vinyl everywhere except the clothes carpet.
  floor(F.hall, { x0: HALL.x0, x1: carpetHall.x0, z0: HALL.z0, z1: HALL.z1 }, 1.2);
  floor(F.hall, { x0: carpetHall.x0, x1: HALL.x1, z0: carpetHall.z1, z1: HALL.z1 }, 1.2);
  floor(F.carpet, carpetHall, 0.8, 0xb8bcc8);

  const floorOf: Record<RoomId, THREE.Material> = {
    loading: F.concrete, staff: F.lino, toilets: F.tile, storage: F.concrete, office: F.carpet, security: F.carpet, cold: F.cold,
  };
  for (const room of ROOMS) {
    floor(floorOf[room.id], room.rect, room.id === "toilets" ? 0.8 : 1.2);
    floor(F.hall, doorRect(room), 1.2);
    stat.add(mats.ceiling, paint(worldUV(ceilQuad(room.rect, ROOM_CEILING_Y), 1.2), 0xffffff));
  }
  floor(F.concrete, BACK_EXIT.rect, 1.2);
  floor(F.yard, BACK_EXIT.yard, 2);
  floor(F.concrete, FRONT_SHUTTER.rect, 1.2);
  stat.add(mats.ceiling, paint(worldUV(ceilQuad(HALL, HALL_CEILING_Y), 1.2), 0xffffff));

  // Walls.
  const { plan } = planShell();
  for (const b of plan.boxes) {
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    const yard = cz < BACK_EXIT.yard.z1 - 0.001 && b.z1 <= BACK_EXIT.yard.z1 + 1e-6;
    const y1 = yard ? Math.min(b.y1, FENCE_H) : b.y1;
    if (y1 <= b.y0) continue;
    const g = box(b.x1 - b.x0, y1 - b.y0, b.z1 - b.z0, cx, (b.y0 + y1) / 2, cz, yard ? 0xffffff : tintAt(cx, cz));
    worldUV(g, yard ? 1.2 : 3.2);
    stat.add(yard ? mats.fence : mats.wall, g);
  }
  for (const r of plan.colliders) c.solid(r, true);

  // Door frames and lintels in the 0.3 m wall band, so the gap reads as a doorway.
  const frame = 0x2c2c2a;
  for (const room of ROOMS) {
    const d = doorRect(room);
    stat.add(mats.wall, worldUV(boxMM([d.x0, DOOR_H, d.z0], [d.x1, HALL_CEILING_Y, d.z1], tintAt(room.door.x, room.rect.z1 - 0.1)), 3.2));
    stat.add(mats.vc,
      boxMM([d.x0, 0, d.z0], [d.x0 + 0.06, DOOR_H, d.z1], frame),
      boxMM([d.x1 - 0.06, 0, d.z0], [d.x1, DOOR_H, d.z1], frame),
      boxMM([d.x0, DOOR_H - 0.06, d.z0], [d.x1, DOOR_H, d.z1], frame),
    );
  }
  const e = BACK_EXIT.rect;
  stat.add(mats.wall, worldUV(boxMM([e.x0, ROLLER_H, e.z0], [e.x1, HALL_CEILING_Y, e.z1], 0xb4b4ae), 3.2));
  // Roller housing (the drum) inside the bay, above the opening.
  stat.add(mats.metal, boxMM([e.x0 - 0.1, ROLLER_H, e.z1], [e.x1 + 0.1, ROLLER_H + 0.38, e.z1 + 0.22], 0x6a6e70));
  // Shutter drum and a curb mark at the front.
  const s = FRONT_SHUTTER.rect;
  stat.add(mats.metal, boxMM([s.x0 - 0.1, SHUTTER_H, s.z0 - 0.22], [s.x1 + 0.1, SHUTTER_H + 0.4, s.z0], 0x5a5e60));
  void toRect;
}
