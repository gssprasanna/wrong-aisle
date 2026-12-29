import * as THREE from "three";
import { badgeTexture, clothTexture, knitTexture } from "./canvas";

/**
 * Procedural people (no model files): Mr. Anand the owner, Ravi, and the dead people in the scares.
 * Origin is at the feet, the face looks along +Z. About 2.3k triangles each.
 */
export interface PersonSpec {
  skin: number;
  hair: number;
  shirt: number;
  trousers: number;
  shoes: number;
  /** Overall height in metres. */
  height: number;
  glasses?: boolean;
  /** A little belly (the owner). */
  heavy?: boolean;
  /** Dirt smears on the shirt (Ravi). */
  dirty?: boolean;
  /** Wool sweater with long sleeves instead of a plain shirt. */
  knit?: boolean;
  /** Lucky Mart logo and a name badge on the chest. */
  badge?: string;
  /** Long sleeves down to the wrist (default: short sleeves, bare forearms). */
  longSleeves?: boolean;
  /** 1 = normal. 2.5 = a neck far too long. */
  neckStretch?: number;
  /** 1 = normal. 1.4 = arms that reach the knees. */
  armLength?: number;
  /** Black hollow eyes and a mouth stretched wide. */
  ghoul?: boolean;
  /** Emissive tint on skin and clothes so the torch beam finds the figure even from far. */
  glow?: number;
}

export interface PersonParts {
  head: THREE.Group;
  neck: THREE.Mesh;
  body: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
}

export interface Person {
  readonly root: THREE.Group;
  readonly parts: PersonParts;
  /** `phase` is the walk cycle in radians, `amount` 0..1 how much it swings, `crouch` 0..1, `scared` 0..1 (arms up, head down). */
  pose(phase: number, amount: number, crouch?: number, scared?: number): void;
  dispose(): void;
}

export const OWNER_SPEC: PersonSpec = {
  skin: 0xb98a68, hair: 0x8a8a86, shirt: 0x7a5238, trousers: 0x26282c, shoes: 0x111111, height: 1.68,
  glasses: true, heavy: true, knit: true, longSleeves: true,
};
export const RAVI_SPEC: PersonSpec = {
  skin: 0xa77a5a, hair: 0x15110f, shirt: 0xb8323a, trousers: 0x30343a, shoes: 0x1a1a1a, height: 1.74,
  dirty: true, badge: "RAVI",
};

