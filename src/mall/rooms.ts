import * as THREE from "three";
import { BACK_EXIT, ROOMS, ROOM_CEILING_Y, roomById, type RoomId } from "./layout";
import { BuildCtx } from "./ctx";
import { box, boxMM, boxY, cyl, paint } from "./gb";
import { seededRandom } from "../world/random";

/** Metal locker bank on the staff room's west wall: 5 lockers, 0.6 m wide each. Lockers 2 and 4 (0-based 1, 3) are the hide spots. */
export const LOCKERS = { x0: -15.85, x1: -15.35, zFirst: -14.4, width: 0.6, count: 5, height: 1.9 };
/** Toilet stalls: partitions every 1.6 m, doors on the z = -14.4 line. */
export const STALLS = { xs: [-9.4, -7.8, -6.2, -4.6], z0: -16, z1: -14.4, height: 1.95, floorGap: 0.15 };

type Geos = THREE.BufferGeometry[];

const STEEL = 0x8c9296;
const BOX = 0xa07a4c;

function chair(out: Geos, x: number, z: number, rotY: number, color = 0x3a3e44): void {
  // Local frame: faces +Z when rotY = 0. Seat 0.45 high.
  const at = (lx: number, lz: number): [number, number] => [x + lx * Math.cos(rotY) + lz * Math.sin(rotY), z - lx * Math.sin(rotY) + lz * Math.cos(rotY)];
  out.push(boxY(0.42, 0.05, 0.42, x, 0.45, z, rotY, color));
  const [bx, bz] = at(0, -0.2);
  out.push(boxY(0.42, 0.45, 0.04, bx, 0.72, bz, rotY, color));
  for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
    const [px, pz] = at(lx, lz);
    out.push(cyl(0.015, 0.45, px, 0.225, pz, 0x2a2c2e, 4));
  }
}

function crate(out: Geos, x: number, y: number, z: number, w: number, d: number, h: number, color: number): void {
  out.push(box(w, h, d, x, y + h / 2, z, color));
  out.push(box(w + 0.01, 0.03, d + 0.01, x, y + h - 0.015, z, 0x181818, 1));
}

/** Pallet 1.2 x 1.2: slats on runners, 0.14 high. */
function pallet(out: Geos, cx: number, cz: number, w = 1.2, d = 1.2): void {
  for (const dz of [-d / 2 + 0.06, 0, d / 2 - 0.06]) out.push(box(w, 0.08, 0.1, cx, 0.04, cz + dz, 0x8a6a40));
  for (let i = 0; i < 5; i++) out.push(box(w, 0.02, 0.14, cx, 0.09 + 0.01, cz - d / 2 + 0.08 + i * ((d - 0.16) / 4), 0x9a7a4c));
  for (let i = 0; i < 3; i++) out.push(box(0.1, 0.1, d, cx - w / 2 + 0.06 + i * (w / 2 - 0.06), 0.05, cz, 0x7a5a38));
}

/** Open-top cardboard carton: four walls and a floor. */
function openBox(out: Geos, x: number, y: number, z: number, w: number, d: number, h: number, color = BOX): void {
  out.push(box(w, h, 0.02, x, y + h / 2, z - d / 2, color), box(w, h, 0.02, x, y + h / 2, z + d / 2, color));
  out.push(box(0.02, h, d, x - w / 2, y + h / 2, z, color, 0.9), box(0.02, h, d, x + w / 2, y + h / 2, z, color, 0.9));
  out.push(box(w, 0.015, d, x, y + 0.0075, z, color, 0.8));
}

/** Pallet rack: posts and boards, open on the +Z side. */
function rack(out: Geos, x0: number, x1: number, z0: number, z1: number, boards: number[], axis: "x" | "z"): void {
  const t = 0.05;
  for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) out.push(box(t, boards[boards.length - 1] + 0.3, t, px, (boards[boards.length - 1] + 0.3) / 2, pz, 0x2a5a8a));
  for (const y of boards) out.push(box(x1 - x0, 0.04, z1 - z0, (x0 + x1) / 2, y - 0.02, (z0 + z1) / 2, STEEL));
  void axis;
}

