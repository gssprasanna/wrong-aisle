import * as THREE from "three";
import { seededRandom } from "./random";

export interface RainArea {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Height the drops start from. */
  top: number;
}

const FALL = 9; // m/s
const STREAK = 0.38;
const SLANT = 0.06;

/** Cheap rain: a few hundred streaks in one LineSegments, moved on the CPU each frame. */
export class Rain {
  readonly lines: THREE.LineSegments;
  private readonly pos: Float32Array;
  private readonly speed: Float32Array;
  private readonly rand: () => number;

  constructor(private readonly area: RainArea, private readonly drops = 420, seed = 5) {
    this.rand = seededRandom(seed);
    this.pos = new Float32Array(drops * 6);
    this.speed = new Float32Array(drops);
    for (let i = 0; i < drops; i++) {
      this.place(i, this.rand() * area.top);
      this.speed[i] = FALL * (0.85 + this.rand() * 0.3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x9fb6c8, transparent: true, opacity: 0.45 }));
    this.lines.name = "PROP_rain";
    this.lines.frustumCulled = false; // the box is moved by the CPU every frame
  }

  private place(i: number, y: number): void {
    const a = this.area;
    const x = a.x0 + this.rand() * (a.x1 - a.x0);
    const z = a.z0 + this.rand() * (a.z1 - a.z0);
    const p = this.pos;
    p[i * 6] = x;
    p[i * 6 + 1] = y + STREAK;
    p[i * 6 + 2] = z;
    p[i * 6 + 3] = x + SLANT;
    p[i * 6 + 4] = y;
    p[i * 6 + 5] = z;
  }

  update(dt: number): void {
    const p = this.pos;
    for (let i = 0; i < this.drops; i++) {
      const dy = this.speed[i] * dt;
      p[i * 6 + 1] -= dy;
      p[i * 6 + 4] -= dy;
      if (p[i * 6 + 4] < 0) this.place(i, this.area.top);
    }
    (this.lines.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
  }
}
