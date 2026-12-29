/**
 * Procedural ghost models (placeholder and fallback; the real ones are Blender models, see ./rig.ts):
 * Three.js geometry and canvas textures only, no files.
 * Every rig faces -Z (yaw 0, like the camera), stands with its feet on y = 0, and is about human size.
 * Limbs hang down from pivot groups, so rotation.x > 0 swings a limb forward.
 */
import * as THREE from "three";
import type { GhostKind } from "../mall/layout";

export interface RigState {
  /** Walking or running right now. */
  moving: boolean;
  /** Fast (a chase) rather than a slow patrol. */
  fast: boolean;
  /** Head yaw relative to the body, radians (the listener turns toward sounds). */
  lookYaw: number;
  /** Looking around while standing. */
  searching: boolean;
  /** 0 far, 1 right up close (the listener lifts its head to the player/sound as this grows). */
  near: number;
}

export interface GhostRig {
  kind: GhostKind;
  root: THREE.Group;
  /** Eye-top height, metres. */
  height: number;
  /** Named pivots for the kill scenes: head, jaw, mouth (listener), armL, armR, torso. */
  parts: Record<string, THREE.Object3D>;
  update(dt: number, s: RigState): void;
  /** Mannequin only: pick one of POSES. */
  setPose(n: number): void;
  /** Hides or shows the whole rig. */
  setVisible(on: boolean): void;
  /**
   * Pose one part (a key of `parts`) by a rotation in the rig frame, radians: +X right, +Y up, -Z forward.
   * rx > 0 swings a hanging limb forward, rx < 0 leans an upright part (spine, neck, head) forward,
   * ry > 0 turns left, jaw rx < 0 opens the mouth. Absolute (replaces the animation on that part until the
   * next update()); call it after update(). `add` rotates on top of the animation instead.
   */
  bend(part: string, x: number, y: number, z: number, add?: boolean): void;
  /** True once the Blender model has replaced the procedural placeholder. */
  readonly modelReady: boolean;
}

// ------------------------------------------------------------------ helpers

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

/** Deterministic noise so the textures are the same every run. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function stain(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgba: string): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

const mat = (color: number, rough = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });

/** A limb segment hanging down from its pivot: top at y 0, tip at y -len. */
function limb(len: number, rTop: number, rBot: number, m: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, 8, 1);
  g.translate(0, -len / 2, 0);
  return new THREE.Mesh(g, m);
}

function pivot(name: string, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Group {
  const p = new THREE.Group();
  p.name = name;
  p.position.set(x, y, z);
  parent.add(p);
  return p;
}

function ball(r: number, m: THREE.Material, sx = 1, sy = 1, sz = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

function finish(rig: Omit<GhostRig, "setVisible" | "setPose" | "bend" | "modelReady"> & { setPose?: (n: number) => void }): GhostRig {
  const root = rig.root;
  root.name = `GHOST_${rig.kind}`;
  return {
    ...rig,
    setPose: rig.setPose ?? (() => {}),
    setVisible: (on) => {
      root.visible = on;
    },
    // Procedural parts are pivots whose rotation is already in the rig frame.
    bend: (part, x, y, z, add) => {
      const o = rig.parts[part];
      if (!o) return;
      if (add) o.rotation.set(o.rotation.x + x, o.rotation.y + y, o.rotation.z + z);
      else o.rotation.set(x, y, z);
    },
    modelReady: false,
  };
}

// ------------------------------------------------------------------ clerk

function clerkShirtTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 256);
  const r = rng(11);
  ctx.fillStyle = "#3d5a45";
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 40; i++) stain(ctx, r() * 128, r() * 256, 10 + r() * 28, `rgba(${20 + r() * 40},8,6,${0.25 + r() * 0.4})`);
  // Faded name patch and logo.
  ctx.fillStyle = "#e9e2c8";
  ctx.fillRect(22, 70, 40, 12);
  ctx.fillStyle = "#222";
  ctx.font = "bold 10px sans-serif";
  ctx.fillText("LUCKY MART", 24, 79);
  stain(ctx, 70, 120, 34, "rgba(70,5,5,0.7)"); // old blood down the front
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  for (let y = 0; y < 256; y += 6) ctx.fillRect(0, y, 128, 1);
  return tex(c);
}

function clerkFaceTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = "#2a2220";
  ctx.fillRect(0, 0, 128, 128);
  const r = rng(5);
  for (let i = 0; i < 18; i++) stain(ctx, r() * 128, r() * 128, 8 + r() * 26, "rgba(10,2,2,0.7)");
  // The face is a dark smear: no eyes, just two sunk shadows and an open pale mouth.
  stain(ctx, 44, 52, 14, "rgba(0,0,0,0.95)");
  stain(ctx, 84, 52, 14, "rgba(0,0,0,0.95)");
  ctx.fillStyle = "#cfc8b4";
  ctx.beginPath();
  ctx.ellipse(64, 92, 14, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0a0405";
  ctx.beginPath();
  ctx.ellipse(64, 96, 9, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#cfc8b4";
  for (let k = -3; k <= 3; k++) ctx.fillRect(64 + k * 3 - 1, 78, 2, 5); // teeth
  ctx.strokeStyle = "rgba(120,10,10,0.8)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 112);
  ctx.lineTo(62, 128);
  ctx.stroke();
  return tex(c);
}

function buildClerk(): GhostRig {
  const root = new THREE.Group();
  const shirt = mat(0xffffff, 0.9, { map: clerkShirtTexture() });
  const trousers = mat(0x15161a, 0.95);
  const skin = mat(0x6e675c, 0.8);
  const faceM = mat(0xffffff, 0.8, { map: clerkFaceTexture() });
  const cap = mat(0x233a2c, 0.9);

  // Too tall and too thin: legs 1.0 m, torso 0.75 m, head 0.3 m.
  const hips = pivot("hips", 0, 1.0, 0, root);
  const legL = pivot("legL", -0.1, 0, 0, hips);
  const legR = pivot("legR", 0.1, 0, 0, hips);
  for (const l of [legL, legR]) l.add(limb(1.0, 0.07, 0.05, trousers));

  const torso = pivot("torso", 0, 0, 0, hips);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.78, 0.2), shirt);
  body.position.y = 0.39;
  torso.add(body);

  const shoulderY = 0.74;
  const armL = pivot("armL", -0.21, shoulderY, 0, torso);
  const armR = pivot("armR", 0.21, shoulderY, 0, torso);
  for (const a of [armL, armR]) {
    a.add(limb(0.55, 0.045, 0.035, shirt));
    const fore = pivot("fore", 0, -0.55, 0, a);
    fore.add(limb(0.55, 0.035, 0.03, skin)); // long arms: the hands hang by the knees
    const hand = ball(0.05, skin, 1, 1.8, 0.7);
    hand.position.y = -0.62;
    fore.add(hand);
  }
  // The dead torch in its right hand.
  const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.26, 8), mat(0x1c1c1c, 0.5, { metalness: 0.6 }));
  torchBody.position.set(0, -0.62, -0.1);
  torchBody.rotation.x = Math.PI / 2;
  armR.children[1].add(torchBody);
  const torchHead = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.035, 0.07, 8), mat(0x2a2a2a, 0.4, { metalness: 0.7 }));
  torchHead.position.set(0, -0.62, -0.25);
  torchHead.rotation.x = Math.PI / 2;
  armR.children[1].add(torchHead);

  const neck = pivot("neck", 0, 0.8, 0, torso);
  neck.rotation.x = 0.55; // head bowed
  const nk = limb(0.14, 0.04, 0.05, skin);
  nk.rotation.x = Math.PI;
  neck.add(nk);
  const head = pivot("head", 0, 0.15, 0, neck);
  const skull = ball(0.13, faceM, 1, 1.25, 1.05);
  skull.position.y = 0.1;
  skull.rotation.y = Math.PI / 2; // sphere UV centre faces +X, turn it to -Z
  head.add(skull);
  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    cap,
  );
  capDome.position.set(0, 0.17, 0.005);
  capDome.scale.set(1.02, 1.1, 1.1);
  head.add(capDome);
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.13), cap);
  brim.position.set(0, 0.2, -0.17);
  brim.rotation.x = 0.15;
  head.add(brim);

  root.add(hips);
  let t = 0;
  let jerk = 0;
  let jerkT = 0;
  return finish({
    kind: "clerk",
    root,
    height: 2.05,
    parts: { head, armL, armR, torso, neck },
    update(dt, s) {
      t += dt * (s.fast ? 7.5 : 4.2);
      const k = s.moving ? 1 : 0;
      // Shuffle: legs drag, shoulders sway, one arm swings, the other stays dead.
      legL.rotation.x = Math.sin(t) * 0.35 * k;
      legR.rotation.x = -Math.sin(t) * 0.35 * k;
      hips.position.y = 1.0 - Math.abs(Math.sin(t)) * 0.025 * k;
      torso.rotation.z = Math.sin(t) * 0.07 * k;
      torso.rotation.x = s.fast ? 0.25 : 0.08;
      armL.rotation.x = -Math.sin(t) * 0.25 * k;
      armR.rotation.x = s.fast ? 0.2 : 0.05; // the torch arm hangs
      // The head jerks to a new angle every so often.
      jerkT -= dt;
      if (jerkT <= 0) {
        jerkT = 0.25 + Math.random() * (s.searching ? 0.6 : 1.4);
        jerk = (Math.random() - 0.5) * (s.searching ? 1.4 : 0.6);
      }
      head.rotation.y += (jerk + s.lookYaw - head.rotation.y) * Math.min(1, dt * 30);
      head.rotation.z = Math.sin(t * 0.5) * 0.12 + jerk * 0.3;
    },
  });
}

