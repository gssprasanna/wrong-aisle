import { PRODUCTS, VARIANTS } from "./products";

/** Where products stand on one shelf unit or freezer. Pure and seeded, so every lap looks the same. */

export interface BoardSpec {
  /** Top surface of the board. */
  top: number;
  /** Items taller than minH sit here (tall goods go low), items up to maxH fit under the board above. */
  minH: number;
  maxH: number;
}

export interface Placement {
  type: number;
  variant: number;
  /** Centre z. */
  z: number;
  top: number;
  turn: number;
  /** 0 is the front row; later rows stand behind it. */
  row: number;
}

export interface RowPlan {
  zStart: number;
  length: number;
  boards: readonly BoardSpec[];
  types: readonly number[];
  rand: () => number;
  /** Clear space at both ends of every board. */
  margin: number;
  /** Free depth from the front plane to the back panel. */
  depth: number;
  maxRows: number;
  /** z span that stays empty (a freezer post). */
  avoid?: readonly [number, number];
}

const FACING_GAP = 0.008;

export function planProducts(p: RowPlan): Placement[] {
  const out: Placement[] = [];
  const { rand } = p;
  for (const b of p.boards) {
    let z = p.zStart - p.margin;
    const limit = p.zStart - p.length + p.margin;
    let fits = p.types.filter((t) => PRODUCTS[t].h >= b.minH && PRODUCTS[t].h <= b.maxH);
    if (fits.length === 0) fits = p.types.filter((t) => PRODUCTS[t].h <= b.maxH);
    for (let guard = 0; guard < 60; guard++) {
      if (rand() < 0.1) z -= 0.06 + rand() * 0.14; // sold out: an empty stretch of board
      const type = fits[Math.floor(rand() * fits.length)];
      const variant = Math.floor(rand() * VARIANTS);
      const t = PRODUCTS[type];
      const pitch = t.w + FACING_GAP;
      let n = 2 + Math.floor(rand() * 5);
      while (n > 0 && z - n * pitch < limit) n--;
      if (n === 0) break;
      const rows = Math.max(1, Math.min(p.maxRows, Math.floor(p.depth / (t.d + 0.01))));
      for (let k = 0; k < n; k++) {
        const zc = z - pitch * (k + 0.5);
        const gone = rand() < 0.05;
        const turn = rand() < 0.07 ? (rand() - 0.5) * 0.28 : 0;
        if (gone) continue;
        if (p.avoid && zc + t.w / 2 > p.avoid[0] && zc - t.w / 2 < p.avoid[1]) continue;
        for (let row = 0; row < rows; row++) out.push({ type, variant, z: zc, top: b.top, turn: row === 0 ? turn : 0, row });
      }
      z -= n * pitch + 0.01;
    }
  }
  return out;
}
