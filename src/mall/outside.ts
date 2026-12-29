import * as THREE from "three";
import { BACK_EXIT, FRONT_SHUTTER, HALL } from "./layout";
import { BuildCtx } from "./ctx";
import { box, cyl, quad } from "./gb";
import { glowTex } from "./paint";
import { Rain } from "../world/street";
import { seededRandom } from "../world/random";

/** A lamp post with a glow card that always faces -Z (toward whoever looks out of the shop) or +Z (the yard). */
function lamp(c: BuildCtx, x: number, z: number, h: number, faceZ: 1 | -1, name: string): void {
  const dir = faceZ;
  c.stat.add(c.mats.vc, cyl(0.06, h, x, h / 2, z, 0x1d2022, 6), box(0.7, 0.07, 0.07, x + 0.3, h, z, 0x1d2022));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2b0, fog: false }));
  bulb.position.set(x + 0.6, h - 0.1, z);
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.8 }),
  );
  glow.position.copy(bulb.position);
  glow.rotation.y = dir > 0 ? 0 : Math.PI;
  bulb.name = `${name}_bulb`;
  glow.name = `${name}_glow`;
  c.root.add(bulb, glow);
}

/** The wet street in front of the shutter, and the small yard behind the loading bay. Returns the rain to animate. */
export function buildOutside(c: BuildCtx): Rain[] {
  const { mats, stat } = c;
  const rand = seededRandom(99);
  const z0 = HALL.z1 + 0.2;
  stat.add(mats.vc,
    box(70, 0.1, 3.4, 0, -0.05, z0 + 1.7, 0x303334), // pavement
    box(70, 0.1, 0.25, 0, -0.02, z0 + 3.5, 0x4a4c4a), // kerb
    box(70, 0.1, 12, 0, -0.12, z0 + 9.6, 0x15181a), // wet road
  );
  let x = -30;
  while (x < 30) {
    const w = 3 + rand() * 4;
    const h = 5 + rand() * 6;
    stat.add(mats.vc, box(w, h, 3, x + w / 2, h / 2, z0 + 17, 0x14171a));
    x += w + 0.2;
  }
  const lit: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 18; i++) lit.push(quad(0.7, 0.9, -24 + rand() * 48, 1.5 + rand() * 3.5, z0 + 15.4, Math.PI));
  stat.add(new THREE.MeshBasicMaterial({ color: 0x6b5a3a, vertexColors: true, side: THREE.DoubleSide }), ...lit);
  lamp(c, -4.6, z0 + 3.0, 4.6, -1, "STREETLAMP_front");

  // Yard: a lamp far beyond the fence, and the cold dark.
  const y = BACK_EXIT.yard;
  lamp(c, (y.x0 + y.x1) / 2 + 1, y.z0 - 10, 6, 1, "STREETLAMP_yard");
  stat.add(mats.vc, box(6, 0.1, 6, (y.x0 + y.x1) / 2, -0.06, y.z0 - 5, 0x1a1c1c));

  const front = new Rain({ x0: FRONT_SHUTTER.rect.x0 - 6, x1: FRONT_SHUTTER.rect.x1 + 6, z0: z0 + 0.15, z1: z0 + 6, top: 5.5 }, 380, 5);
  const yard = new Rain({ x0: y.x0, x1: y.x1, z0: y.z0, z1: y.z1, top: 5 }, 260, 6);
  c.root.add(front.lines, yard.lines);
  return [front, yard];
}
