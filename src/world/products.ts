import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Product catalogue and low-poly product shapes. Pure geometry, no canvas, so it runs in Node tests.
 *
 * Every product is built in one frame: base at y 0, the FRONT plane at x 0, the body running +x
 * (away from the aisle), width along z, front face looking -x. shelves.ts rotates it for the left side.
 * UVs point into one shared atlas (see productTextures.ts): the front face gets its label cell,
 * every other face gets a plain colour swatch.
 */

export const ATLAS_W = 2048;
export const ATLAS_H = 1664;
export const CELL_W = 128;
export const CELL_H = 192;
export const CELL_COLS = 16;
export const SWATCH_Y = 1600; // swatch rows sit under the label cells (8 rows of 192)
export const SWATCH_SIZE = 32;
export const VARIANTS = 3;

export type Shape = "box" | "can" | "bottle" | "carton" | "jug" | "bag" | "jar" | "ball" | "plush";
export type Category = "dry" | "canned" | "drinks" | "snacks" | "household" | "frozen" | "food" | "home" | "toys" | "tech";
export type Picture =
  | "bowl" | "tomato" | "wheat" | "leaf" | "spiral" | "bean" | "fish" | "drop" | "bubbles"
  | "orange" | "chip" | "roll" | "jar" | "pizza" | "cone" | "pea" | "flake" | "cow" | "sack"
  | "star" | "bear" | "block" | "car" | "screen" | "wave" | "bolt" | "cup";

export interface ProductType {
  id: string;
  shape: Shape;
  /** Width (z), depth (x) and height (y) in metres. Round shapes use d as the diameter too. */
  w: number;
  d: number;
  h: number;
  word: string;
  picture: Picture;
  /** Three [base, accent] colour pairs, muted on purpose. */
  pals: readonly [number, number][];
}

const P = (
  id: string, shape: Shape, w: number, d: number, h: number, word: string, picture: Picture,
  pals: [number, number][],
): ProductType => ({ id, shape, w, d, h, word, picture, pals });