export function buildPerson(spec: PersonSpec): Person {
  const k = spec.height / 1.75;
  const root = new THREE.Group();
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const maps: THREE.Texture[] = [];
  const glow = spec.glow ?? 0;
  const m = (color: number, rough = 0.9, map?: THREE.Texture) => {
    const x = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : color, map, roughness: rough, emissive: glow, emissiveIntensity: 1 });
    if (map) maps.push(map);
    mats.push(x);
    return x;
  };
  const g = <T extends THREE.BufferGeometry>(x: T): T => {
    geos.push(x);
    return x;
  };
  const caps = (r: number, len: number) => g(new THREE.CapsuleGeometry(r * k, len * k, 4, 8));

  const skin = m(spec.skin, 0.8);
  const shirtMap = spec.knit ? knitTexture(spec.shirt) : clothTexture(spec.shirt, spec.dirty);
  const shirt = m(spec.shirt, 0.95, shirtMap);
  const pants = m(spec.trousers, 0.9, clothTexture(spec.trousers));
  const shoe = m(spec.shoes, 0.55);
  const hairM = m(spec.hair, 0.8);

  const body = new THREE.Group(); // bobs and crouches
  root.add(body);
  const hipY = 0.92 * k;

  const leg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1 * k, hipY, 0);
    const thigh = new THREE.Mesh(caps(0.075, 0.29), pants);
    thigh.position.y = -0.22 * k;
    const knee = new THREE.Group();
    knee.position.y = -0.44 * k;
    const shin = new THREE.Mesh(caps(0.058, 0.3), pants);
    shin.position.y = -0.22 * k;
    const foot = new THREE.Mesh(g(new THREE.BoxGeometry(0.095 * k, 0.07 * k, 0.26 * k)), shoe);
    foot.position.set(0, -0.455 * k, 0.05 * k);
    knee.add(shin, foot);
    hip.add(thigh, knee);
    return { hip, knee };
  };
  const L = leg(-1);
  const R = leg(1);
  root.add(L.hip, R.hip);

  // Rounded torso and shoulders.
  const torso = new THREE.Mesh(caps(0.15, 0.3), shirt);
  torso.position.y = hipY + 0.33 * k;
  torso.scale.set(spec.heavy ? 1.35 : 1.18, 1, spec.heavy ? 1.1 : 0.78);
  body.add(torso);
  const belt = new THREE.Mesh(g(new THREE.CylinderGeometry(0.17 * k, 0.17 * k, 0.05 * k, 12)), pants);
  belt.position.y = hipY + 0.04 * k;
  belt.scale.set(spec.heavy ? 1.3 : 1.1, 1, spec.heavy ? 1.05 : 0.8);
  body.add(belt);
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Mesh(g(new THREE.SphereGeometry(0.062 * k, 10, 8)), shirt);
    shoulder.position.set(s * 0.2 * k, hipY + 0.56 * k, 0);
    body.add(shoulder);
  }
  if (spec.badge) {
    const card = new THREE.Mesh(g(new THREE.PlaneGeometry(0.22 * k, 0.22 * k)), (() => {
      const tex = badgeTexture(spec.badge!);
      maps.push(tex);
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, depthWrite: false });
      mats.push(mat);
      return mat;
    })());
    card.position.set(0, hipY + 0.4 * k, 0.12 * k);
    body.add(card);
  }

  const neckLen = 0.09 * (spec.neckStretch ?? 1);
  const neck = new THREE.Mesh(g(new THREE.CylinderGeometry(0.04 * k, 0.045 * k, neckLen * k, 8)), skin);
  neck.position.y = hipY + (0.62 + neckLen / 2) * k;
  body.add(neck);

  // Arms: upper arm, elbow, forearm, hand.
  const sleeveMat = spec.longSleeves ? shirt : skin;
  const arm = (side: number) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.21 * k, hipY + 0.56 * k, 0);
    const len = spec.armLength ?? 1;
    sh.scale.y = len;
    const upper = new THREE.Mesh(caps(0.045, 0.2), shirt);
    upper.position.y = -0.17 * k;
    const elbow = new THREE.Group();
    elbow.position.y = -0.33 * k;
    const fore = new THREE.Mesh(caps(0.038, 0.2), sleeveMat);
    fore.position.y = -0.16 * k;
    const hand = new THREE.Mesh(g(new THREE.SphereGeometry(0.048 * k, 8, 6)), skin);
    hand.scale.set(0.8, 1.15, 0.55);
    hand.position.y = -0.37 * k;
    const thumb = new THREE.Mesh(g(new THREE.SphereGeometry(0.016 * k, 6, 5)), skin);
    thumb.position.set(-side * 0.035 * k, -0.34 * k, 0.015 * k);
    elbow.add(fore, hand, thumb);
    sh.add(upper, elbow);
    return { sh, elbow };
  };
  const aL = arm(-1);
  const aR = arm(1);
  body.add(aL.sh, aR.sh);

  // Head: skull, jaw, nose, ears, hair, eyes (and glasses).
  const head = new THREE.Group();
  head.position.set(0, hipY + (0.62 + neckLen + 0.09) * k, 0);
  const skull = new THREE.Mesh(g(new THREE.SphereGeometry(0.1 * k, 16, 12)), skin);
  skull.scale.set(0.9, 1.1, 1.0);
  const jaw = new THREE.Mesh(g(new THREE.SphereGeometry(0.075 * k, 12, 8)), skin);
  jaw.scale.set(0.95, 0.8, 0.95);
  jaw.position.set(0, -0.06 * k, 0.015 * k);
  const nose = new THREE.Mesh(g(new THREE.ConeGeometry(0.016 * k, 0.045 * k, 6)), skin);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.005 * k, 0.105 * k);
  head.add(skull, jaw, nose);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(g(new THREE.SphereGeometry(0.022 * k, 6, 5)), skin);
    ear.scale.set(0.5, 1, 0.8);
    ear.position.set(s * 0.093 * k, -0.005 * k, 0);
    head.add(ear);
  }
  const hair = new THREE.Mesh(g(new THREE.SphereGeometry(0.106 * k, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52)), hairM);
  hair.scale.set(0.92, 1.1, 1.04);
  hair.position.set(0, 0.012 * k, -0.008 * k);
  hair.rotation.x = -0.28;
  head.add(hair);
  const eyeM = m(spec.ghoul ? 0x000000 : 0x0b0b0b, 0.4);
  const eyeR = spec.ghoul ? 0.03 : 0.012;
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(g(new THREE.SphereGeometry(eyeR * k, 8, 6)), eyeM);
    if (spec.ghoul) eye.scale.set(1, 1.5, 0.5);
    eye.position.set(s * 0.04 * k, 0.025 * k, 0.092 * k);
    head.add(eye);
  }
  if (spec.ghoul) {
    const mouth = new THREE.Mesh(g(new THREE.SphereGeometry(0.04 * k, 10, 8)), m(0x000000));
    mouth.scale.set(1.1, 1.6, 0.4);
    mouth.position.set(0, -0.07 * k, 0.088 * k);
    head.add(mouth);
  }
  if (spec.glasses) {
    const frame = m(0x1a1a1a, 0.4);
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(g(new THREE.TorusGeometry(0.03 * k, 0.004 * k, 6, 14)), frame);
      ring.position.set(s * 0.042 * k, 0.025 * k, 0.098 * k);
      head.add(ring);
    }
    const bridge = new THREE.Mesh(g(new THREE.BoxGeometry(0.03 * k, 0.004 * k, 0.004 * k)), frame);
    bridge.position.set(0, 0.03 * k, 0.1 * k);
    head.add(bridge);
  }
  body.add(head);

  const parts: PersonParts = {
    head, neck, body, armL: aL.sh, armR: aR.sh, elbowL: aL.elbow, elbowR: aR.elbow,
    legL: L.hip, legR: R.hip, kneeL: L.knee, kneeR: R.knee,
  };

  return {
    root,
    parts,
    pose(phase, amount, crouch = 0, scared = 0) {
      const sw = Math.sin(phase) * 0.6 * amount;
      L.hip.rotation.x = sw - crouch * 1.1;
      R.hip.rotation.x = -sw - crouch * 1.1;
      // The knee bends on the back swing and when crouching.
      L.knee.rotation.x = Math.max(0, sw) * 1.1 + crouch * 1.3;
      R.knee.rotation.x = Math.max(0, -sw) * 1.1 + crouch * 1.3;
      aL.sh.rotation.x = -sw * 0.8 - scared * 1.3;
      aR.sh.rotation.x = sw * 0.8 - scared * 1.3;
      aL.sh.rotation.z = scared * 0.25;
      aR.sh.rotation.z = -scared * 0.25;
      aL.elbow.rotation.x = -0.25 - Math.max(0, sw) * 0.5 - scared * 0.9;
      aR.elbow.rotation.x = -0.25 - Math.max(0, -sw) * 0.5 - scared * 0.9;
      body.position.y = Math.abs(Math.sin(phase)) * 0.02 * amount - crouch * 0.42 * k;
      head.rotation.x = scared * 0.35 + crouch * 0.3;
    },
    dispose() {
      geos.forEach((x) => x.dispose());
      mats.forEach((x) => x.dispose());
      maps.forEach((x) => x.dispose());
      root.removeFromParent();
    },
  };
}
