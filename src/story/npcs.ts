import * as THREE from "three";
import { PLAYER_RADIUS } from "../mall/layout";
import { resolveCircle, type Rect } from "../world/collision";
import { characterUrl, loadCharacter, type Character } from "../world/character";
import { TrailFollower, stepToward, type Pt } from "./follower";
import { OWNER_SPEC, RAVI_SPEC, buildPerson, type Person, type PersonSpec } from "./people";

/** layout.ts yaw (0 faces -Z, 90 faces -X, 180 faces +Z) to the rotation.y of a model that faces +Z at rest. */
export const modelYaw = (yawDeg: number): number => Math.PI + (yawDeg * Math.PI) / 180;

const faceDir = (dx: number, dz: number): number => Math.atan2(dx, dz);

/**
 * Real MPFB people (public/models/people/*.glb, made by tools/blender/make_people.py). Until a GLB has loaded, or if it
 * fails to, the procedural person from people.ts stands in so the story never breaks.
 */
const OWNER_URL = characterUrl("people", "owner");
const RAVI_URL = characterUrl("people", "ravi");

/** Speed (m/s) at which each baked cycle plants its feet without sliding (measured by make_people.py). */
const OWNER_WALK_MPS = 1.07;
const RAVI_WALK_MPS = 1.68;
const RAVI_STUMBLE_MPS = 0.63;

/** Start loading both people now, so the intro does not wait for them. */
export function preloadPeople(): void {
  void loadCharacter(OWNER_URL);
  void loadCharacter(RAVI_URL);
}
if (typeof window !== "undefined") preloadPeople();

export interface Clip {
  name: string;
  timeScale: number;
  once?: boolean;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Which Mr. Anand clip plays: his walk cycle at the speed he moves, else the talking loop. */
export function ownerClip(walking: boolean, speed: number): Clip {
  return walking ? { name: "walk", timeScale: clamp(speed / OWNER_WALK_MPS, 0.5, 2) } : { name: "talk", timeScale: 1 };
}

/** Which Ravi clip plays for a state and the speed he is moving at (m/s). */
export function raviClip(state: RaviState, speed: number, typing = false): Clip {
  if (state === "taken") return { name: "taken", timeScale: 1, once: true };
  if (state === "hiding") return { name: "crouch_hide", timeScale: 1 };
  if (speed > 0.05) {
    return state === "stumble"
      ? { name: "stumble", timeScale: clamp(speed / RAVI_STUMBLE_MPS, 0.6, 2) }
      : { name: "walk", timeScale: clamp(speed / RAVI_WALK_MPS, 0.5, 2.4) };
  }
  return { name: typing ? "type_keypad" : "idle_scared", timeScale: 1 };
}

/** Something with a model that walks on the floor plane. */
class Walker {
  readonly person: Person;
  x = 0;
  z = 0;
  protected yaw = 0;
  protected stride = 0;
  protected model: Character | null = null;
  private current: THREE.AnimationAction | null = null;
  private gone = false;

  constructor(spec: PersonSpec, protected readonly parent: THREE.Object3D, url: string) {
    this.person = buildPerson(spec);
    parent.add(this.person.root);
    void loadCharacter(url).then((c) => {
      if (!c) return; // keep the procedural stand-in
      if (this.gone) return c.dispose();
      this.model = c;
      this.onModel(c);
      parent.add(c.root);
      this.person.root.visible = false;
      this.sync();
    });
  }

  /** Hook for subclasses once the GLB is in (tweak materials, start an action). */
  protected onModel(_c: Character): void {}

  place(x: number, z: number, yaw: number): void {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.sync();
  }

  protected sync(): void {
    const target = this.model?.root ?? this.person.root;
    target.position.set(this.x, 0, this.z);
    target.rotation.y = this.yaw;
  }

  /** Crossfade to a clip. Returns false when only the procedural stand-in is showing. */
  protected play(clip: Clip, fade = 0.25): boolean {
    const m = this.model;
    const next = m?.actions.get(clip.name);
    if (!m || !next) return false;
    next.timeScale = clip.timeScale;
    if (next !== this.current) {
      next.reset();
      if (clip.once) {
        next.setLoop(THREE.LoopOnce, 1);
        next.clampWhenFinished = true;
      } else {
        next.setLoop(THREE.LoopRepeat, Infinity);
      }
      next.enabled = true;
      next.fadeIn(fade).play();
      this.current?.fadeOut(fade);
      this.current = next;
    }
    return true;
  }

  /** Turn smoothly toward `want` (radians). */
  protected turn(want: number, dt: number, rate = 8): void {
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * rate);
  }