export const PRODUCTS: readonly ProductType[] = [
  P("cereal", "box", 0.19, 0.07, 0.3, "CEREAL", "bowl", [[0xc9a13a, 0x7a3b1c], [0x4f86a8, 0xe8d9a0], [0xb4503a, 0xf0e2b8]]),
  P("crackers", "box", 0.16, 0.05, 0.22, "CRACKERS", "wheat", [[0xb8864a, 0x5a3a1e], [0x8aa05a, 0x35461e], [0xc8c0a0, 0x7a2a22]]),
  P("pasta", "box", 0.1, 0.045, 0.27, "PASTA", "spiral", [[0xd8b83c, 0x9c2a24], [0xc9c2a8, 0x2f6a3a], [0xa8341f, 0xe6d08a]]),
  P("tea", "box", 0.08, 0.065, 0.12, "TEA", "leaf", [[0x2f6a4a, 0xd6c47a], [0x7a2f4a, 0xe8d8c0], [0x3a5f8a, 0xe0e0d0]]),
  P("rice", "bag", 0.17, 0.09, 0.28, "RICE", "sack", [[0xcfc6a8, 0x9a2e24], [0xd8d2c0, 0x2f5a8a], [0xb8a47a, 0x3a3a2a]]),
  P("soup", "can", 0.07, 0.07, 0.1, "SOUP", "tomato", [[0xb02a22, 0xe8e0cc], [0xc89a2a, 0x6a2a1a], [0x6a8a3a, 0xe8e0c8]]),
  P("beans", "can", 0.075, 0.075, 0.115, "BEANS", "bean", [[0xa8441e, 0xe8d49a], [0x3a6a8a, 0xe8e0cc], [0x8a2f2f, 0xd8c890]]),
  P("tuna", "can", 0.075, 0.075, 0.035, "TUNA", "fish", [[0x2f5f9a, 0xe8e0d0], [0x9a3a2a, 0xe0d8c0], [0x3a8a7a, 0xe8e0d0]]),
  P("sauce", "jar", 0.08, 0.08, 0.16, "SAUCE", "tomato", [[0xb02a1e, 0xe8d8a0], [0x8a6a2a, 0xe8e0c0], [0x5a7a2a, 0xe8e0c0]]),
  P("jam", "jar", 0.07, 0.07, 0.1, "JAM", "jar", [[0x7a2a5a, 0xe8d8e0], [0xa8301e, 0xe8e0c0], [0x3a4a7a, 0xe0e0d8]]),
  P("cola2l", "bottle", 0.105, 0.105, 0.33, "COLA", "bubbles", [[0x9a1e1e, 0xe8e0d0], [0x3a6a2a, 0xe0e8d0], [0xc87a1e, 0x3a2a1a]]),
  P("soda", "bottle", 0.065, 0.065, 0.21, "SODA", "bubbles", [[0x1f4a8a, 0xe8e8e0], [0xb02a22, 0xe8e0d0], [0x6a2a8a, 0xe0e0d0]]),
  P("water", "bottle", 0.09, 0.09, 0.28, "WATER", "drop", [[0x4a8ab0, 0xe8f0f0], [0x3a7a6a, 0xe8f0ec], [0x6a9ac0, 0xf0f0f0]]),
  P("juice", "carton", 0.095, 0.095, 0.26, "JUICE", "orange", [[0xd07a1e, 0x3a6a2a], [0xa8302a, 0xe8d8c0], [0xc8b02a, 0x4a6a2a]]),
  P("milk", "carton", 0.1, 0.1, 0.28, "MILK", "cow", [[0xe0ddd0, 0x2f5a9a], [0xd8d4c0, 0x9a2a2a], [0xc8d4c8, 0x3a6a4a]]),
  P("jug", "jug", 0.2, 0.12, 0.34, "WASH", "flake", [[0x2f7aa0, 0xe8e8d8], [0x4a9a5a, 0xe8e8d8], [0xc8c030, 0x2a4a8a]]),
  P("dish", "bottle", 0.07, 0.07, 0.22, "DISH", "bubbles", [[0x4a9a6a, 0xe8e8d0], [0xc8a02a, 0x3a5a2a], [0x6a8ac0, 0xf0f0e8]]),
  P("chips", "bag", 0.22, 0.06, 0.3, "CRISPS", "chip", [[0xc8a02a, 0x9a2a22], [0x3a7a4a, 0xe8e0a0], [0x9a2a3a, 0xe8d890]]),
  P("tissue", "box", 0.26, 0.13, 0.2, "TISSUE", "roll", [[0xdad6c8, 0x3a6aa0], [0xd8d0d4, 0x9a4a6a], [0xd0dcd0, 0x3a8a5a]]),
  P("pizza", "box", 0.3, 0.03, 0.3, "PIZZA", "pizza", [[0xb8402a, 0xe8d090], [0xc8a02a, 0x7a2a22], [0x4a6a3a, 0xe8d8a0]]),
  P("icecream", "jar", 0.13, 0.13, 0.12, "ICE CREAM", "cone", [[0xe0c8d0, 0x7a3a4a], [0xd8d0a8, 0x6a4a2a], [0x9ac0d0, 0x2a4a6a]]),
  P("frozenveg", "bag", 0.16, 0.05, 0.24, "PEAS", "pea", [[0x3a8a3a, 0xe8e8d0], [0xc8802a, 0x3a5a2a], [0x8aa83a, 0x4a2a1a]]),
  P("icebag", "bag", 0.22, 0.06, 0.3, "ICE", "flake", [[0xc8dce8, 0x2a5a8a], [0xd8e8f0, 0x3a6a9a], [0xb8d0e0, 0x2a4a7a]]),
  // Home: cleaning and kitchen.
  P("bleach", "bottle", 0.085, 0.085, 0.28, "BLEACH", "drop", [[0x2a5a9a, 0xe8e8e0], [0x4a8a5a, 0xe8e8e0], [0xc8c8d0, 0x2a4a8a]]),
  P("sponge", "box", 0.14, 0.05, 0.1, "SPONGE", "bubbles", [[0xc8b02a, 0x3a6a3a], [0x4a9aa0, 0xe8e0c0], [0xd07a3a, 0x3a3a2a]]),
  P("mugs", "box", 0.16, 0.1, 0.14, "MUGS", "cup", [[0xb85a3a, 0xe8d8b8], [0x3a6a8a, 0xe8e0d0], [0x6a8a4a, 0xe8e0c8]]),
  P("bulbs", "box", 0.1, 0.06, 0.12, "BULBS", "bolt", [[0xd8c83a, 0x2a2a2a], [0xe0e0d0, 0x3a5a8a], [0xc8802a, 0x2a2a2a]]),
  P("pans", "box", 0.3, 0.07, 0.3, "PAN SET", "cup", [[0x3a3a3e, 0xc83a2a], [0x6a6a70, 0xe8e0c0], [0x8a3a2a, 0xe8d8b8]]),
  // Toys.
  P("robot", "box", 0.2, 0.09, 0.28, "ROBO", "screen", [[0x2a6ab0, 0xe8c83a], [0xb8302a, 0xe0e0d0], [0x3a8a5a, 0xe8d03a]]),
  P("blocks", "box", 0.26, 0.1, 0.2, "BLOCKS", "block", [[0xd8a82a, 0x2a5a9a], [0xb8402a, 0xe8e0c0], [0x4a8a4a, 0xe8d03a]]),
  P("doll", "box", 0.14, 0.07, 0.3, "DOLL", "star", [[0xd070a0, 0xf0e0e8], [0x8a60b8, 0xf0e0f0], [0xe08a50, 0xf0e8d8]]),
  P("puzzle", "box", 0.3, 0.05, 0.22, "PUZZLE", "block", [[0x3a8a8a, 0xe8d03a], [0xc86a2a, 0x2a4a7a], [0x7a4a9a, 0xe8e0a0]]),
  P("racer", "box", 0.24, 0.1, 0.12, "RACER", "car", [[0xc8301e, 0xe8e0c0], [0x2a4a8a, 0xe8c83a], [0xd0a02a, 0x2a2a2a]]),
  P("plush", "plush", 0.22, 0.16, 0.26, "PLUSH", "bear", [[0xb08a5a, 0xe8d0b0], [0xd8a0b0, 0xf0e0e0], [0x8aa0c0, 0xe8e0d0]]),
  P("ball", "ball", 0.2, 0.2, 0.2, "BALL", "star", [[0xc8402a, 0xe8e0c8], [0x2a6ab0, 0xe8c83a], [0x4a9a4a, 0xe8e0c0]]),
  // Tech.
  P("phone", "box", 0.09, 0.04, 0.17, "PHONE", "screen", [[0x1e2a3a, 0x6a9ac0], [0x2a2a2e, 0xc8c8c0], [0x3a1e2a, 0xd0a0b0]]),
  P("tablet", "box", 0.2, 0.04, 0.28, "TABLET", "screen", [[0x2a3a4a, 0x8ab0d0], [0x30303a, 0xd0d0c8], [0x4a2a2a, 0xd0a090]]),
  P("speaker", "box", 0.12, 0.12, 0.2, "SPEAKER", "wave", [[0x2a2a2e, 0xc83a2a], [0x3a4a5a, 0xe0e0d0], [0x1e3a2a, 0xd0c880]]),
  P("radio", "box", 0.24, 0.1, 0.16, "RADIO", "wave", [[0x7a5a3a, 0xe0d0a0], [0x2a2a2e, 0xd0d0c0], [0xa8a8a0, 0x3a3a3a]]),
  P("camera", "box", 0.15, 0.08, 0.12, "CAM", "screen", [[0x3a3a3e, 0xc8c8c0], [0x2a3a5a, 0xe0e0d0], [0x5a2a2a, 0xe0c8b0]]),
  P("buds", "box", 0.1, 0.05, 0.12, "BUDS", "wave", [[0xe0e0dc, 0x3a3a3a], [0x2a2a2e, 0x6ab0a0], [0x8a2a4a, 0xe8e0e0]]),
  P("charger", "box", 0.08, 0.05, 0.16, "CHARGER", "bolt", [[0x2a2a2e, 0xe8c83a], [0xe0e0dc, 0x2a5a9a], [0x3a5a3a, 0xe0e0c0]]),
];

