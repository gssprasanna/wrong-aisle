/** A wall, shelf or counter seen from above (the XZ floor plane). */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Point2 {
  x: number;
  z: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Push a circle (the player's feet) out of one rectangle.
 * Returns the new centre, or the same centre when there is no overlap.
 */
export function pushOut(p: Point2, radius: number, r: Rect): Point2 {
  const cx = clamp(p.x, r.minX, r.maxX);
  const cz = clamp(p.z, r.minZ, r.maxZ);
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d2 = dx * dx + dz * dz;

  if (d2 >= radius * radius) return p;

  if (d2 > 1e-12) {
    // Centre is outside the rectangle: push along the line to the closest point.
    const d = Math.sqrt(d2);
    const k = (radius - d) / d;
    return { x: p.x + dx * k, z: p.z + dz * k };
  }

  // Centre is inside the rectangle: leave by the nearest side.
  const left = p.x - r.minX;
  const right = r.maxX - p.x;
  const back = p.z - r.minZ;
  const front = r.maxZ - p.z;
  const min = Math.min(left, right, back, front);
  if (min === left) return { x: r.minX - radius, z: p.z };
  if (min === right) return { x: r.maxX + radius, z: p.z };
  if (min === back) return { x: p.x, z: r.minZ - radius };
  return { x: p.x, z: r.maxZ + radius };
}

/** Push a circle out of every rectangle. A few passes settle corners. */
export function resolveCircle(p: Point2, radius: number, rects: readonly Rect[], passes = 3): Point2 {
  let out = p;
  for (let i = 0; i < passes; i++) {
    let moved = false;
    for (const r of rects) {
      const next = pushOut(out, radius, r);
      if (next !== out) {
        out = next;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}