// ------------------------------------------------------------------ listener

function listenerFaceTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = "#b9b2a6";
  ctx.fillRect(0, 0, 128, 128);
  const r = rng(23);
  for (let i = 0; i < 30; i++) stain(ctx, r() * 128, r() * 128, 6 + r() * 20, `rgba(90,70,70,${0.1 + r() * 0.25})`);
  // Skin stitched flat over the eyes: grey seams crossed with black thread.
  for (const ex of [44, 84]) {
    ctx.fillStyle = "#a79e92";
    ctx.beginPath();
    ctx.ellipse(ex, 50, 13, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#2a1414";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ex - 14, 50);
    ctx.lineTo(ex + 14, 50);
    ctx.stroke();
    for (let k = -12; k <= 12; k += 4) {
      ctx.beginPath();
      ctx.moveTo(ex + k, 44);
      ctx.lineTo(ex + k + 2, 57);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(110,15,15,0.6)";
    ctx.fillRect(ex - 13, 56, 26, 2);
  }
  // Two slit nostrils.
  ctx.fillStyle = "#3a2020";
  ctx.fillRect(60, 78, 3, 7);
  ctx.fillRect(66, 78, 3, 7);
  return tex(c);
}

function listenerSkinTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(64, 64);
  ctx.fillStyle = "#b3aca0";
  ctx.fillRect(0, 0, 64, 64);
  const r = rng(31);
  for (let i = 0; i < 14; i++) stain(ctx, r() * 64, r() * 64, 5 + r() * 14, `rgba(70,50,60,${0.15 + r() * 0.3})`);
  ctx.strokeStyle = "rgba(60,30,40,0.5)";
  for (let i = 0; i < 10; i++) {
    ctx.beginPath();
    ctx.moveTo(r() * 64, r() * 64);
    ctx.lineTo(r() * 64, r() * 64);
    ctx.stroke();
  }
  return tex(c);
}