const idx = (id: string) => PRODUCTS.findIndex((p) => p.id === id);
const ids = (...names: string[]) => names.map(idx);

/** Product type indexes per shelf category. */
export const CATEGORY_TYPES: Record<Category, number[]> = {
  food: ids("cereal", "crackers", "pasta", "rice", "soup", "beans", "tuna", "sauce", "jam", "chips", "tea"),
  home: ids("jug", "tissue", "dish", "bleach", "sponge", "mugs", "bulbs", "pans"),
  toys: ids("robot", "blocks", "doll", "puzzle", "racer", "plush", "ball"),
  tech: ids("phone", "tablet", "speaker", "radio", "camera", "buds", "charger"),
  dry: ids("cereal", "crackers", "pasta", "tea", "rice"),
  canned: ids("soup", "beans", "tuna", "sauce", "jam"),
  drinks: ids("cola2l", "soda", "water", "juice", "milk"),
  snacks: ids("chips", "crackers", "cereal", "soda", "chips"),
  household: ids("jug", "tissue", "dish"),
  frozen: ids("pizza", "icecream", "frozenveg", "icebag"),
};
export const SHELF_CATEGORIES: readonly Category[] = ["dry", "canned", "drinks", "snacks", "household"];

export const BRANDS = [
  "MORNFIELD", "KETTLEBROOK", "PALE HOLLOW", "GREYWICK", "DUNMORE", "SUNFOLD", "MARROW & CO", "ASHGROVE",
  "TINSLEY", "VERDANE", "COBBLETON", "FENWICK", "LOWMOOR", "PENNYROYAL", "HARROW", "OLDGATE",
];