export function buildRooms(c: BuildCtx): void {
  const { mats, stat } = c;
  const rand = seededRandom(777);
  const v: Geos = [];
  const m: Geos = [];
  const lamps: Geos = [];
  const lamp = (x: number, z: number, w = 0.9, d = 0.2) => lamps.push(box(w, 0.04, d, x, ROOM_CEILING_Y - 0.03, z, 0xffffff));

  loading(c, v, m, lamp, rand);
  staff(c, v, m, lamp);
  toilets(c, v, m, lamp);
  storage(c, v, m, lamp, rand);
  office(c, v, m, lamp);
  security(c, v, m, lamp);
  cold(c, v, m, lamp, rand);

  stat.add(mats.vc, ...v);
  stat.add(mats.metal, ...m);
  stat.add(mats.lamp, ...lamps.map((g) => paint(g, 0xffffff)));
  void roomById;
}

type LampFn = (x: number, z: number, w?: number, d?: number) => void;

function loading(c: BuildCtx, v: Geos, m: Geos, lamp: LampFn, rand: () => number): void {
  pallet(v, -20.1, -12);
  // A low load: cartons on the pallet, top at y 0.30 (the key lies there).
  v.push(box(1.1, 0.16, 1.1, -20.1, 0.22, -12, 0xb08a58), box(1.12, 0.012, 0.1, -20.1, 0.3, -12, 0x8a6a40));
  c.solid({ x0: -20.7, x1: -19.5, z0: -12.6, z1: -11.4 });
  pallet(v, -20.9 + 0.4, -14.9, 1.2, 1.2);
  v.push(box(1.1, 1.0, 1.1, -20.5, 0.65, -14.9, 0xa88252), box(1.12, 0.02, 1.12, -20.5, 0.4, -14.9, 0xd8d8d0), box(1.12, 0.02, 1.12, -20.5, 0.8, -14.9, 0xd8d8d0));
  c.solid({ x0: -21.1, x1: -19.9, z0: -15.5, z1: -14.3 });
  // Cage trolley: a wire box on wheels.
  const cx = -17.4;
  const cz = -13;
  m.push(box(1.1, 0.04, 0.9, cx, 0.18, cz, 0x9a9ea0), box(0.03, 1.6, 0.03, cx - 0.55, 0.98, cz - 0.45, 0x9a9ea0), box(0.03, 1.6, 0.03, cx + 0.55, 0.98, cz - 0.45, 0x9a9ea0),
    box(0.03, 1.6, 0.03, cx - 0.55, 0.98, cz + 0.45, 0x9a9ea0), box(0.03, 1.6, 0.03, cx + 0.55, 0.98, cz + 0.45, 0x9a9ea0));
  for (let y = 0.5; y < 1.8; y += 0.3) m.push(box(1.1, 0.012, 0.012, cx, y, cz - 0.45, 0x9a9ea0), box(1.1, 0.012, 0.012, cx, y, cz + 0.45, 0x9a9ea0), box(0.012, 0.012, 0.9, cx - 0.55, y, cz, 0x9a9ea0), box(0.012, 0.012, 0.9, cx + 0.55, y, cz, 0x9a9ea0));
  v.push(box(0.9, 0.5, 0.6, cx, 0.5, cz, 0x7a5a38, 0.9));
  c.solid({ x0: cx - 0.58, x1: cx + 0.58, z0: cz - 0.48, z1: cz + 0.48 });
  // Barrels by the east wall.
  for (const [bx, bz] of [[-16.6, -10.3], [-16.6, -10.95]]) {
    v.push(cyl(0.28, 0.9, bx, 0.45, bz, 0x2a4a7a, 10));
    v.push(cyl(0.285, 0.04, bx, 0.7, bz, 0x1a2c4a, 10));
  }
  c.solidAt(-16.6, -10.62, 0.3, 0.62);
  // Shelf of tools on the east wall.
  rack(m, -16.5, -16.2, -15.7, -14.1, [0.6, 1.2, 1.8], "z");
  for (let i = 0; i < 6; i++) v.push(box(0.18, 0.18, 0.22, -16.35, 0.7 + (i % 3) * 0.6, -15.5 + Math.floor(i / 3) * 0.7 + rand() * 0.1, BOX));
  c.solid({ x0: -16.55, x1: -16.15, z0: -15.75, z1: -14.05 });
  // Hazard stripe at the roller door.
  const e = BACK_EXIT.rect;
  for (let i = 0; i < 6; i++) v.push(box(0.25, 0.006, 0.4, e.x0 + 0.25 + i * 0.5, 0.003, e.z1 + 0.5, i % 2 ? 0x1a1a14 : 0xd4b020));
  lamp(-19, -12.5, 0.5, 0.5);
}

