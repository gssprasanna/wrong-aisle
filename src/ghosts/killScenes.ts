/**
 * Kill scenes: about 2.5 s each, the camera is driven here. Each ghost model is posed into the camera's face,
 * a blood / flash overlay hangs off the camera, and sound one-shots go out at the right moments.
 */
import * as THREE from "three";
import type { GhostKind } from "../mall/layout";
import type { GhostRig } from "./models";

export const KILL_SECONDS = 2.5;

export interface KillHooks {
  sfx(kind: "grab" | "crunch" | "neckCrack" | "drag" | "bodyFall" | "screech" | "killClerk" | "killListener" | "killMannequin"): void;
  scare(): void;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};
/** 0 before `a`, 1 after `b`, smooth between. */
const ramp = (t: number, a: number, b: number) => ease((t - a) / (b - a));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

function bloodTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  let s = 7;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  // Heavy at the top and edges, with long drips.
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "rgba(120,6,8,0.95)");
  g.addColorStop(0.5, "rgba(95,4,6,0.75)");
  g.addColorStop(1, "rgba(80,3,5,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * 256;
    const y = rnd() * 400;
    const r = 6 + rnd() * 26;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${110 + rnd() * 50},4,6,0.95)`);
    rg.addColorStop(1, "rgba(100,0,0,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 26; i++) {
    const x = rnd() * 256;
    const len = 80 + rnd() * 380;
    ctx.fillStyle = `rgba(${95 + rnd() * 40},3,5,0.95)`;
    ctx.fillRect(x, 0, 2 + rnd() * 5, len);
    ctx.beginPath();
    ctx.arc(x + 2, len, 3 + rnd() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Overlay planes and a flare light that hang off the camera. Created once so the light count never changes. */
export class KillOverlay {
  readonly blood: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly flash: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly flare: THREE.PointLight;

  constructor(camera: THREE.Camera) {
    const mk = (m: THREE.MeshBasicMaterial, order: number) => {
      m.transparent = true;
      m.depthTest = false;
      m.depthWrite = false;
      m.fog = false;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      mesh.position.z = -0.2;
      mesh.renderOrder = order;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.name = "KILL_OVERLAY";
      camera.add(mesh);
      return mesh;
    };
    this.blood = mk(new THREE.MeshBasicMaterial({ map: bloodTexture(), opacity: 0 }), 998);
    this.flash = mk(new THREE.MeshBasicMaterial({ color: 0xffffff, opacity: 0 }), 999);
    this.blood.scale.set(0.9, 1.35, 1);
    this.flash.scale.set(1.6, 1.6, 1);
    this.flare = new THREE.PointLight(0xfff0c8, 0, 6, 1.5);
    this.flare.name = "KILL_FLARE";
    camera.add(this.flare);
    this.flare.position.set(0, 0, -0.5);
  }

  /** The one kill light, made at construction: its colour and place change per scene, never the light count. */
  setLight(color: number, x: number, y: number, z: number): void {
    this.flare.color.setHex(color);
    this.flare.position.set(x, y, z);
  }

  reset(): void {
    this.blood.visible = false;
    this.flash.visible = false;
    this.blood.material.opacity = 0;
    this.flash.material.opacity = 0;
    this.flare.intensity = 0;
  }

  setBlood(opacity: number, drop = 0): void {
    this.blood.visible = opacity > 0.01;
    this.blood.material.opacity = opacity;
    this.blood.position.y = 0.22 - drop * 0.3; // the blood runs down the screen
  }

  setFlash(color: number, opacity: number): void {
    this.flash.visible = opacity > 0.01;
    this.flash.material.color.setHex(color);
    this.flash.material.opacity = opacity;
  }
}

export class KillScene {
  private active: { kind: GhostKind; rig: GhostRig } | null = null;
  private t = 0;
  private hold = -1;
  private readonly fired = new Set<string>();
  private base = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fx: 0, fz: -1 };
  private shake = 1;
  private readonly tmp = new THREE.Vector3();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly overlay: KillOverlay,
    private readonly hooks: KillHooks,
    private readonly reducedMotion: () => boolean,
  ) {}

  get running(): boolean {
    return this.active !== null;
  }

  get time(): number {
    return this.t;
  }

  /** Start from the camera's current pose. `hold` freezes the scene at that many seconds (dev). */
  start(kind: GhostKind, rig: GhostRig, hold = -1): void {
    const c = this.camera;
    const e = new THREE.Euler().setFromQuaternion(c.quaternion, "YXZ");
    this.base = {
      x: c.position.x, y: c.position.y, z: c.position.z, yaw: e.y, pitch: e.x,
      fx: -Math.sin(e.y), fz: -Math.cos(e.y),
    };
    this.active = { kind, rig };
    this.t = hold >= 0 ? hold : 0; // dev: jump straight to the frozen moment, slow headless frames never get there
    this.hold = hold;
    this.fired.clear();
    this.shake = this.reducedMotion() ? 0.3 : 1;
    this.overlay.reset();
    // Whatever the torch is doing (or the power), the scene is lit by its own light.
    if (kind === "clerk") this.overlay.setLight(0xffd79a, 0, 0.1, -0.05); // the dead torch flares sickly yellow, right in its face
    else if (kind === "listener") this.overlay.setLight(0xd8604c, 0, -0.2, -0.3); // dim red from below
    else this.overlay.setLight(0xb4ccff, 0, 0.15, -0.1); // cold pale
    rig.setVisible(true);
    this.step(0);
  }

  /** Advance by dt. Returns true on the frame the scene ends. */
  update(dt: number): boolean {
    if (!this.active) return false;
    this.t += dt;
    if (this.hold >= 0 && this.t >= this.hold) {
      this.t = this.hold;
      this.step(0); // pose at the frozen time, never end
      return false;
    }
    this.step(dt);
    if (this.t >= KILL_SECONDS) {
      this.active = null;
      return true;
    }
    return false;
  }

  private once(id: string, at: number, fn: () => void): void {
    if (this.t >= at && !this.fired.has(id)) {
      this.fired.add(id);
      fn();
    }
  }

  /** Put the rig `d` metres in front of the original view, facing the camera, `lat` metres to its right. */
  private place(rig: GhostRig, d: number, lat = 0, y = 0): void {
    const b = this.base;
    const rx = -b.fz; // right = (cos yaw, -sin yaw) = (-fz, fx)
    const rz = b.fx;
    rig.root.position.set(b.x + b.fx * d + rx * lat, y, b.z + b.fz * d + rz * lat);
    rig.root.rotation.y = b.yaw + Math.PI;
  }

  private cam(x: number, y: number, z: number, yaw: number, pitch: number, roll = 0): void {
    this.camera.position.set(x, y, z);
    this.camera.rotation.set(pitch, yaw, roll, "YXZ");
  }

  /** Move the rig so its head sits at a world point (the head offset depends on the pose). */
  private headTo(rig: GhostRig, x: number, y: number, z: number): void {
    rig.root.updateMatrixWorld(true);
    rig.parts.head.getWorldPosition(this.tmp);
    rig.root.position.x += x - this.tmp.x;
    rig.root.position.y += y - this.tmp.y;
    rig.root.position.z += z - this.tmp.z;
  }

  private step(dt: number): void {
    const a = this.active;
    if (!a) return;
    if (a.kind === "clerk") this.clerk(a.rig, dt);
    else if (a.kind === "listener") this.listener(a.rig, dt);
    else this.mannequin(a.rig, dt);
  }

  /** Small camera shake that decays over `len` seconds from `at`. */
  private jolt(at: number, len: number, amp: number): number {
    const k = clamp01(1 - (this.t - at) / len);
    return this.t < at ? 0 : k * k * amp * this.shake * Math.sin(this.t * 90);
  }

  // ------------------------------------------------------------------ clerk

  private clerk(rig: GhostRig, dt: number): void {
    const b = this.base;
    const t = this.t;
    const o = this.overlay;
    // 0 - 0.45 it lunges, folds over you and grabs your face with both long hands; the dead torch flares.
    const lunge = ramp(t, 0.0, 0.45);
    this.place(rig, lerp(2.0, 0.8, lunge));
    rig.update(dt, { moving: lunge < 1, fast: true, lookYaw: 0, searching: false, near: lunge });
    if (t < 1.15) {
      // Absolute pose: folded over you, head upright so the face looks into the lens.
      rig.bend("torso", -lerp(0.1, 0.45, lunge), 0, 0);
      rig.bend("spine", -lerp(0.0, 0.4, lunge), 0, 0);
      rig.bend("neck", lerp(-0.2, 0.45, lunge), 0, lerp(0, 0.08, lunge));
      rig.bend("head", lerp(-0.2, 0.5, lunge), 0, lerp(0, 0.1, lunge));
      rig.bend("jaw", -0.25 * lunge, 0, 0);
      rig.bend("armL", lerp(0.2, 1.75, lunge), -0.12 * lunge, lerp(0.7, 0.55, lunge));
      rig.bend("armR", lerp(0.2, 1.75, lunge), 0.12 * lunge, lerp(-0.7, -0.55, lunge));
      rig.bend("foreL", -lerp(0.66, 0.35, lunge), 0, 0);
      rig.bend("foreR", -lerp(0.66, 0.35, lunge), 0, 0);
      rig.bend("handL", lerp(0, -0.5, lunge), 0, 0, true);
      rig.bend("handR", lerp(0, -0.5, lunge), 0, 0, true);
      // Its face comes down to inches from the lens, milky eyes in the frame.
      this.headTo(rig, b.x + b.fx * lerp(1.2, 0.34, lunge), b.y + lerp(0.2, -0.02, lunge), b.z + b.fz * lerp(1.2, 0.34, lunge));
    }
    this.once("voice", 0.1, () => this.hooks.sfx("killClerk"));
    this.once("grab", 0.4, () => {
      this.hooks.sfx("grab");
      this.hooks.scare();
    });

    const flare = ramp(t, 0.42, 0.55) * (1 - ramp(t, 0.8, 1.05));
    o.flare.intensity = (t < 1.7 ? 7 : 7 * (1 - ramp(t, 1.7, 2.4))) + flare * 6;
    o.setFlash(0xfff4d0, flare * (this.reducedMotion() ? 0.08 : 0.2));

    // 0.55 - 1.2 you fall backwards: the camera drops and tilts up to the ceiling and its head.
    const fall = ramp(t, 0.55, 1.15);
    this.once("fall", 0.95, () => this.hooks.sfx("bodyFall"));
    this.once("drag", 1.2, () => this.hooks.sfx("drag"));
    if (t < 1.15) {
      const sh = this.jolt(0.4, 0.3, 0.03);
      this.cam(
        b.x - b.fx * 0.5 * fall,
        lerp(b.y, 0.32, fall) + sh,
        b.z - b.fz * 0.5 * fall,
        b.yaw + sh,
        lerp(b.pitch, 0.95, fall),
        lerp(0, 0.25, fall),
      );
      rig.root.position.y = 0;
    } else {
      // Dragged by the ankle: the clerk walks on along the view direction, you slide after it, feet first.
      const away = (t - 1.15) * 1.6;
      const cx = b.x + b.fx * (away - 0.5);
      const cz = b.z + b.fz * (away - 0.5);
      rig.root.position.set(cx + b.fx * 2.1, 0, cz + b.fz * 2.1);
      rig.root.rotation.y = b.yaw;
      rig.update(dt, { moving: true, fast: false, lookYaw: 0, searching: false, near: 0 });
      this.cam(
        cx + Math.sin(t * 7) * 0.02 * this.shake,
        0.28 + Math.sin(t * 9) * 0.02 * this.shake,
        cz,
        b.yaw,
        0.3,
        0.25 + Math.sin(t * 5) * 0.03 * this.shake,
      );
    }
    const dark = ramp(t, 1.7, 2.45);
    if (t >= 1.15) o.setFlash(0x000000, dark);
  }

  // ------------------------------------------------------------------ listener

  private listener(rig: GhostRig, dt: number): void {
    const b = this.base;
    const t = this.t;
    const o = this.overlay;
    // 0 - 0.4: out of the dark, a leap across the gap.
    const leap = ramp(t, 0.05, 0.42);
    const d = lerp(4.5, 0.55, leap);
    this.place(rig, d, 0, Math.sin(leap * Math.PI) * 0.45);
    rig.update(dt, { moving: leap < 1, fast: true, lookYaw: 0, searching: false, near: leap });
    const gape = lerp(0.25, 0.95, ramp(t, 0.2, 0.5));
    rig.bend("jaw", -(gape + Math.sin(t * 60) * 0.03 * this.shake), 0, 0);
    rig.bend("armL", 1.9, 0, 0.35);
    rig.bend("armR", 1.9, 0, -0.35);
    // Rears up out of the crawl: upper body folded forward, face lifted to the lens.
    const rear = ramp(t, 0.15, 0.5);
    rig.bend("torso", -lerp(0.9, 0.5, rear), 0, 0);
    rig.bend("spine", -lerp(0.7, 0.35, rear), 0, 0);
    rig.bend("neck", lerp(0.5, 0.3, rear), 0, 0);
    rig.bend("head", lerp(0.3, 0.35, rear), 0, 0);

    // 0.4 - 0.85: the head fills the screen, the jaw wide: the camera is inside the mouth.
    if (t >= 0.42) {
      const k = ramp(t, 0.42, 0.8);
      rig.root.rotation.y = b.yaw + Math.PI;
      const hx = b.x + b.fx * lerp(0.95, 0.36, k);
      const hz = b.z + b.fz * lerp(0.95, 0.36, k);
      this.headTo(rig, hx, b.y - 0.1, hz);
    }
    // The torch beam is too narrow at this range: a little fill light so the open jaw is seen.
    o.flare.intensity = 5 + ramp(t, 0.2, 0.4) * 2.5 * (1 - ramp(t, 0.85, 1.0));
    this.once("crunch", 0.82, () => {
      this.hooks.sfx("crunch");
      this.hooks.scare();
    });
    this.once("voice", 0.05, () => this.hooks.sfx("killListener"));
    this.once("screech", 0.4, () => this.hooks.sfx("screech"));

    const hit = ramp(t, 0.8, 0.9);
    if (t < 0.8) {
      this.cam(b.x, b.y, b.z, b.yaw, b.pitch + this.jolt(0.05, 0.35, 0.02));
    } else {
      // Screen goes red; you fall sideways and the blood runs down.
      const fall = ramp(t, 0.9, 1.5);
      const sh = this.jolt(0.8, 0.4, 0.06);
      this.cam(
        b.x + -b.fz * 0.3 * fall,
        lerp(b.y, 0.3, fall) + sh,
        b.z + b.fx * 0.3 * fall,
        b.yaw + 0.3 * fall,
        lerp(b.pitch, -0.3, fall),
        lerp(0, 1.35, fall),
      );
      rig.bend("jaw", -lerp(0.95, 0.5, ramp(t, 0.9, 1.4)), 0, 0);
    }
    this.once("fall", 1.2, () => this.hooks.sfx("bodyFall"));
    o.setBlood(hit * 0.98, ramp(t, 0.9, 2.4));
    o.setFlash(0x7a0000, Math.max(0, 0.7 * (1 - ramp(t, 0.8, 1.05)) * hit) + 0.25 * ramp(t, 1.5, 2.3));
    if (t > 2.0) o.setFlash(0x000000, ramp(t, 2.0, 2.45));
  }

  // ------------------------------------------------------------------ mannequin

  private mannequin(rig: GhostRig, dt: number): void {
    const b = this.base;
    const t = this.t;
    const o = this.overlay;
    // You blink: black for a beat. When the view comes back it is in your face.
    const blink = t < 0.18 ? 0 : t < 0.32 ? 1 : 1 - ramp(t, 0.32, 0.4);
    this.once("blink", 0.2, () => rig.setPose(3)); // standing too close, reaching, its broken face to the lens
    const d = t < 0.25 ? 3.0 : 0.62;
    this.place(rig, d);
    rig.update(dt, { moving: false, fast: false, lookYaw: 0, searching: false, near: 1 });
    // Hands come up to the neck (below the lens): arms forward and in.
    const grip = ramp(t, 0.4, 0.85);
    rig.bend("armL", lerp(1.0, 1.25, grip), 0.3 * grip, lerp(0.5, 0.35, grip));
    rig.bend("armR", lerp(1.0, 1.25, grip), -0.3 * grip, lerp(-0.5, -0.35, grip));
    rig.bend("foreL", -lerp(0.5, 0.2, grip), 0, 0);
    rig.bend("foreR", -lerp(0.5, 0.2, grip), 0, 0);
    // The face is just above the lens, looking straight into it.
    this.headTo(rig, b.x + b.fx * lerp(0.62, 0.42, grip), b.y + 0.04 - 0.1 * grip, b.z + b.fz * lerp(0.62, 0.42, grip));
    o.flare.intensity = 0.7 + ramp(t, 0.35, 0.6) * 0.5;
    this.once("voice", 0.42, () => this.hooks.sfx("killMannequin"));
    this.once("grab", 0.7, () => this.hooks.sfx("grab"));

    // 1.2: sharp crack, the view snaps sideways and its head tilts the same way.
    const snap = ramp(t, 1.2, 1.26);
    this.once("crack", 1.2, () => {
      this.hooks.sfx("neckCrack");
      this.hooks.scare();
    });
    const sag = ramp(t, 1.3, 2.4);
    if (t >= 1.2) {
      // The blank head whips round to face you and tilts, inches from the lens.
      rig.bend("neck", 0, 0, 0.2 * snap);
      rig.bend("head", 0, 0, 0.9 * snap);
    }
    const sh = this.jolt(1.2, 0.35, 0.05);
    this.cam(
      b.x,
      lerp(b.y, 0.9, sag) + sh,
      b.z,
      b.yaw + 0.7 * snap,
      lerp(b.pitch, 0.1, snap) - 0.5 * sag,
      0.55 * snap + 0.5 * sag,
    );
    if (t < 0.4) o.setFlash(0x000000, blink);
    else if (t < 2.0) o.setFlash(0x000000, 0);
    else o.setFlash(0x000000, ramp(t, 1.95, 2.45));
  }
}