  protected hide(): void {
    this.person.root.visible = false;
    if (this.model) this.model.root.visible = false;
  }

  dispose(): void {
    this.gone = true;
    this.model?.dispose();
    this.person.dispose();
  }
}

/** Mr. Anand: stands and talks, then walks his path out of the shop. */
export class Owner extends Walker {
  private path: Pt[] = [];
  private onDone: (() => void) | null = null;
  private talking = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private readonly qa = new THREE.Quaternion();
  private readonly qb = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();

  constructor(parent: THREE.Object3D) {
    super(OWNER_SPEC, parent, OWNER_URL);
  }

  protected override onModel(c: Character): void {
    this.play(ownerClip(this.path.length > 0, 1.15), 0); // never show the bind pose, even for one frame
    c.mixer.update(0);
    // The glasses texture has a see-through lens; three needs the material flagged to blend it.
    for (const mesh of c.meshes) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (/opticals|glasses/i.test(`${mesh.name} ${m.name}`)) {
          m.transparent = true;
          m.depthWrite = false;
        }
      }
    }
  }

  /** Walk the points in order at `speed` m/s, then call `done`. */
  walk(path: readonly Pt[], done: () => void): void {
    this.path = [...path];
    this.onDone = done;
  }

  /** `look` is where his eyes go while he talks (the player); he turns his head toward it, within limits. */
  update(dt: number, time: number, look?: Pt & { y?: number }): void {
    const next = this.path[0];
    const speed = 1.15;
    const m = this.model;
    if (m) {
      this.play(ownerClip(!!next, speed));
      m.mixer.update(dt);
      if (!next) this.lookAt(dt, look);
    }
    if (!next) {
      // A little life while he talks: small nod and a shift of weight.
      this.talking += dt;
      if (!m) {
        this.person.pose(0, 0, 0, 0);
        this.person.root.rotation.y = this.yaw + Math.sin(time * 0.9) * 0.04;
      }
      return;
    }
    const { p, moved } = stepToward({ x: this.x, z: this.z }, next, speed * dt);
    if (moved) this.turn(faceDir(next.x - this.x, next.z - this.z), dt);
    this.x = p.x;
    this.z = p.z;
    this.stride += dt * 6.5;
    if (!m) this.person.pose(this.stride, 1);
    this.sync();
    if (Math.hypot(next.x - p.x, next.z - p.z) < 0.05) {
      this.path.shift();
      if (this.path.length === 0) this.onDone?.();
    }
  }

  /** Turn neck and head toward `look` after the animation ran (max 55 degrees sideways, 20 up or down). */
  private lookAt(dt: number, look?: Pt & { y?: number }): void {
    const head = this.model?.bones.get("head");
    const neck = this.model?.bones.get("neck_01");
    const root = this.model?.root;
    if (!head || !neck || !root) return;
    let wantYaw = 0;
    let wantPitch = 0;
    if (look) {
      root.updateMatrixWorld(true);
      const local = this.v.set(look.x, look.y ?? 1.6, look.z);
      root.worldToLocal(local);
      const eye = 1.6;
      wantYaw = clamp(Math.atan2(local.x, local.z), -0.96, 0.96);
      wantPitch = clamp(-Math.atan2(local.y - eye, Math.hypot(local.x, local.z)), -0.35, 0.35);
    }
    const k = Math.min(1, dt * 4);
    this.lookYaw += (wantYaw - this.lookYaw) * k;
    this.lookPitch += (wantPitch - this.lookPitch) * k;
    for (const [bone, share] of [[neck, 0.4], [head, 0.6]] as const) {
      const parent = bone.parent;
      if (!parent) continue;
      parent.updateWorldMatrix(true, false);
      // The extra turn is made in the character's frame (yaw about its up, pitch about its x), then moved into the bone's frame.
      this.qa.setFromEuler(new THREE.Euler(this.lookPitch * share, this.lookYaw * share, 0, "YXZ"));
      const rootQ = root.getWorldQuaternion(this.qb);
      const worldDelta = rootQ.clone().multiply(this.qa).multiply(rootQ.clone().invert());
      const parentQ = parent.getWorldQuaternion(new THREE.Quaternion());
      const local = parentQ.clone().invert().multiply(worldDelta).multiply(parentQ);
      bone.quaternion.premultiply(local);
      bone.updateMatrixWorld(true);
    }
  }
}

export type RaviState = "stumble" | "follow" | "toHide" | "hiding" | "taken" | "gone";