/** Atlas cell number of one type and colour variant. */
export const cellIndex = (type: number, variant: number) => type * VARIANTS + variant;
export const cellOrigin = (i: number) => ({ x: (i % CELL_COLS) * CELL_W, y: Math.floor(i / CELL_COLS) * CELL_H });
export const brandOf = (type: number, variant: number) => BRANDS[(type * 5 + variant * 3) % BRANDS.length];

/** Swatch block origin of cell i: main colour on the left half, accent on the right. */
export function swatchOrigin(i: number): { x: number; y: number } {
  return { x: (i % 64) * SWATCH_SIZE, y: SWATCH_Y + Math.floor(i / 64) * SWATCH_SIZE };
}

interface Front {
  u0: number;
  u1: number;
  vTop: number;
  vBot: number;
}
type Solid = [number, number];

const frontUV = (i: number): Front => {
  const o = cellOrigin(i);
  return {
    u0: (o.x + 2) / ATLAS_W,
    u1: (o.x + CELL_W - 2) / ATLAS_W,
    vTop: 1 - (o.y + 2) / ATLAS_H,
    vBot: 1 - (o.y + CELL_H - 2) / ATLAS_H,
  };
};
const swatchUV = (i: number, accent: boolean): Solid => {
  const o = swatchOrigin(i);
  return [(o.x + (accent ? 24 : 8)) / ATLAS_W, 1 - (o.y + SWATCH_SIZE / 2) / ATLAS_H];
};

/** The physical size of the label face, so the canvas can be drawn at the right aspect. */
export function faceSize(t: ProductType): { w: number; h: number; wrap: boolean } {
  const hk = { box: 1, can: 1, bottle: 0.6, carton: 0.78, jug: 0.72, bag: 0.94, jar: 0.82, ball: 1, plush: 1 }[t.shape];
  const round = t.shape === "can" || t.shape === "bottle" || t.shape === "jar" || t.shape === "ball";
  return { w: round ? Math.PI * t.w : t.w, h: t.h * hk, wrap: round };
}

function setUV(g: THREE.BufferGeometry, fn: (i: number) => Solid): THREE.BufferGeometry {
  const n = g.getAttribute("position").count;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const [u, v] = fn(i);
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g.index ? g.toNonIndexed() : g;
}

