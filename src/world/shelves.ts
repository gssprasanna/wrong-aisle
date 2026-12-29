import * as THREE from "three";
import { box } from "./geo";
import { CATEGORY_TYPES, PRODUCTS, placeProduct, toWhiteSwatch, type Category } from "./products";
import { planProducts, type BoardSpec } from "./productsLayout";

/** Board tops from the floor. The bottom board is the base ledge: it sticks out in front of the unit. */
export const BOARD_TOPS = [0.24, 0.7, 1.15, 1.6];
export const BOARD_SPECS: BoardSpec[] = [
  { top: 0.24, minH: 0.2, maxH: 0.44 },
  { top: 0.7, minH: 0.1, maxH: 0.42 },
  { top: 1.15, minH: 0, maxH: 0.38 },
  { top: 1.6, minH: 0, maxH: 0.32 },
];
/** How far the bottom board sticks out in front of a gondola face. */
export const LEDGE = 0.2;
const FRONT_INSET = 0.03;
export const SHELF_COLOR = 0x56606a;
const PRICE_STRIP = 0xe6dca0;

export interface FaceSpec {
  /** X of the shelf front. */
  frontX: number;
  /** +1: the body runs toward +X from the front; -1: toward -X. */
  sign: 1 | -1;
  /** Z of the end where the run starts; it runs toward -Z. */
  zStart: number;
  length: number;
  depth: number;
  height: number;
  stock: Category | "clothes";
  rand: () => number;
  /** Rows of products behind the front row. */
  rows?: number;
}

export interface FaceGeometry {
  frame: THREE.BufferGeometry[];
  items: THREE.BufferGeometry[];
}

/** One side of a gondola: frame, price strips and stock. Everything points at the shared atlas (white swatch for the frame). */
export function gondolaFace(s: FaceSpec): FaceGeometry {
  const { frontX, sign, zStart, length, depth, rand } = s;
  const backX = frontX + sign * depth;
  const midX = (frontX + backX) / 2;
  const zEnd = zStart - length;
  const midZ = (zStart + zEnd) / 2;
  const frame: THREE.BufferGeometry[] = [];
  const part = (w: number, h: number, d: number, x: number, y: number, z: number, color: number = SHELF_COLOR) =>
    frame.push(toWhiteSwatch(box(w, h, d, x, y, z, color)));

  part(depth, s.height, 0.04, midX, s.height / 2, zStart - 0.02);
  part(depth, s.height, 0.04, midX, s.height / 2, zEnd + 0.02);
  part(0.03, s.height, length, backX - sign * 0.015, s.height / 2, midZ, 0x3e464e);
  BOARD_TOPS.forEach((top, i) => {
    const lip = i === 0 ? LEDGE : 0;
    part(depth + lip, 0.03, length, midX - sign * (lip / 2), top - 0.015, midZ);
    part(0.02, 0.05, length, frontX - sign * (lip + 0.01), top - 0.04, midZ, PRICE_STRIP);
  });
  part(depth, 0.03, length, midX, s.height - 0.015, midZ);

  const items: THREE.BufferGeometry[] = [];
  if (s.stock === "clothes") {
    foldedClothes(s, items);
  } else {
    const plan = planProducts({
      zStart, length, boards: BOARD_SPECS, types: CATEGORY_TYPES[s.stock], rand, margin: 0.05,
      depth: depth - FRONT_INSET - 0.04, maxRows: s.rows ?? 1,
    });
    for (const p of plan) {
      const t = PRODUCTS[p.type];
      items.push(
        placeProduct(p.type, p.variant, {
          frontX: frontX + sign * (FRONT_INSET + p.row * (t.d + 0.01)),
          sign, y: p.top, z: p.z, turn: p.turn, k: 0.75 + rand() * 0.25,
        }),
      );
    }
  }
  return { frame, items };
}

const CLOTH_COLORS = [0x6a7a9a, 0x8a5a5a, 0x5a7a62, 0xa89a6a, 0x4a4e5a, 0x9a7a8a, 0x7a8a8a, 0xb0a8a0];

/** Stacks of folded clothes on every board. */
function foldedClothes(s: FaceSpec, out: THREE.BufferGeometry[]): void {
  const { frontX, sign, zStart, length, depth, rand } = s;
  const x = frontX + sign * (0.04 + (depth - 0.1) / 2);
  for (const top of BOARD_TOPS) {
    let z = zStart - 0.1;
    while (z > zStart - length + 0.5) {
      const w = 0.34 + rand() * 0.1;
      const n = 2 + Math.floor(rand() * 5);
      const color = CLOTH_COLORS[Math.floor(rand() * CLOTH_COLORS.length)];
      for (let i = 0; i < n; i++) {
        const k = 0.8 + rand() * 0.25;
        const g = box(depth - 0.12, 0.055, w, x, top + 0.0275 + i * 0.058, z - w / 2 + (rand() - 0.5) * 0.01, color, k);
        out.push(toWhiteSwatch(g));
      }
      z -= w + 0.04 + (rand() < 0.15 ? 0.25 : 0);
    }
  }
}