function staff(c: BuildCtx, v: Geos, m: Geos, lamp: LampFn): void {
  const L = LOCKERS;
  const zEnd = L.zFirst + L.width * L.count;
  const green = 0x6a8a7a;
  // Hollow lockers: back, top, bottom, a shelf, dividers. Doors are added by actors (hide) and below (decor).
  m.push(boxMM([L.x0, 0, L.zFirst], [L.x0 + 0.03, L.height, zEnd], green, 0.8));
  m.push(boxMM([L.x0, L.height - 0.03, L.zFirst], [L.x1, L.height, zEnd], green), boxMM([L.x0, 0.1, L.zFirst], [L.x1, 0.13, zEnd], green, 0.8));
  for (let i = 0; i <= L.count; i++) m.push(boxMM([L.x0, 0.1, L.zFirst + i * L.width - 0.015], [L.x1, L.height, L.zFirst + i * L.width + 0.015], green, 0.85));
  for (let i = 0; i < L.count; i++) {
    const zc = L.zFirst + (i + 0.5) * L.width;
    m.push(box(0.4, 0.02, 0.5, (L.x0 + L.x1) / 2 + 0.03, 1.55, zc, green)); // hat shelf
    if (i !== 1 && i !== 3) {
      m.push(box(0.02, L.height - 0.1, L.width - 0.03, L.x1 - 0.01, 1.0, zc, 0x7a9a8a));
      m.push(box(0.03, 0.12, 0.03, L.x1 + 0.01, 1.0, zc + 0.2, 0x2a2c2e));
    }
  }
  c.solid({ x0: L.x0, x1: L.x1, z0: L.zFirst, z1: zEnd }, true);

  // Table (top is a little bigger than its collider: the clerk... the listener's patrol point is 0.3 m from the edge).
  v.push(box(1.8, 0.04, 0.9, -13, 0.75, -13.2, 0x8a6a46), ...[[-13.8, -13.6], [-12.2, -13.6], [-13.8, -12.85], [-12.2, -12.85]].map(([x, z]) => box(0.05, 0.73, 0.05, x, 0.365, z, 0x2a2a2c)));
  v.push(box(0.1, 0.1, 0.1, -12.5, 0.82, -13.3, 0xd8d4c4), cyl(0.04, 0.1, -13.6, 0.82, -13.4, 0x8a2a22, 8));
  c.solid({ x0: -13.9, x1: -12.1, z0: -13.65, z1: -12.81 });
  chair(v, -13.5, -14.1, Math.PI, 0x4a5a6a);
  chair(v, -12.5, -14.1, Math.PI, 0x6a4a4a);
  chair(v, -14.35, -13.2, -Math.PI / 2, 0x4a5a6a);
  chair(v, -11.7, -13.2, Math.PI / 2, 0x4a5a6a);

  // Kitchenette on the north wall: counter, kettle, microwave; fridge in the corner.
  m.push(box(1.7, 0.9, 0.55, -11.75, 0.45, -15.72, 0xb8bab4));
  v.push(box(1.7, 0.04, 0.58, -11.75, 0.92, -15.71, 0x2a2a2a), cyl(0.09, 0.2, -12.4, 1.04, -15.7, 0xb0b4b8, 8), box(0.4, 0.25, 0.3, -11.3, 1.06, -15.75, 0xc8c8c0));
  c.solid({ x0: -12.6, x1: -10.9, z0: -16, z1: -15.45 });
  m.push(box(0.75, 1.75, 0.75, -10.5, 0.875, -15.55, 0xe4e6e2));
  v.push(box(0.02, 0.5, 0.03, -10.12, 1.2, -15.2, 0x6a6c6a));
  c.solid({ x0: -10.9, x1: -10.15, z0: -15.95, z1: -15.15 });
  // Sofa on the east wall.
  v.push(box(0.8, 0.4, 1.6, -10.55, 0.2, -11.9, 0x5a4a52), box(0.25, 0.5, 1.6, -10.3, 0.65, -11.9, 0x4a3a42), box(0.15, 0.3, 1.6, -10.6, 0.55, -11.9, 0x5a4a52, 0.9));
  c.solid({ x0: -10.95, x1: -10.15, z0: -12.7, z1: -11.1 });
  // Notice board and a calendar on the back wall.
  v.push(box(1.1, 0.7, 0.03, -13.8, 1.6, -15.985, 0x9a7a52), box(0.25, 0.3, 0.01, -14.1, 1.65, -15.965, 0xe8e4d0), box(0.3, 0.2, 0.01, -13.6, 1.55, -15.965, 0xd8c0b0));
  lamp(-13, -12.8, 1.0, 0.25);
}