function buildListener(): GhostRig {
  const root = new THREE.Group();
  const skin = mat(0xffffff, 0.55, { map: listenerSkinTexture() }); // wet-looking
  const faceM = mat(0xffffff, 0.55, { map: listenerFaceTexture() });
  const gums = mat(0x6a1a22, 0.4);
  const teeth = mat(0xcfc6a8, 0.5);

  const hips = pivot("hips", 0, 0.8, 0, root);
  const legL = pivot("legL", -0.13, 0, 0, hips);
  const legR = pivot("legR", 0.13, 0, 0, hips);
  for (const l of [legL, legR]) {
    l.add(limb(0.42, 0.08, 0.06, skin));
    const shin = pivot("shin", 0, -0.42, 0, l);
    shin.add(limb(0.42, 0.055, 0.04, skin));
    shin.rotation.x = -0.5;
  }

  // Hunched: the torso leans far forward; on a chase it drops toward all fours.
  const torso = pivot("torso", 0, 0, 0, hips);
  const spine = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.5, 4, 10), skin);
  spine.position.y = 0.3;
  torso.add(spine);
  const hump = ball(0.16, skin, 1, 0.8, 1);
  hump.position.set(0, 0.58, 0.1);
  torso.add(hump);

  const armL = pivot("armL", -0.24, 0.55, 0, torso);
  const armR = pivot("armR", 0.24, 0.55, 0, torso);
  for (const a of [armL, armR]) {
    a.add(limb(0.6, 0.05, 0.035, skin));
    const fore = pivot("fore", 0, -0.6, 0, a);
    fore.add(limb(0.6, 0.035, 0.025, skin));
    for (let f = -1; f <= 1; f++) {
      const claw = limb(0.2, 0.012, 0.002, teeth);
      claw.position.set(f * 0.025, -0.6, 0);
      claw.rotation.x = 0.35;
      fore.add(claw);
    }
  }

  const neck = pivot("neck", 0, 0.62, -0.05, torso);
  const head = pivot("head", 0, 0.05, 0, neck);
  const skull = ball(0.14, faceM, 1, 1.1, 1.05);
  skull.position.y = 0.1;
  skull.rotation.y = Math.PI / 2; // sphere UV centre faces +X, turn it to -Z
  head.add(skull);
  // The mouth is a black hole in the face; the huge lower jaw hangs from a hinge under the cheeks and drops further to gape.
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), new THREE.MeshBasicMaterial({ color: 0x050102 }));
  mouth.scale.set(1.1, 1.7, 0.5);
  mouth.position.set(0, -0.01, -0.13);
  head.add(mouth);
  const jaw = pivot("jaw", 0, 0.035, -0.05, head);
  const jawBone = ball(0.075, skin, 1.25, 2.7, 1.1);
  jawBone.position.set(0, -0.17, -0.085);
  jaw.add(jawBone);
  const tongue = ball(0.05, gums, 1, 0.5, 1.6);
  tongue.position.set(0, -0.03, -0.09);
  jaw.add(tongue);
  const lowerTeeth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 5, 12, Math.PI), teeth);
  lowerTeeth.rotation.x = Math.PI / 2;
  lowerTeeth.rotation.z = Math.PI;
  lowerTeeth.position.set(0, -0.005, -0.1);
  jaw.add(lowerTeeth);
  const upperTeeth = lowerTeeth.clone();
  upperTeeth.position.set(0, 0.04, -0.12);
  head.add(upperTeeth);

  root.add(hips);
  let t = 0;
  let clickT = 0;
  let crouch = 0;
  return finish({
    kind: "listener",
    root,
    height: 1.55,
    parts: { head, jaw, mouth, armL, armR, torso, neck },
    update(dt, s) {
      t += dt * (s.fast ? 9 : 3.2);
      const k = s.moving ? 1 : 0;
      crouch += ((s.fast && s.moving ? 1 : 0) - crouch) * Math.min(1, dt * 5);
      hips.position.y = 0.8 - crouch * 0.28;
      torso.rotation.x = 0.75 + crouch * 0.55;
      legL.rotation.x = Math.sin(t) * 0.5 * k - crouch * 0.4;
      legR.rotation.x = -Math.sin(t) * 0.5 * k - crouch * 0.4;
      // Arms reach the floor when it runs, trail when it creeps.
      armL.rotation.x = -0.4 - crouch * 0.5 + Math.sin(t) * 0.5 * k * crouch;
      armR.rotation.x = -0.4 - crouch * 0.5 - Math.sin(t) * 0.5 * k * crouch;
      armL.rotation.z = -0.1;
      armR.rotation.z = 0.1;
      // Head up and turned to the sound, jaw twitching with wet clicks.
      neck.rotation.x = -0.75 - crouch * 0.6;
      head.rotation.y += (s.lookYaw + (s.searching ? Math.sin(t * 0.5) * 0.9 : 0) - head.rotation.y) * Math.min(1, dt * 8);
      clickT -= dt;
      if (clickT <= 0) {
        clickT = 0.12 + Math.random() * 0.5;
        jaw.rotation.x = -(0.35 + Math.random() * 0.3);
      } else jaw.rotation.x += (-0.12 - jaw.rotation.x) * Math.min(1, dt * 14);
    },
  });
}

// ------------------------------------------------------------------ mannequin

function dressTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = "#8d9aa0";
  ctx.fillRect(0, 0, 128, 128);
  const r = rng(41);
  ctx.fillStyle = "rgba(200,190,170,0.35)"; // faded print
  for (let i = 0; i < 50; i++) {
    ctx.beginPath();
    ctx.arc(r() * 128, r() * 128, 2 + r() * 5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 12; i++) stain(ctx, r() * 128, r() * 128, 10 + r() * 20, "rgba(40,30,20,0.35)");
  for (let x = 0; x < 128; x += 9) {
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.fillRect(x, 0, 2, 128);
  }
  return tex(c);
}

/** Arm, arm, head tilt (x raise, z out, head z, head y). Index = pose number. */
export const MANNEQUIN_POSES: readonly { armL: [number, number]; armR: [number, number]; headZ: number; headY: number; lean: number }[] = [
  { armL: [0.05, -0.1], armR: [0.05, 0.1], headZ: 0, headY: 0, lean: 0 },
  { armL: [0.1, -0.1], armR: [Math.PI * 0.95, 0.1], headZ: 0.1, headY: 0.2, lean: 0 }, // one arm straight up
  { armL: [0.2, -0.5], armR: [0.2, 0.5], headZ: 0.55, headY: 0, lean: 0.05 }, // head tilted, arms out
  { armL: [1.45, -0.05], armR: [1.45, 0.05], headZ: 0.1, headY: -0.15, lean: 0.12 }, // reaching for you
  { armL: [0.9, -0.2], armR: [0.1, 0.3], headZ: -0.4, headY: 0.4, lean: 0 }, // crouched in the Blender model
  { armL: [0.35, -0.14], armR: [0.35, 0.14], headZ: 0, headY: Math.PI * 0.92, lean: 0 }, // head turned right round
];

