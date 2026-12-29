/** Walk grid and A* for ghosts. Pure (no Three, no DOM). */
import type { Rect } from "../world/collision";
import type { Rect2 } from "../mall/layout";
import type { P2 } from "./perception";

export const NAV_CELL = 0.3;
export const GHOST_RADIUS = 0.3;

const SQRT2 = Math.SQRT2;
const NEIGHBOURS: readonly [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

/** A cell mask for a zone (union of rects). Cells outside it are blocked for that ghost. */
export type ZoneMask = Uint8Array;

export class NavGrid {
  readonly cols: number;
  readonly rows: number;
  private blocked: Uint8Array;
  /** Connected-region label per cell (0 = blocked), per mask; cleared on rebuild. */
  private readonly labels = new Map<ZoneMask | null, Int32Array>();
  // A* scratch, reused: `stamp` marks cells touched by the current search so nothing is cleared.
  private readonly g: Float32Array;
  private readonly parent: Int32Array;
  private readonly stamp: Int32Array;
  private readonly closed: Int32Array;
  private search = 0;

  constructor(
    private readonly bounds: Rect2,
    private readonly colliders: readonly Rect[],
    readonly radius = GHOST_RADIUS,
    readonly cell = NAV_CELL,
  ) {
    this.cols = Math.ceil((bounds.x1 - bounds.x0) / cell);
    this.rows = Math.ceil((bounds.z1 - bounds.z0) / cell);
    const n = this.cols * this.rows;
    this.blocked = new Uint8Array(n);
    this.g = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.stamp = new Int32Array(n);
    this.closed = new Int32Array(n);
    this.rebuild();
  }

  /** Re-read the (live) colliders. Call when a door opens. Cheap: rasterises each rect once. */
  rebuild(): void {
    this.blocked.fill(0);
    this.labels.clear();
    const r = this.radius;
    for (const q of this.colliders) {
      const c0 = Math.max(0, Math.floor((q.minX - r - this.bounds.x0) / this.cell));
      const c1 = Math.min(this.cols - 1, Math.floor((q.maxX + r - this.bounds.x0) / this.cell));
      const r0 = Math.max(0, Math.floor((q.minZ - r - this.bounds.z0) / this.cell));
      const r1 = Math.min(this.rows - 1, Math.floor((q.maxZ + r - this.bounds.z0) / this.cell));
      for (let row = r0; row <= r1; row++) {
        for (let col = c0; col <= c1; col++) {
          const cx = this.bounds.x0 + (col + 0.5) * this.cell;
          const cz = this.bounds.z0 + (row + 0.5) * this.cell;
          const dx = cx - Math.min(q.maxX, Math.max(q.minX, cx));
          const dz = cz - Math.min(q.maxZ, Math.max(q.minZ, cz));
          if (dx * dx + dz * dz < r * r) this.blocked[row * this.cols + col] = 1;
        }
      }
    }
  }

  zoneMask(rects: readonly Rect2[]): ZoneMask {
    const m = new Uint8Array(this.cols * this.rows);
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const x = this.bounds.x0 + (col + 0.5) * this.cell;
        const z = this.bounds.z0 + (row + 0.5) * this.cell;
        if (rects.some((q) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1)) m[row * this.cols + col] = 1;
      }
    }
    return m;
  }

  cellOf(p: P2): number {
    const col = Math.floor((p.x - this.bounds.x0) / this.cell);
    const row = Math.floor((p.z - this.bounds.z0) / this.cell);
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return -1;
    return row * this.cols + col;
  }

  centre(i: number): P2 {
    return {
      x: this.bounds.x0 + ((i % this.cols) + 0.5) * this.cell,
      z: this.bounds.z0 + (Math.floor(i / this.cols) + 0.5) * this.cell,
    };
  }

  private free(i: number, zone: ZoneMask | null): boolean {
    return i >= 0 && this.blocked[i] === 0 && (zone === null || zone[i] === 1);
  }

  isFree(p: P2, zone: ZoneMask | null = null): boolean {
    return this.free(this.cellOf(p), zone);
  }

  /** The nearest free cell to p (ring search, a few metres), or -1. */
  snap(p: P2, zone: ZoneMask | null): number {
    const c = this.cellOf(p);
    if (this.free(c, zone)) return c;
    const col0 = Math.floor((p.x - this.bounds.x0) / this.cell);
    const row0 = Math.floor((p.z - this.bounds.z0) / this.cell);
    for (let ring = 1; ring <= 16; ring++) {
      let best = -1;
      let bestD = Infinity;
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
          const col = col0 + dc;
          const row = row0 + dr;
          if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) continue;
          const i = row * this.cols + col;
          if (!this.free(i, zone)) continue;
          const d = dc * dc + dr * dr;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  private regionLabels(zone: ZoneMask | null): Int32Array {
    let lab = this.labels.get(zone);
    if (lab) return lab;
    lab = new Int32Array(this.cols * this.rows);
    let next = 0;
    const stack: number[] = [];
    for (let s = 0; s < lab.length; s++) {
      if (lab[s] !== 0 || !this.free(s, zone)) continue;
      next++;
      lab[s] = next;
      stack.push(s);
      while (stack.length) {
        const i = stack.pop()!;
        const col = i % this.cols;
        const row = (i - col) / this.cols;
        for (const [dc, dr] of NEIGHBOURS) {
          if (dc !== 0 && dr !== 0) continue; // 4-connected is enough for regions
          const c = col + dc;
          const r = row + dr;
          if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) continue;
          const j = r * this.cols + c;
          if (lab[j] === 0 && this.free(j, zone)) {
            lab[j] = next;
            stack.push(j);
          }
        }
      }
    }
    this.labels.set(zone, lab);
    return lab;
  }

  /** Can the straight line a→b be walked without touching a blocked cell? (sampled at half a cell) */
  lineWalkable(a: P2, b: P2, zone: ZoneMask | null): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      if (!this.isFree({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, zone)) return false;
    }
    return true;
  }

  /**
   * Path from `from` to `to` (waypoints, smoothed; the first is not `from`), or null when no path exists
   * inside `zone`. `to` is snapped to the nearest free cell. An empty array means "already there".
   */
  findPath(from: P2, to: P2, zone: ZoneMask | null = null): P2[] | null {
    const s = this.snap(from, zone);
    const e = this.snap(to, zone);
    if (s < 0 || e < 0) return null;
    const lab = this.regionLabels(zone);
    if (lab[s] !== lab[e]) return null;
    if (s === e) return [this.centre(e)];

    this.search++;
    const id = this.search;
    const ec = this.centre(e);
    const h = (i: number) => {
      const c = this.centre(i);
      const dx = Math.abs(c.x - ec.x);
      const dz = Math.abs(c.z - ec.z);
      return (dx + dz + (SQRT2 - 2) * Math.min(dx, dz)) ; // octile, in metres
    };
    const step = this.cell;
    const heapI: number[] = [];
    const heapV: number[] = [];
    const push = (i: number, f: number) => {
      let k = heapI.length;
      heapI.push(i);
      heapV.push(f);
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heapV[p] <= heapV[k]) break;
        [heapI[p], heapI[k]] = [heapI[k], heapI[p]];
        [heapV[p], heapV[k]] = [heapV[k], heapV[p]];
        k = p;
      }
    };
    const pop = (): number => {
      const top = heapI[0];
      const li = heapI.pop()!;
      const lv = heapV.pop()!;
      if (heapI.length) {
        heapI[0] = li;
        heapV[0] = lv;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1;
          const r = l + 1;
          let m = k;
          if (l < heapI.length && heapV[l] < heapV[m]) m = l;
          if (r < heapI.length && heapV[r] < heapV[m]) m = r;
          if (m === k) break;
          [heapI[m], heapI[k]] = [heapI[k], heapI[m]];
          [heapV[m], heapV[k]] = [heapV[k], heapV[m]];
          k = m;
        }
      }
      return top;
    };

    this.stamp[s] = id;
    this.g[s] = 0;
    this.parent[s] = -1;
    push(s, h(s));
    let found = false;
    while (heapI.length) {
      const i = pop();
      if (this.closed[i] === id) continue;
      this.closed[i] = id;
      if (i === e) {
        found = true;
        break;
      }
      const col = i % this.cols;
      const row = (i - col) / this.cols;
      for (const [dc, dr, cost] of NEIGHBOURS) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) continue;
        const j = r * this.cols + c;
        if (!this.free(j, zone) || this.closed[j] === id) continue;
        // No corner cutting: a diagonal needs both side cells free.
        if (dc !== 0 && dr !== 0 && (!this.free(row * this.cols + c, zone) || !this.free(r * this.cols + col, zone))) continue;
        const ng = this.g[i] + cost * step;
        if (this.stamp[j] !== id || ng < this.g[j]) {
          this.stamp[j] = id;
          this.g[j] = ng;
          this.parent[j] = i;
          push(j, ng + h(j));
        }
      }
    }
    if (!found) return null;

    const cells: P2[] = [];
    for (let i = e; i >= 0; i = this.parent[i]) cells.push(this.centre(i));
    cells.reverse();
    return this.smooth(cells, zone);
  }

  /** String pulling: skip waypoints while the straight line stays walkable. Drops the start point. */
  private smooth(pts: P2[], zone: ZoneMask | null): P2[] {
    const out: P2[] = [];
    let a = 0;
    while (a < pts.length - 1) {
      let b = pts.length - 1;
      while (b > a + 1 && !this.lineWalkable(pts[a], pts[b], zone)) b--;
      out.push(pts[b]);
      a = b;
    }
    return out;
  }
}