function toilets(c: BuildCtx, v: Geos, m: Geos, lamp: LampFn): void {
  const S = STALLS;
  const panel = 0x7a9aa0;
  for (const x of S.xs) {
    m.push(box(0.05, S.height - S.floorGap, S.z1 - S.z0, x, (S.height + S.floorGap) / 2, (S.z0 + S.z1) / 2, panel));
    c.solid({ x0: x - 0.03, x1: x + 0.03, z0: S.z0, z1: S.z1 }, true);
  }
  for (let i = 0; i < 3; i++) {
    const x = (S.xs[i] + S.xs[i + 1]) / 2;
    v.push(cyl(0.2, 0.4, x, 0.2, -15.6, 0xe8ecec, 10), box(0.42, 0.04, 0.5, x, 0.42, -15.6, 0xdcdcd4), box(0.42, 0.5, 0.18, x, 0.65, -15.88, 0xe8ecec));
    m.push(cyl(0.012, 0.3, x + 0.55, 0.9, -15.95, 0xaaaaaa, 4)); // paper holder
    // Door: hinge side post and the top rail (the leaf itself is a separate object, see actors.ts).
    c.solid({ x0: S.xs[i] + 0.03, x1: S.xs[i + 1] - 0.03, z0: S.z1 - 0.06, z1: S.z1 + 0.02 }, true);
  }
  // Sinks on the east wall: counter with two basins, taps, mirror (MIRROR_toilets is made in actors.ts).
  v.push(box(0.5, 0.82, 2.0, -3.4, 0.41, -11.5, 0xc8ccc8), box(0.52, 0.04, 2.02, -3.4, 0.84, -11.5, 0xe8ece8));
  for (const z of [-11.95, -11.05]) {
    v.push(box(0.32, 0.1, 0.34, -3.45, 0.86, z, 0xf0f2f0), cyl(0.012, 0.16, -3.2, 0.95, z, 0xb0b4b8, 6));
  }
  c.solid({ x0: -3.65, x1: -3.15, z0: -12.5, z1: -10.5 });
  v.push(box(0.4, 0.5, 0.2, -3.25, 1.35, -9.6, 0xdcdcd4)); // hand dryer by the door
  v.push(cyl(0.18, 0.5, -9.5, 0.25, -10.2, 0x3a3e40, 8)); // bin
  c.solidAt(-9.5, -10.2, 0.2, 0.2);
  lamp(-6.5, -12.5, 1.2, 0.2);
}

