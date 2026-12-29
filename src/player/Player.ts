import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { resolveCircle, type Rect } from "../world/collision";
import type { EventBus } from "../game/events";
import { EYE_HEIGHT, PLAYER_RADIUS } from "../world/layout";
import { BREATH_MAX, GASP_AFTER, type HideSpotSpec } from "../mall/layout";
import { Breath, Stamina } from "./stamina";

const WALK_SPEED = 1.7; // m/s, a slow night-shift walk.
const FAST_SPEED = 3.0; // m/s while Shift is held: a brisk walk, not a sprint.
const EXHAUSTED_SPEED = 1.3; // a labouring walk while out of breath
const ACCEL = 10; // how fast the walk speeds up and slows down
const STRIDE = 0.7; // metres between footstep events
const BASE_POINTER_SPEED = 0.8;
const NOISE_WALK = 3; // metres a footstep carries
const NOISE_RUN = 10;
const NOISE_PANT = 6;
const NOISE_GASP = 8;
const PANT_EVERY = 1; // seconds between pants while exhausted
const HIDE_YAW = THREE.MathUtils.degToRad(55);
const HIDE_PITCH = THREE.MathUtils.degToRad(35);

const KEYS = {
  forward: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  fast: ["ShiftLeft", "ShiftRight"],
} as const;

type HideInfo = Pick<HideSpotSpec, "id" | "eye" | "yawDeg" | "enter">;