/** Ravi: stumbles out of his room, then follows the player's trail, hides when the player hides. */
export class Ravi extends Walker {
  state: RaviState = "stumble";
  /** While he stands next to the keypad and `typing` is set he taps the buttons. */
  typing = false;
  private target: Pt | null = null;
  private readonly trail = new TrailFollower(1.5, 0.25);
  private dragDir: Pt = { x: 0, z: 1 };
  private dragT = 0;

  constructor(parent: THREE.Object3D, private readonly colliders: readonly Rect[]) {
    super(RAVI_SPEC, parent, RAVI_URL);
  }

  protected override onModel(c: Character): void {
    this.play(raviClip(this.state, 0), 0);
    c.mixer.update(0);
  }

  get alive(): boolean {
    return this.state !== "taken" && this.state !== "gone";
  }

  /** Walk (weakly, scared) to a point, then start following. */
  stumbleTo(x: number, z: number): void {
    this.state = "stumble";
    this.target = { x, z };
  }

  follow(): void {
    this.state = "follow";
    this.target = null;
  }

  /** The player went into a hiding spot whose entry point is `at`: wait close by, crouched. */
  hideNear(at: Pt): void {
    if (!this.alive || this.state === "stumble") return;
    const dx = this.x - at.x;
    const dz = this.z - at.z;
    const d = Math.hypot(dx, dz) || 1;
    this.target = { x: at.x + (dx / d) * 0.85, z: at.z + (dz / d) * 0.85 };
    this.state = "toHide";
  }

  unhide(): void {
    if (this.state === "toHide" || this.state === "hiding") this.follow();
  }

  /** A ghost reached him: he is dragged away from `from`. */
  takeAway(from: Pt): void {
    const dx = this.x - from.x;
    const dz = this.z - from.z;
    const d = Math.hypot(dx, dz) || 1;
    this.dragDir = { x: dx / d, z: dz / d };
    this.dragT = 0;
    this.state = "taken";
    if (this.model) this.yaw = faceDir(-this.dragDir.x, -this.dragDir.z); // yanked backwards, facing the ghost
  }

  distanceTo(x: number, z: number): number {
    return Math.hypot(this.x - x, this.z - z);
  }

  update(dt: number, player: Pt): void {
    if (this.state === "gone") return;
    this.trail.record(player.x, player.z);
    if (this.state === "taken") return this.updateTaken(dt);

    let speed = 0;
    if (this.state === "follow") this.target = this.trail.target(player.x, player.z);
    if (this.target) {
      const dist = Math.hypot(this.target.x - this.x, this.target.z - this.z);
      const max = this.state === "stumble" ? 1.0 : 3.4; // faster than the player's run (3.0) so he can catch up
      speed = dist < 0.04 ? 0 : Math.min(max, 0.8 + dist * 3);
      const { p, moved } = stepToward({ x: this.x, z: this.z }, this.target, speed * dt);
      if (moved) {
        this.turn(faceDir(this.target.x - this.x, this.target.z - this.z), dt);
        const out = resolveCircle(p, PLAYER_RADIUS, this.colliders);
        this.x = out.x;
        this.z = out.z;
      }
      if (this.state === "stumble" && dist < 0.05) this.follow();
      if (this.state === "toHide" && dist < 0.05) this.state = "hiding";
    }
    if (speed === 0) this.turn(faceDir(player.x - this.x, player.z - this.z), dt, 4); // looks at you
    if (this.model) {
      this.play(raviClip(this.state, speed, this.typing));
      this.model.mixer.update(dt);
    } else {
      this.stride += speed * dt * 2.4;
      const moving = speed > 0.05 ? Math.min(1, speed / 2) : 0;
      const crouch = this.state === "hiding" ? 1 : this.state === "toHide" ? 0.6 : 0;
      this.person.pose(this.stride, moving, crouch, this.state === "stumble" ? 0.5 : crouch > 0 ? 0.6 : 0.15);
    }
    this.sync();
  }

  private updateTaken(dt: number): void {
    // Yanked away fast, legs kicking, arms up, then lost in the dark.
    this.dragT += dt;
    const out = { x: this.x + this.dragDir.x * 4.2 * dt, z: this.z + this.dragDir.z * 4.2 * dt };
    const fixed = resolveCircle(out, PLAYER_RADIUS, this.colliders);
    this.x = fixed.x;
    this.z = fixed.z;
    if (this.model) {
      this.play(raviClip("taken", 4.2), 0.08);
      this.model.mixer.update(dt);
    } else {
      this.stride += dt * 16;
      this.person.pose(this.stride, 1, 0, 1);
      this.person.root.rotation.x = -0.6; // dragged on his back
    }
    this.sync();
    if (this.dragT > 1.2) {
      this.state = "gone";
      this.hide();
    }
  }
}