function buildMannequin(): GhostRig {
  const root = new THREE.Group();
  const plastic = mat(0xdedad0, 0.32, { metalness: 0.05 });
  const dressM = mat(0xffffff, 0.95, { map: dressTexture(), side: THREE.DoubleSide });

  const hips = pivot("hips", 0, 0.92, 0, root);
  const legL = pivot("legL", -0.09, 0, 0, hips);
  const legR = pivot("legR", 0.09, 0, 0, hips);
  for (const l of [legL, legR]) {
    l.add(limb(0.44, 0.065, 0.05, plastic));
    const knee = ball(0.05, plastic);
    knee.position.y = -0.44;
    l.add(knee);
    const shin = pivot("shin", 0, -0.44, 0, l);
    shin.add(limb(0.44, 0.048, 0.03, plastic));
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.2), plastic);
    foot.position.set(0, -0.46, -0.04);
    shin.add(foot);
  }

  const torso = pivot("torso", 0, 0, 0, hips);
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.32, 4, 12), plastic);
  chest.scale.set(1.1, 1, 0.75);
  chest.position.y = 0.3;
  torso.add(chest);
  // Faded dress: a lathe from the shoulders to the knee.
  const pts = [
    new THREE.Vector2(0.1, 0.62), new THREE.Vector2(0.17, 0.5), new THREE.Vector2(0.13, 0.32),
    new THREE.Vector2(0.15, 0.1), new THREE.Vector2(0.24, -0.25), new THREE.Vector2(0.27, -0.5),
  ];
  const dress = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), dressM);
  torso.add(dress);

  const armL = pivot("armL", -0.2, 0.56, 0, torso);
  const armR = pivot("armR", 0.2, 0.56, 0, torso);
  for (const a of [armL, armR]) {
    const sh = ball(0.05, plastic);
    a.add(sh);
    a.add(limb(0.3, 0.042, 0.034, plastic));
    const fore = pivot("fore", 0, -0.3, 0, a);
    fore.add(ball(0.035, plastic));
    fore.add(limb(0.28, 0.034, 0.025, plastic));
    const hand = ball(0.04, plastic, 0.8, 1.9, 0.5);
    hand.position.y = -0.34;
    fore.add(hand);
    for (let f = 0; f < 4; f++) {
      const fin = limb(0.07, 0.007, 0.004, plastic);
      fin.position.set((f - 1.5) * 0.013, -0.38, 0);
      fore.add(fin);
    }
  }

  const neck = pivot("neck", 0, 0.62, 0, torso);
  neck.add(limb(0.1, 0.03, 0.04, plastic));
  const head = pivot("head", 0, 0.1, 0, neck);
  const egg = ball(0.1, plastic, 0.9, 1.35, 1.0); // featureless egg
  egg.position.y = 0.1;
  head.add(egg);

  root.add(hips);
  let pose = 0;
  const apply = (n: number) => {
    const p = MANNEQUIN_POSES[n % MANNEQUIN_POSES.length];
    armL.rotation.set(p.armL[0], 0, p.armL[1]);
    armR.rotation.set(p.armR[0], 0, p.armR[1]);
    // Elbows stay slightly bent so it looks jointed, not carved.
    (armL.children[2] as THREE.Object3D).rotation.x = p.armL[0] > 1 ? 0.15 : 0.25;
    (armR.children[2] as THREE.Object3D).rotation.x = p.armR[0] > 1 ? 0.15 : 0.25;
    head.rotation.set(0, p.headY, p.headZ);
    torso.rotation.x = p.lean;
  };
  apply(0);
  return finish({
    kind: "mannequin",
    root,
    height: 1.78,
    parts: { head, armL, armR, torso, neck },
    // It never animates a walk: it only ever moves when nobody is looking.
    update() {},
    setPose(n) {
      pose = n;
      apply(pose);
    },
  });
}

/** The procedural figure: the placeholder while the GLB loads and the fallback if it cannot (see ./rig.ts). */
export function buildProceduralGhost(kind: GhostKind): GhostRig {
  return kind === "clerk" ? buildClerk() : kind === "listener" ? buildListener() : buildMannequin();
}