function storage(c: BuildCtx, v: Geos, m: Geos, lamp: LampFn, rand: () => number): void {
  rack(m, -2.8, -2.35, -15.4, -11.0, [0.4, 0.9, 1.4, 1.9], "z");
  for (let i = 0; i < 12; i++) {
    const y = [0.4, 0.9, 1.4][i % 3];
    crate(v, -2.57, y, -15.1 + Math.floor(i / 3) * 1.0, 0.4, 0.8, 0.35, rand() > 0.5 ? BOX : 0x8a6a42);
  }
  c.solid({ x0: -2.85, x1: -2.3, z0: -15.45, z1: -10.95 });
  // Back rack: the key sits in an open box on the third board (top y 1.19).
  rack(m, 0.8, 2.6, -16, -14.9, [0.35, 0.75, 1.19, 1.65], "x");
  openBox(v, 1.5, 1.19, -15.2, 0.5, 0.45, 0.28);
  for (const [x, y] of [[1.0, 0.35], [2.1, 0.35], [1.0, 0.75], [2.1, 0.75], [2.1, 1.19]]) v.push(box(0.5, 0.3, 0.6, x, y + 0.15, -15.4, BOX));
  c.solid({ x0: 0.75, x1: 2.65, z0: -16, z1: -14.85 });
  // Box stacks in the north-west corner.
  v.push(box(0.9, 0.5, 0.7, -1.7, 0.25, -15.5, BOX), box(0.7, 0.45, 0.6, -1.7, 0.725, -15.5, 0x8a6a42), box(0.8, 0.5, 0.6, -0.6, 0.25, -15.6, 0x9a7a4a));
  c.solid({ x0: -2.15, x1: -1.25, z0: -15.85, z1: -15.15 });
  c.solid({ x0: -1.0, x1: -0.2, z0: -15.9, z1: -15.3 });
  // Ladder leaning on the east wall (thin, no collider).
  for (const z of [-13.2, -12.8]) {
    const g = new THREE.BoxGeometry(0.04, 2.3, 0.04);
    g.rotateZ(-0.19);
    g.translate(2.62, 1.15, z);
    m.push(paint(g, 0xc8a030));
  }
  for (let i = 0; i < 6; i++) {
    const y = 0.35 + i * 0.35;
    m.push(box(0.025, 0.025, 0.4, 2.4 + 0.192 * y, y, -13, 0xc8a030));
  }
  lamp(0, -12.5, 1.0, 0.2);
}

function office(c: BuildCtx, v: Geos, m: Geos, lamp: LampFn): void {
  v.push(box(1.4, 0.04, 0.7, 6, 0.75, -13.65, 0x7a5a3c), box(0.04, 0.73, 0.66, 5.32, 0.365, -13.65, 0x4a3a2c), box(0.04, 0.73, 0.66, 6.68, 0.365, -13.65, 0x4a3a2c), box(1.4, 0.5, 0.03, 6, 0.5, -13.98, 0x4a3a2c));
  v.push(box(0.42, 0.3, 0.04, 5.7, 1.0, -13.85, 0x15181a), box(0.08, 0.1, 0.06, 5.7, 0.84, -13.85, 0x2a2a2c), box(0.4, 0.02, 0.14, 5.7, 0.78, -13.5, 0x2a2a2c), box(0.2, 0.4, 0.4, 6.5, 0.2, -13.9, 0x2a2a2c));
  v.push(box(0.26, 0.012, 0.2, 6.2, 0.776, -13.45, 0xdcd8c8), box(0.22, 0.012, 0.18, 6.3, 0.79, -13.4, 0xd4d0c0), cyl(0.05, 0.1, 6.55, 0.82, -13.6, 0x8a2a22, 8));
  c.solid({ x0: 5.3, x1: 6.7, z0: -14, z1: -13.3 });
  chair(v, 6, -14.6, 0, 0x2a3a4a);
  // Filing cabinets on the east wall.
  for (let i = 0; i < 3; i++) {
    m.push(box(0.45, 1.3, 0.8, 8.6, 0.65, -15.45 + i * 0.85, 0x8a9094));
    for (const y of [0.3, 0.65, 1.0]) v.push(box(0.02, 0.2, 0.7, 8.37, y, -15.45 + i * 0.85, 0x6a6e72), box(0.02, 0.03, 0.2, 8.35, y + 0.05, -15.45 + i * 0.85, 0x2a2a2a));
  }
  c.solid({ x0: 8.35, x1: 8.85, z0: -15.9, z1: -13.4 });
  // Bookshelf on the west wall.
  m.push(box(0.3, 1.8, 2.2, 3.35, 0.9, -14.1, 0x6a4a30));
  for (let y = 0.3; y < 1.8; y += 0.4) for (let i = 0; i < 9; i++) v.push(box(0.2, 0.28, 0.07, 3.4, y + 0.14, -15.0 + i * 0.2, [0x6a2a2a, 0x2a4a6a, 0x4a6a3a, 0x8a7a4a][(i + Math.floor(y * 3)) % 4]));
  c.solid({ x0: 3.15, x1: 3.5, z0: -15.25, z1: -12.95 });
  v.push(cyl(0.18, 0.5, 8.4, 0.25, -10.4, 0x3a5a3a, 8), cyl(0.04, 0.3, 8.4, 0.65, -10.4, 0x3a5a3a, 6)); // plant
  c.solidAt(8.4, -10.4, 0.2, 0.2);
  v.push(box(0.5, 0.36, 0.02, 4.6, 1.7, -15.985, 0x3a2a1a), box(0.4, 0.26, 0.01, 4.6, 1.7, -15.97, 0xe8e0c8)); // certificate
  lamp(6, -12.5, 1.0, 0.25);
}

