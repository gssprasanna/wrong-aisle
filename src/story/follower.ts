/**
 * Ravi's breadcrumb trail: he walks where the player walked, about `gap` metres behind,
 * and stops when the player stops. Pure maths (no THREE), so it is testable in Node.
 */
export interface Pt {
  x: number;
  z: number;
}

export class TrailFollower {
  /** Oldest first. The newest point is the player's latest recorded spot. */
  private readonly pts: Pt[] = [];

  constructor(
    private readonly gap = 1.5,
    /** A new crumb every `step` metres. */
    private readonly step = 0.25,
    /** Older crumbs than this much path length are dropped. */
    private readonly keep = 40,
  ) {}

  get length(): number {
    return this.pts.length;
  }

  clear(): void {
    this.pts.length = 0;
  }

  /** Call every frame with the player's feet position. */
  record(x: number, z: number): void {
    const last = this.pts[this.pts.length - 1];
    if (last && Math.hypot(x - last.x, z - last.z) < this.step) return;
    this.pts.push({ x, z });
    this.trim();
  }

  /**
   * The trail point `gap` metres of walking behind the player's current position (px, pz), or null while
   * the trail is shorter than that (Ravi then just stays where he is).
   */
  target(px: number, pz: number): Pt | null {
    let need = this.gap;
    let from: Pt = { x: px, z: pz };
    for (let i = this.pts.length - 1; i >= 0; i--) {
      const p = this.pts[i];
      const d = Math.hypot(from.x - p.x, from.z - p.z);
      if (d >= need && d > 1e-9) {
        const k = need / d;
        return { x: from.x + (p.x - from.x) * k, z: from.z + (p.z - from.z) * k };
      }
      need -= d;
      from = p;
    }
    return null;
  }

  private trim(): void {
    let len = 0;
    for (let i = this.pts.length - 1; i > 0; i--) {
      len += Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z);
      if (len > this.keep) {
        this.pts.splice(0, i - 1);
        return;
      }
    }
  }
}

/** Move `from` toward `to` by at most `maxStep`. Returns the new point and whether it moved. */
export function stepToward(from: Pt, to: Pt, maxStep: number): { p: Pt; moved: boolean } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6 || maxStep <= 0) return { p: from, moved: false };
  const k = Math.min(1, maxStep / d);
  return { p: { x: from.x + dx * k, z: from.z + dz * k }, moved: true };
}
