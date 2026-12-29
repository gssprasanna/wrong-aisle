import * as THREE from "three";
import { CEILING_LIGHTS, HALL_CEILING_Y } from "./layout";
import type { Mats } from "./mats";

/** Real lights: the count never changes (a changing count recompiles every shader). */
const POINTS: { pos: [number, number, number]; intensity: number; flicker?: boolean }[] = [
  { pos: [-15, 2.7, 0], intensity: 34 },
  { pos: [-4, 2.7, -1], intensity: 34, flicker: true },
  { pos: [7, 2.7, 0], intensity: 34 },
  { pos: [16, 2.7, 0], intensity: 34 },
  { pos: [-9, 2.7, 11], intensity: 34 },
  { pos: [9, 2.7, 11], intensity: 34, flicker: true },
];
const AMBIENT = 0.55;
/** Panels that stutter (indexes into CEILING_LIGHTS). */
const FLICKER_PANELS = new Set([5, 6, 13, 22]);

/** Flicker: mostly 1, with brief dips. Deterministic from time so it needs no state. */
export function flicker(t: number, seed: number): number {
  const a = Math.sin(t * 17.3 + seed * 5.1) * Math.sin(t * 5.7 + seed * 2.3);
  const dip = Math.sin(t * 0.9 + seed) > 0.78 ? 1 : 0;
  return dip && a > 0 ? 0.15 : a > 0.93 ? 0.5 : 1;
}

export class MallLights {
  level = 1;
  private t = 0;
  private readonly points: THREE.PointLight[] = [];
  private readonly ambient: THREE.AmbientLight;
  private readonly flickerMat: THREE.MeshStandardMaterial;

  constructor(root: THREE.Object3D, private readonly mats: Mats) {
    POINTS.forEach((p, i) => {
      const l = new THREE.PointLight(0xe8efdc, p.intensity, 38, 1.0);
      l.name = `LIGHT_hall_${i}`;
      l.position.set(...p.pos);
      root.add(l);
      this.points.push(l);
    });
    this.ambient = new THREE.AmbientLight(0xd0d8cc, AMBIENT);
    this.ambient.name = "LIGHT_ambient";
    root.add(this.ambient);
    this.flickerMat = mats.panelFlicker;

    const geo = new THREE.BoxGeometry(1.2, 0.04, 0.45);
    const steady = CEILING_LIGHTS.filter((_, i) => !FLICKER_PANELS.has(i));
    const flick = CEILING_LIGHTS.filter((_, i) => FLICKER_PANELS.has(i));
    for (const [list, mat, name] of [[steady, mats.panel, "LIGHT_panels"], [flick, mats.panelFlicker, "LIGHT_panels_flicker"]] as const) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.name = name;
      const m = new THREE.Matrix4();
      list.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p[0], Math.min(p[1], HALL_CEILING_Y - 0.02), p[2])));
      mesh.frustumCulled = false;
      root.add(mesh);
    }
    this.apply();
  }

  setLevel(k: number): void {
    this.level = Math.min(1, Math.max(0, k));
    this.apply();
  }

  update(dt: number): void {
    this.t += dt;
    if (this.level > 0) this.apply();
  }

  private apply(): void {
    const k = this.level;
    POINTS.forEach((p, i) => (this.points[i].intensity = p.intensity * k * (p.flicker ? flicker(this.t, i) : 1)));
    this.ambient.intensity = AMBIENT * k;
    const fk = flicker(this.t, 9);
    for (const e of this.mats.emissives) {
      e.mat.emissiveIntensity = e.base * k * (e.mat === this.flickerMat ? fk : 1);
    }
  }
}