function security(c: BuildCtx, v: Geos, m: Geos, lamp: LampFn): void {
  m.push(box(3.4, 0.04, 1.1, 12, 0.92, -15.45, 0x44484c), box(3.3, 0.9, 1.0, 12, 0.45, -15.45, 0x2a2e32));
  v.push(box(0.5, 0.02, 0.2, 11, 0.95, -15.2, 0x2a2a2c), box(0.2, 0.06, 0.12, 13.2, 0.97, -15.5, 0x1a1a1a)); // keyboard, a switch panel
  c.solid({ x0: 10.3, x1: 13.7, z0: -16, z1: -14.9 });
  chair(v, 12, -14.3, Math.PI, 0x2a2e34);
  // Monitor wall frame (the screens are in actors.ts so they can follow the power).
  m.push(box(3.4, 1.55, 0.06, 12, 1.65, -15.96, 0x18191c));
  // A side table with a dead radio and a cold mug.
  v.push(box(0.5, 0.04, 0.5, 14.4, 0.7, -12.2, 0x5a4a38), box(0.04, 0.68, 0.04, 14.2, 0.34, -12.4, 0x2a2a2a), box(0.04, 0.68, 0.04, 14.6, 0.34, -12.0, 0x2a2a2a), box(0.2, 0.12, 0.08, 14.4, 0.78, -12.2, 0x3a3a3e));
  c.solid({ x0: 14.15, x1: 14.65, z0: -12.45, z1: -11.95 });
  lamp(12, -13, 0.9, 0.2);
}

function cold(c: BuildCtx, v: Geos, m: Geos, lamp: LampFn, rand: () => number): void {
  const blue = 0x2f6a9a;
  const grey = 0x7a8a92;
  // Stack A: three high, top y 0.9 (the key lies on it).
  for (let i = 0; i < 3; i++) crate(v, 19.5, i * 0.3, -14.5, 1.1, 0.8, 0.3, i % 2 ? grey : blue);
  c.solid({ x0: 18.95, x1: 20.05, z0: -14.9, z1: -14.1 });
  for (let i = 0; i < 4; i++) crate(v, 21.35, i * 0.3, -15.3, 1.2, 0.9, 0.3, i % 2 ? blue : grey);
  c.solid({ x0: 20.75, x1: 21.95, z0: -15.75, z1: -14.85 });
  for (let i = 0; i < 2; i++) crate(v, 15.8, i * 0.3, -15.2, 1.1, 0.9, 0.3, grey);
  c.solid({ x0: 15.25, x1: 16.35, z0: -15.65, z1: -14.75 });
  // Shelving on the east wall with frozen sacks.
  rack(m, 21.55, 21.95, -13.6, -11.2, [0.5, 1.0, 1.5], "z");
  for (let i = 0; i < 6; i++) v.push(box(0.3, 0.3, 0.5, 21.75, 0.65 + (i % 3) * 0.5 - 0.15, -13.2 + Math.floor(i / 3) * 1.2 + rand() * 0.2, 0xdce4e8));
  c.solid({ x0: 21.5, x1: 21.98, z0: -13.65, z1: -11.15 });
  // Frost on the floor along the walls (thin pale patches).
  for (let i = 0; i < 9; i++) v.push(box(0.8 + rand() * 0.8, 0.004, 0.5 + rand() * 0.6, 16 + rand() * 5.5, 0.003, -15.6 + rand() * 6, 0xdce8f0));
  // Evaporator on the ceiling.
  m.push(box(1.0, 0.3, 0.6, 18.8, ROOM_CEILING_Y - 0.17, -13.2, 0x9aa0a4), cyl(0.2, 0.02, 18.8, ROOM_CEILING_Y - 0.33, -13.2, 0x2a2c2e, 12));
  lamp(18.5, -11.5, 0.8, 0.2);
}
export const ROOM_LIST: readonly RoomId[] = ROOMS.map((r) => r.id);
