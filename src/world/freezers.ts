import * as THREE from "three";
import { box, paint } from "./geo";
import { CATEGORY_TYPES, PRODUCTS, placeProduct, toWhiteSwatch } from "./products";
import { planProducts } from "./productsLayout";

const DOOR_BOTTOM = 0.14;
const DOOR_TOP = 1.92;
const TOP = 2.1;
const SHELVES = [0.5, 0.95, 1.4];
const FRONT_OFFSET = 0.12;

export interface FreezerRun {
  /** X of the glass. The body runs toward `sign` from there (-1 = toward -X). */
  frontX: number;
  sign: 1 | -1;
  zStart: number;
  length: number;
  depth: number;
  rand: () => number;
}

export interface FreezerGeometry {
  /** Frame, shelves and frozen goods (atlas material). */
  body: THREE.BufferGeometry[];
  /** Emissive strips between doors (vertex colour white). */
  glow: THREE.BufferGeometry[];
  /** One glass pane and one handle per door (handles go in `body`). */
  glass: THREE.BufferGeometry[];
}

/** A run of upright glass-door freezers along a wall, a door about 1 m wide each. */
export function freezerRun(f: FreezerRun): FreezerGeometry {
  const { frontX, sign, zStart, length, depth, rand } = f;
  const backX = frontX + sign * depth;
  const midX = (frontX + backX) / 2;
  const zEnd = zStart - length;
  const midZ = (zStart + zEnd) / 2;
  const doors = Math.round(length);
  const dw = length / doors;
  const steel = 0xb8c0c4;
  const dark = 0x23282b;

  const body: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry) => body.push(toWhiteSwatch(g));
  add(box(0.04, TOP, length, backX - sign * 0.02, TOP / 2, midZ, 0xdfe6e8));
  add(box(depth, TOP, 0.06, midX, TOP / 2, zStart - 0.03, steel));
  add(box(depth, TOP, 0.06, midX, TOP / 2, zEnd + 0.03, steel));
  add(box(depth, 0.3, length, midX, TOP - 0.15, midZ, steel));
  add(box(depth, DOOR_BOTTOM, length, midX, DOOR_BOTTOM / 2, midZ, dark));
  for (const top of SHELVES) add(box(depth - 0.1, 0.02, length - 0.1, midX, top, midZ, steel));

  const glow: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const gx = frontX + sign * 0.07;
  for (let i = 0; i <= doors; i++) {
    const z = zStart - i * dw;
    add(box(0.05, DOOR_TOP - DOOR_BOTTOM, 0.05, frontX - sign * 0.03, (DOOR_TOP + DOOR_BOTTOM) / 2, z, steel));
    const zz = Math.min(zStart - 0.05, Math.max(zEnd + 0.05, z));
    glow.push(paint(box(0.02, DOOR_TOP - DOOR_BOTTOM - 0.05, 0.03, gx, (DOOR_TOP + DOOR_BOTTOM) / 2, zz, 0xffffff), 0xffffff));
  }
  glow.push(paint(box(0.1, 0.02, length - 0.2, gx + sign * 0.03, DOOR_TOP - 0.03, midZ, 0xffffff), 0xffffff));
  for (let i = 0; i < doors; i++) {
    const zc = zStart - (i + 0.5) * dw;
    const g = new THREE.PlaneGeometry(dw - 0.08, DOOR_TOP - DOOR_BOTTOM);
    g.rotateY(-sign * (Math.PI / 2)); // normal toward the aisle
    g.translate(frontX - sign * 0.02, (DOOR_TOP + DOOR_BOTTOM) / 2, zc);
    glass.push(g);
    add(box(0.03, 0.5, 0.025, frontX - sign * 0.045, 1.05, zc + dw * 0.4, 0x15181a)); // handle
  }

  // Frozen goods behind the glass.
  const plan = planProducts({
    zStart, length,
    boards: [0.14, ...SHELVES].map((top) => ({ top: top + 0.01, minH: 0, maxH: 0.4 })).filter((b) => b.top <= 1.41),
    types: CATEGORY_TYPES.frozen, rand, margin: 0.12, depth: depth - FRONT_OFFSET - 0.06, maxRows: 2,
  });
  for (const p of plan) {
    const t = PRODUCTS[p.type];
    body.push(
      placeProduct(p.type, p.variant, {
        frontX: frontX + sign * (FRONT_OFFSET + p.row * (t.d + 0.01)),
        sign, y: p.top, z: p.z, turn: p.turn, k: 0.8 + rand() * 0.2,
      }),
    );
  }
  return { body, glow, glass };
}