/** First-person walker: mouse look, WASD, stamina, noise, hiding and held breath. */
export class Player {
  readonly controls: PointerLockControls;
  private readonly pressed = new Set<string>();
  private readonly velocity = new THREE.Vector2(); // x, z in m/s
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly ray = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly raycaster = new THREE.Raycaster();
  private readonly interactHandlers = new Set<() => void>();
  private readonly stamina = new Stamina();
  private readonly breath = new Breath(BREATH_MAX, GASP_AFTER);
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");
  private walked = 0;
  /** True while the game runs (not paused). E only counts then. */
  private active = false;
  private sensitivity = 1;
  private locked = false;
  private running = false;
  private panting = 0;
  private hide: HideInfo | null = null;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    dom: HTMLElement,
    private readonly colliders: readonly Rect[],
    private readonly bus?: EventBus,
  ) {
    this.controls = new PointerLockControls(camera, dom);
    this.controls.pointerSpeed = BASE_POINTER_SPEED;
    window.addEventListener("keydown", (e) => {
      this.pressed.add(e.code);
      if (e.code === "KeyE" && !e.repeat && this.active) for (const fn of [...this.interactHandlers]) fn();
    });
    window.addEventListener("keyup", (e) => this.pressed.delete(e.code));
    window.addEventListener("blur", () => this.pressed.clear());
  }

  /** Game tells the player whether play is running. */
  setActive(on: boolean): void {
    this.active = on;
  }

  /** Mouse look speed multiplier (1 = default). */
  setSensitivity(k: number): void {
    this.sensitivity = k;
    this.applyLook();
  }

  private applyLook(): void {
    this.controls.pointerSpeed = this.locked ? 0 : BASE_POINTER_SPEED * this.sensitivity;
  }

  /** Kill scenes and cutscenes: no walking, no mouse look. The caller moves the camera itself. */
  setControlsLocked(on: boolean): void {
    this.locked = on;
    if (on) this.velocity.set(0, 0);
    this.applyLook();
  }

  get controlsLocked(): boolean {
    return this.locked;
  }

  /** Id of the hide spot the player is in, or null. */
  get hiddenIn(): string | null {
    return this.hide?.id ?? null;
  }

  /** Breath left 1..0 while holding it, else null. */
  get breathLeft(): number | null {
    return this.breath.left;
  }

  get holdingBreath(): boolean {
    return this.breath.holding;
  }

  get isExhausted(): boolean {
    return this.stamina.exhausted;
  }

  /** True while Shift is carrying the player at run speed (loud). */
  get isRunning(): boolean {
    return this.running;
  }

  /** Floor position of the feet. */
  get feet(): { x: number; z: number } {
    return { x: this.camera.position.x, z: this.camera.position.z };
  }

  /** Move the camera into a hide spot. Walking and collisions are off; look is limited around its facing. */
  enterHide(spot: HideInfo): void {
    this.hide = spot;
    this.velocity.set(0, 0);
    this.breath.reset();
    this.camera.position.set(spot.eye[0], spot.eye[1], spot.eye[2]);
    this.camera.rotation.set(0, THREE.MathUtils.degToRad(spot.yawDeg), 0, "YXZ");
  }

  /** Step out at the spot's `enter` point, facing out. Returns the spot id, or null when not hidden. */
  exitHide(): string | null {
    const spot = this.hide;
    if (!spot) return null;
    this.hide = null;
    if (this.breath.holding) this.bus?.emit("breath", { holding: false, gasp: false });
    this.breath.reset();
    this.camera.position.set(spot.enter.x, EYE_HEIGHT, spot.enter.z);
    this.camera.rotation.set(0, THREE.MathUtils.degToRad(spot.yawDeg), 0, "YXZ");
    return spot.id;
  }

  /** Move by a fixed offset. Yaw, pitch and speed stay, so nothing shows. */
  teleport(dx: number, dz: number): void {
    this.camera.position.x += dx;
    this.camera.position.z += dz;
  }

  /** Key E while playing. Returns a function that removes the handler. */
  onInteract(fn: () => void): () => void {
    this.interactHandlers.add(fn);
    return () => this.interactHandlers.delete(fn);
  }

  /**
   * The first of `objects` (or a child of one) that the crosshair touches within
   * `maxDist` metres, or null. Returns the object from the list, not the child mesh.
   */
  lookingAt(objects: readonly THREE.Object3D[], maxDist = 2): THREE.Object3D | null {
    this.raycaster.set(this.camera.getWorldPosition(this.ray), this.camera.getWorldDirection(this.dir));
    this.raycaster.far = maxDist;
    this.raycaster.camera = this.camera; // sprites (the key glint) need it to be raycast
    const hit = this.raycaster.intersectObjects([...objects], true)[0];
    if (!hit) return null;
    for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
      if (objects.includes(o)) return o;
    }
    return hit.object;
  }

  /** Put the player at a spot, facing yawDeg (0 = toward -Z). */
  place(x: number, z: number, yawDeg: number): void {
    this.camera.position.set(x, EYE_HEIGHT, z);
    this.camera.rotation.set(0, THREE.MathUtils.degToRad(yawDeg), 0, "YXZ");
    this.velocity.set(0, 0);
    this.hide = null;
  }

  update(dt: number): void {
    if (this.hide) {
      this.updateHidden(dt);
      return;
    }
    if (this.locked) return;

    const input = new THREE.Vector2(
      Number(this.isDown("right")) - Number(this.isDown("left")),
      Number(this.isDown("forward")) - Number(this.isDown("back")),
    );
    if (input.lengthSq() > 1) input.normalize();

    this.camera.getWorldDirection(this.forward);
    this.forward.y = 0;
    this.forward.normalize();
    this.right.crossVectors(this.forward, this.up).normalize();

    const wantsRun = this.isDown("fast") && input.lengthSq() > 0;
    const st = this.stamina.update(dt, wantsRun);
    this.running = wantsRun && st.canRun;
    if (st.changed) this.bus?.emit("player:exhausted", { on: this.stamina.exhausted });

    const speed = this.running ? FAST_SPEED : this.stamina.exhausted ? EXHAUSTED_SPEED : WALK_SPEED;
    const targetX = (this.forward.x * input.y + this.right.x * input.x) * speed;
    const targetZ = (this.forward.z * input.y + this.right.z * input.x) * speed;
    const k = 1 - Math.exp(-ACCEL * dt);
    this.velocity.x += (targetX - this.velocity.x) * k;
    this.velocity.y += (targetZ - this.velocity.y) * k;

    const pos = this.camera.position;
    const next = resolveCircle(
      { x: pos.x + this.velocity.x * dt, z: pos.z + this.velocity.y * dt },
      PLAYER_RADIUS,
      this.colliders,
    );
    // If a wall stopped us, drop the speed into it so we don't keep pushing.
    if (dt > 0) {
      this.velocity.x = (next.x - pos.x) / dt;
      this.velocity.y = (next.z - pos.z) / dt;
    }
    const step = Math.hypot(next.x - pos.x, next.z - pos.z);
    pos.x = next.x;
    pos.z = next.z;
    pos.y = EYE_HEIGHT;

    this.walked += step;
    if (this.walked >= STRIDE) {
      this.walked -= STRIDE;
      this.bus?.emit("player:step", { speed: this.velocity.length() });
      this.bus?.emit("noise", {
        x: pos.x,
        z: pos.z,
        radius: this.running ? NOISE_RUN : NOISE_WALK,
        kind: this.running ? "run" : "step",
      });
    }

    // Out of breath: loud panting about once a second.
    if (this.stamina.exhausted) {
      this.panting += dt;
      if (this.panting >= PANT_EVERY) {
        this.panting = 0;
        this.bus?.emit("noise", { x: pos.x, z: pos.z, radius: NOISE_PANT, kind: "pant" });
      }
    } else this.panting = 0;
  }

  /** Hidden: stay put, keep the view inside the spot's opening, run the breath hold. */
  private updateHidden(dt: number): void {
    const spot = this.hide!;
    this.running = false;
    if (!this.locked) {
      const base = THREE.MathUtils.degToRad(spot.yawDeg);
      this.euler.setFromQuaternion(this.camera.quaternion, "YXZ");
      let dy = this.euler.y - base;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.euler.y = base + THREE.MathUtils.clamp(dy, -HIDE_YAW, HIDE_YAW);
      this.euler.x = THREE.MathUtils.clamp(this.euler.x, -HIDE_PITCH, HIDE_PITCH);
      this.euler.z = 0;
      this.camera.quaternion.setFromEuler(this.euler);
    }

    // Hiding is also resting.
    const st = this.stamina.update(dt, false);
    if (st.changed) this.bus?.emit("player:exhausted", { on: this.stamina.exhausted });

    const step = this.breath.update(dt, !this.locked && this.pressed.has("Space"), true);
    if (step.started) this.bus?.emit("breath", { holding: true });
    if (step.ended) {
      this.bus?.emit("breath", { holding: false, gasp: step.ended.gasp });
      if (step.ended.gasp) {
        const p = this.camera.position;
        this.bus?.emit("noise", { x: p.x, z: p.z, radius: NOISE_GASP, kind: "gasp" });
      }
    }
  }

  private isDown(action: keyof typeof KEYS): boolean {
    return KEYS[action].some((code) => this.pressed.has(code));
  }
}