/** Box with its front plane at x0. The front face gets the label. */
function boxPart(w: number, d: number, h: number, x0: number, y0: number, zc: number, front: Front | null, solid: Solid) {
  const g = new THREE.BoxGeometry(d, h, w);
  g.translate(x0 + d / 2, y0 + h / 2, zc);
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  return setUV(g, (i) => {
    if (!front || n.getX(i) > -0.5) return solid;
    return [
      front.u0 + ((p.getZ(i) - (zc - w / 2)) / w) * (front.u1 - front.u0),
      front.vBot + ((p.getY(i) - y0) / h) * (front.vTop - front.vBot),
    ];
  });
}

/** Upright (frustum) cylinder. The label wraps the whole side, centred on the front. */
function cylPart(rTop: number, rBot: number, h: number, cx: number, y0: number, front: Front | null, solid: Solid) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, 8, 1, false, Math.PI / 2, Math.PI * 2);
  g.translate(cx, y0 + h / 2, 0);
  const n = g.getAttribute("normal");
  const uv = g.getAttribute("uv");
  return setUV(g, (i) => {
    if (!front || Math.abs(n.getY(i)) > 0.5) return solid;
    return [front.u0 + uv.getX(i) * (front.u1 - front.u0), front.vBot + uv.getY(i) * (front.vTop - front.vBot)];
  });
}

/** A squashed sphere in one plain colour (plush bodies, balls). Centre at (cx, cy, 0). */
function blobPart(rx: number, ry: number, rz: number, cx: number, cy: number, solid: Solid) {
  const g = new THREE.SphereGeometry(1, 8, 6);
  g.scale(rx, ry, rz);
  g.translate(cx, cy, 0);
  return setUV(g, () => solid);
}

