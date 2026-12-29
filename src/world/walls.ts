/**
 * Walls from floor plans. No Three.js here, so it can be unit tested.
 *
 * The map is a list of walkable rectangles (see layout.ts REGIONS). Every
 * cell next to a walkable cell, up to SKIN cells away, becomes wall. Two
 * rooms that touch are therefore joined without a wall, and two rooms that
 * only come close are split by a wall. That gives the same walls for a
 * connector and its twin without writing any wall twice.
 */

export const CELL = 0.05; // metres per grid cell
export const SKIN = 4; // wall thickness in cells (0.2 m)

export interface Rect2 {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** A gap in the wall: a door (no sill) or a window (sill and header stay). */
export interface Hole {
  name: string;
  rect: Rect2;
  y0: number;
  y1: number;
  /** A door has no collider from the wall; the door object brings its own. */
  door?: boolean;
}

export interface WallBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
}

export class Raster {
  readonly ox: number;
  readonly oz: number;
  readonly nx: number;
  readonly nz: number;
  readonly walk: Uint8Array;
  readonly wall: Uint8Array;

  constructor(regions: readonly Rect2[]) {
    const pad = (SKIN + 2) * CELL;
    this.ox = Math.min(...regions.map((r) => r.x0)) - pad;
    this.oz = Math.min(...regions.map((r) => r.z0)) - pad;
    this.nx = Math.ceil((Math.max(...regions.map((r) => r.x1)) + pad - this.ox) / CELL) + 1;
    this.nz = Math.ceil((Math.max(...regions.map((r) => r.z1)) + pad - this.oz) / CELL) + 1;
    this.walk = new Uint8Array(this.nx * this.nz);
    this.wall = new Uint8Array(this.nx * this.nz);

    for (const r of regions) {
      const [a, b, c, d] = this.span(r);
      for (let iz = c; iz < d; iz++) for (let ix = a; ix < b; ix++) this.walk[iz * this.nx + ix] = 1;
    }
    for (let iz = 0; iz < this.nz; iz++) {
      for (let ix = 0; ix < this.nx; ix++) {
        if (!this.walk[iz * this.nx + ix] || !this.touchesEmpty(ix, iz)) continue;
        for (let dz = -SKIN; dz <= SKIN; dz++) {
          for (let dx = -SKIN; dx <= SKIN; dx++) {
            const jx = ix + dx;
            const jz = iz + dz;
            if (jx < 0 || jz < 0 || jx >= this.nx || jz >= this.nz) continue;
            const k = jz * this.nx + jx;
            if (!this.walk[k]) this.wall[k] = 1;
          }
        }
      }
    }
  }

  /** Cell index range [ix0, ix1) x [iz0, iz1) covered by a rectangle. */
  span(r: Rect2): [number, number, number, number] {
    return [
      Math.round((r.x0 - this.ox) / CELL),
      Math.round((r.x1 - this.ox) / CELL),
      Math.round((r.z0 - this.oz) / CELL),
      Math.round((r.z1 - this.oz) / CELL),
    ];
  }

  cellAt(x: number, z: number): [number, number] {
    return [Math.floor((x - this.ox) / CELL), Math.floor((z - this.oz) / CELL)];
  }

  isWall(x: number, z: number): boolean {
    const [ix, iz] = this.cellAt(x, z);
    return this.inside(ix, iz) && this.wall[iz * this.nx + ix] === 1;
  }

  isWalkable(x: number, z: number): boolean {
    const [ix, iz] = this.cellAt(x, z);
    return this.inside(ix, iz) && this.walk[iz * this.nx + ix] === 1;
  }

  private inside(ix: number, iz: number): boolean {
    return ix >= 0 && iz >= 0 && ix < this.nx && iz < this.nz;
  }

  private touchesEmpty(ix: number, iz: number): boolean {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const jx = ix + dx;
      const jz = iz + dz;
      if (!this.inside(jx, jz) || !this.walk[jz * this.nx + jx]) return true;
    }
    return false;
  }

  /** Merge the cells of `mask` into as few rectangles as a row sweep finds. */
  rects(mask: Uint8Array): Rect2[] {
    const out: Rect2[] = [];
    let open = new Map<string, { a: number; b: number; c: number }>();
    for (let iz = 0; iz <= this.nz; iz++) {
      const next = new Map<string, { a: number; b: number; c: number }>();
      if (iz < this.nz) {
        let ix = 0;
        while (ix < this.nx) {
          if (!mask[iz * this.nx + ix]) {
            ix++;
            continue;
          }
          const a = ix;
          while (ix < this.nx && mask[iz * this.nx + ix]) ix++;
          const key = `${a}:${ix}`;
          const prev = open.get(key);
          if (prev) {
            next.set(key, prev);
            open.delete(key);
          } else {
            next.set(key, { a, b: ix, c: iz });
          }
        }
      }
      for (const o of open.values()) out.push(this.toRect(o.a, o.b, o.c, iz));
      open = next;
    }
    return out;
  }

  private toRect(a: number, b: number, c: number, d: number): Rect2 {
    return {
      x0: this.ox + a * CELL,
      x1: this.ox + b * CELL,
      z0: this.oz + c * CELL,
      z1: this.oz + d * CELL,
    };
  }
}

export interface WallPlan {
  /** Boxes to draw. */
  boxes: WallBox[];
  /** Plan rectangles that block the player. */
  colliders: Rect2[];
}

/** Turn a raster and its holes into boxes and colliders. */
export function planWalls(raster: Raster, holes: readonly Hole[], height: number): WallPlan {
  const full = Uint8Array.from(raster.wall);
  const solid = Uint8Array.from(raster.wall); // minus door holes
  const pieces: { mask: Uint8Array; y0: number; y1: number }[] = [];

  for (const h of holes) {
    const [a, b, c, d] = raster.span(h.rect);
    const mask = new Uint8Array(raster.wall.length);
    for (let iz = c; iz < d; iz++) {
      for (let ix = a; ix < b; ix++) {
        const k = iz * raster.nx + ix;
        if (!raster.wall[k]) continue;
        mask[k] = 1;
        full[k] = 0;
        if (h.door) solid[k] = 0;
      }
    }
    if (h.y0 > 0) pieces.push({ mask, y0: 0, y1: h.y0 });
    if (h.y1 < height) pieces.push({ mask, y0: h.y1, y1: height });
  }

  const boxes: WallBox[] = raster.rects(full).map((r) => ({ ...r, y0: 0, y1: height }));
  for (const p of pieces) {
    for (const r of raster.rects(p.mask)) boxes.push({ ...r, y0: p.y0, y1: p.y1 });
  }
  return { boxes, colliders: raster.rects(solid) };
}