/** Triangular prism for a carton's gable top: ridge along z. */
function prismPart(w: number, d: number, gh: number, x0: number, y0: number, solid: Solid) {
  const A = [x0, y0], B = [x0 + d, y0], C = [x0 + d / 2, y0 + gh];
  const z0 = -w / 2, z1 = w / 2;
  const centre = new THREE.Vector3(x0 + d / 2, y0 + gh / 3, 0);
  const pos: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => {
    const pa = new THREE.Vector3(a[0], a[1], a[2]);
    const pb = new THREE.Vector3(b[0], b[1], b[2]);
    const pc = new THREE.Vector3(c[0], c[1], c[2]);
    const nrm = pb.clone().sub(pa).cross(pc.clone().sub(pa));
    if (nrm.dot(pa.clone().sub(centre)) < 0) pos.push(...a, ...c, ...b);
    else pos.push(...a, ...b, ...c);
  };
  const quad = (a: number[], b: number[], c: number[], e: number[]) => (tri(a, b, c), tri(a, c, e));
  quad([A[0], A[1], z0], [A[0], A[1], z1], [C[0], C[1], z1], [C[0], C[1], z0]);
  quad([B[0], B[1], z0], [C[0], C[1], z0], [C[0], C[1], z1], [B[0], B[1], z1]);
  tri([A[0], A[1], z0], [B[0], B[1], z0], [C[0], C[1], z0]);
  tri([A[0], A[1], z1], [B[0], B[1], z1], [C[0], C[1], z1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return setUV(g, () => solid);
}

const cache = new Map<number, THREE.BufferGeometry>();

/** One product (type, colour variant) as a single non-indexed geometry. Cached: clone before you move it. */
export function productGeometry(type: number, variant: number): THREE.BufferGeometry {
  const key = cellIndex(type, variant);
  const hit = cache.get(key);
  if (hit) return hit;
  const t = PRODUCTS[type];
  const front = frontUV(key);
  const main = swatchUV(key, false);
  const acc = swatchUV(key, true);
  const { w, d, h } = t;
  const r = w / 2;
  const cx = d / 2;
  let parts: THREE.BufferGeometry[];
  switch (t.shape) {
    case "box":
      parts = [boxPart(w, d, h, 0, 0, 0, front, main)];
      break;
    case "can":
      parts = [
        cylPart(r, r, h, cx, 0, front, main),
        cylPart(r * 1.03, r * 1.03, 0.006, cx, 0, null, acc),
        cylPart(r * 1.03, r * 1.03, 0.006, cx, h - 0.006, null, acc),
      ];
      break;
    case "bottle": {
      const rn = Math.max(r * 0.4, 0.012);
      parts = [
        cylPart(r, r, h * 0.6, cx, 0, front, main),
        cylPart(rn, r, h * 0.14, cx, h * 0.6, null, main),
        cylPart(rn, rn, h * 0.16, cx, h * 0.74, null, main),
        cylPart(rn * 1.15, rn * 1.15, h * 0.1, cx, h * 0.9, null, acc),
      ];
      break;
    }
    case "carton":
      parts = [boxPart(w, d, h * 0.78, 0, 0, 0, front, main), prismPart(w, d, h * 0.22, 0, h * 0.78, main)];
      break;
    case "jug":
      parts = [
        boxPart(w, d, h * 0.72, 0, 0, 0, front, main),
        cylPart(0.028, 0.028, h * 0.06, d * 0.3, h * 0.72, null, acc),
        boxPart(w * 0.9, d * 0.5, h * 0.28, d * 0.5, h * 0.72, 0, null, main),
      ];
      break;
    case "bag":
      parts = [boxPart(w, d, h * 0.94, 0, 0, 0, front, main), boxPart(w, d * 0.5, h * 0.06, d * 0.25, h * 0.94, 0, null, acc)];
      break;
    case "jar":
      parts = [cylPart(r, r, h * 0.82, cx, 0, front, main), cylPart(r * 0.98, r * 0.98, h * 0.18, cx, h * 0.82, null, acc)];
      break;
    case "ball":
      parts = [blobPart(r, r, r, cx, r, main), cylPart(r * 1.01, r * 1.01, 0.02, cx, r - 0.01, null, acc)];
      break;
    case "plush":
      parts = [
        blobPart(d * 0.45, h * 0.28, w * 0.42, cx, h * 0.3, main), // body
        blobPart(d * 0.4, h * 0.2, w * 0.3, cx, h * 0.72, main), // head
        blobPart(d * 0.12, h * 0.08, w * 0.08, cx, h * 0.9, acc).translate(0, 0, w * 0.2), // ears
        blobPart(d * 0.12, h * 0.08, w * 0.08, cx, h * 0.9, acc).translate(0, 0, -w * 0.2),
        blobPart(d * 0.2, h * 0.07, w * 0.12, cx - d * 0.3, h * 0.68, acc), // muzzle
      ];
      break;
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  cache.set(key, g);
  return g;
}

export interface ProductPose {
  /** World x of the front plane. */
  frontX: number;
  /** +1 when the shelf is on the right (aisle at -x), -1 on the left. */
  sign: 1 | -1;
  y: number;
  z: number;
  /** Yaw in radians; the item is pushed back so a turned corner never passes the front line. */
  turn: number;
  /** Vertex colour multiplier (wear). */
  k: number;
}

/** A moved, vertex-coloured copy of one product, ready to merge. */
export function placeProduct(type: number, variant: number, pose: ProductPose): THREE.BufferGeometry {
  const t = PRODUCTS[type];
  const g = productGeometry(type, variant).clone();
  g.translate(-t.d / 2, 0, 0);
  g.rotateY((pose.sign < 0 ? Math.PI : 0) + pose.turn);
  const back = Math.abs(Math.sin(pose.turn)) * (t.w / 2);
  g.translate(pose.frontX + pose.sign * (t.d / 2 + back), pose.y, pose.z);
  const n = g.getAttribute("position").count;
  const col = new Float32Array(n * 3).fill(pose.k);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

/** Swatch cell kept plain white, so vertex-coloured frame parts can share the atlas material. */
export const WHITE_CELL = 127;

/** Point every vertex at the white swatch and make the geometry non-indexed, ready to merge with products. */
export function toWhiteSwatch(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const [u, v] = swatchUV(WHITE_CELL, false);
  const n = g.getAttribute("position").count;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) (uv[i * 2] = u), (uv[i * 2 + 1] = v);
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g.index ? g.toNonIndexed() : g;
}
