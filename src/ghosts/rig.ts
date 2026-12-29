/**
 * Ghost rigs. The real ghosts are MPFB characters made in Blender (tools/blender/make_ghosts.py ->
 * public/models/ghosts/<kind>.glb, loaded with src/world/character.ts). buildGhost() returns a working rig at once
 * (the procedural figure from ./models) and swaps the GLB in when it has loaded. If the file is missing or broken
 * the procedural figure stays, so the game never breaks.
 *
 * Rig frame (same as the procedural rigs): faces -Z at yaw 0, feet on y = 0. bend() rotations are in that frame.
 * The GLB faces +Z, so it hangs under a wrapper turned half a circle.
 */
import * as THREE from "three";
import type { GhostKind } from "../mall/layout";
import { characterUrl, loadCharacter, type Character } from "../world/character";
import { buildProceduralGhost, type GhostRig, type RigState } from "./models";

/** Eye-top heights the perception code uses (the Listener is hunched, so lower than a person). */
const HEIGHT: Record<GhostKind, number> = { clerk: 2.02, listener: 1.5, mannequin: 1.92 };

/** Rig part name -> bone of the MPFB game_engine rig (`jaw` is added in make_ghosts.py). */
const PART_BONES: Record<string, string> = {
  head: "head", neck: "neck_01", jaw: "jaw", torso: "spine_02", spine: "spine_03", pelvis: "pelvis",
  armL: "upperarm_l", armR: "upperarm_r", foreL: "lowerarm_l", foreR: "lowerarm_r", handL: "hand_l", handR: "hand_r",
  legL: "thigh_l", legR: "thigh_r",
};

const TURN_ROUND = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const FADE = 0.25;
/** pose0..pose5 in mannequin.glb, same order as MANNEQUIN_POSES. */
const MANNEQUIN_CLIPS = 6;

interface BoneRest {
  bone: THREE.Bone;
  /** Local rotation at rest. */
  local: THREE.Quaternion;
  /** Rest orientation in the model frame. */
  world: THREE.Quaternion;
}

/** A loaded character as a ghost body: clips, bend(), and the small procedural touches per kind. */
export class ModelBody {
  readonly wrapper = new THREE.Group();
  private readonly rest = new Map<string, BoneRest>();
  private readonly touched = new Set<string>();
  private current: THREE.AnimationAction | null = null;
  private currentName = "";
  private jerk = 0;
  private jerkT = 0;
  private click = 0;
  private clickT = 0;
  private lookYaw = 0;
  private readonly e = new THREE.Euler();
  private readonly qa = new THREE.Quaternion();
  private readonly qb = new THREE.Quaternion();

  constructor(
    private readonly kind: GhostKind,
    readonly c: Character,
  ) {
    // The torch is bright at close range: keep skin and cloth matte and a little darker (the mannequin stays glossy).
    const shade = kind === "mannequin" ? 0.8 : kind === "listener" ? 0.55 : 0.7;
    for (const m of c.meshes) {
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const std = mat as THREE.MeshStandardMaterial;
        if (!std.isMeshStandardMaterial) continue;
        std.metalness = /torch/i.test(`${m.name} ${std.name}`) ? std.metalness : 0;
        std.roughness = kind === "mannequin" && !/dress/i.test(`${m.name} ${std.name}`) ? Math.max(0.28, std.roughness) : Math.max(0.88, std.roughness);
        std.color.multiplyScalar(shade);
      }
    }
    this.wrapper.name = "GHOST_MODEL";
    this.wrapper.rotation.y = Math.PI;
    this.wrapper.add(c.root);
    this.wrapper.updateMatrixWorld(true);
    const inv = c.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const wq = new THREE.Quaternion();
    for (const [name, bone] of c.bones) {
      bone.getWorldQuaternion(wq);
      this.rest.set(name, { bone, local: bone.quaternion.clone(), world: inv.clone().multiply(wq) });
    }
  }

  bone(part: string): THREE.Object3D | null {
    return this.rest.get(PART_BONES[part] ?? part)?.bone ?? null;
  }

  /**
   * Rotation (x, y, z) in the rig frame -> the bone-local delta the baked clips use: Rb^-1 * E * Rb with E in the
   * model frame (see tools/blender/wg_lib.py, where the same rotations are baked into the clips).
   */
  private delta(r: BoneRest, x: number, y: number, z: number): THREE.Quaternion {
    this.qa.setFromEuler(this.e.set(x, y, z, "XYZ"));
    this.qb.copy(TURN_ROUND).multiply(this.qa).multiply(TURN_ROUND);
    return this.qb.premultiply(r.world.clone().invert()).multiply(r.world);
  }

  bend(part: string, x: number, y: number, z: number, add = false): void {
    const r = this.rest.get(PART_BONES[part] ?? part);
    if (!r) return;
    const d = this.delta(r, x, y, z).clone();
    if (add) r.bone.quaternion.multiply(d);
    else r.bone.quaternion.copy(r.local).multiply(d);
    this.touched.add(r.bone.name);
  }

  /** Put every bone a caller bent back to rest, ready for the next animation frame. */
  private clearBends(): void {
    for (const n of this.touched) {
      const r = this.rest.get(n);
      if (r) r.bone.quaternion.copy(r.local);
    }
    this.touched.clear();
  }

  play(name: string, instant = false): void {
    const next = this.c.actions.get(name);
    if (!next || name === this.currentName) return;
    const prev = this.current;
    next.enabled = true;
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.reset();
    if (prev && !instant) next.crossFadeFrom(prev, FADE, false);
    else prev?.stop();
    next.play();
    this.current = next;
    this.currentName = name;
  }

  /** Mannequin: snap to pose n with no blending (it only ever moves when nobody is looking). */
  snapPose(n: number): void {
    this.clearBends();
    const name = `pose${n % MANNEQUIN_CLIPS}`;
    for (const [k, a] of this.c.actions) if (k !== name) a.stop();
    const a = this.c.actions.get(name);
    if (!a) return;
    a.reset().play();
    a.paused = true;
    this.current = a;
    this.currentName = name;
    this.c.mixer.update(0);
  }

  update(dt: number, s: RigState): void {
    this.clearBends();
    if (this.kind === "mannequin") {
      this.c.mixer.update(0);
      return;
    }
    this.play(s.moving ? (s.fast ? "run" : "walk") : s.searching ? "search" : "idle");
    this.c.mixer.update(dt);
    if (this.kind === "clerk") {
      // The head jerks to a new angle every so often, on top of the walk's own sway.
      this.jerkT -= dt;
      if (this.jerkT <= 0) {
        this.jerkT = 0.25 + Math.random() * (s.searching ? 0.6 : 1.4);
        this.jerk = (Math.random() - 0.5) * (s.searching ? 1.2 : 0.55);
      }
      this.lookYaw += (this.jerk + s.lookYaw - this.lookYaw) * Math.min(1, dt * 28);
      this.bend("head", 0, this.lookYaw, this.jerk * 0.3, true);
    } else {
      // The Listener turns toward sound and its jaw twitches with wet clicks. Close up it straightens out of its
      // crawling hunch and lifts its bowed head, so the sewn eyes and gape are seen, not just the top of the skull
      // (same absolute torso/spine/neck/head targets the kill scene's "rears up" beat uses, see killScenes.ts).
      this.lookYaw += (s.lookYaw - this.lookYaw) * Math.min(1, dt * 8);
      if (s.near > 0.01) {
        this.bend("torso", -(0.9 - 0.4 * s.near), 0, 0);
        this.bend("spine", -(0.7 - 0.35 * s.near), 0, 0);
        this.bend("neck", 0.5 - 0.2 * s.near, this.lookYaw * 0.55, 0);
        this.bend("head", 0.3 + 0.05 * s.near, this.lookYaw * 0.45, 0);
      } else {
        this.bend("neck", 0, this.lookYaw * 0.55, 0, true);
        this.bend("head", 0, this.lookYaw * 0.45, 0, true);
      }
      this.clickT -= dt;
      if (this.clickT <= 0) {
        this.clickT = 0.12 + Math.random() * 0.5;
        this.click = 0.2 + Math.random() * 0.25;
      } else this.click *= Math.max(0, 1 - dt * 12);
      this.bend("jaw", -this.click, 0, 0, true);
    }
  }
}

/**
 * The procedural figure until the GLB loads, then the Blender model. `parts` is rewritten in place, so the kill
 * scenes always see the live objects.
 */
export function buildGhost(kind: GhostKind): GhostRig {
  const proc = buildProceduralGhost(kind);
  const root = new THREE.Group();
  root.name = `GHOST_${kind}`;
  root.add(proc.root);
  let body: ModelBody | null = null;
  let pose = 0;
  const parts: Record<string, THREE.Object3D> = { ...proc.parts };
  const rig: GhostRig = {
    kind,
    root,
    height: HEIGHT[kind],
    parts,
    get modelReady() {
      return body !== null;
    },
    update(dt, s) {
      if (body) body.update(dt, s);
      else proc.update(dt, s);
    },
    setPose(n) {
      pose = n;
      if (body) body.snapPose(n);
      else proc.setPose(n);
    },
    setVisible(on) {
      root.visible = on;
    },
    bend(part, x, y, z, add) {
      if (body) body.bend(part, x, y, z, add);
      else proc.bend(part, x, y, z, add);
    },
  };
  void loadCharacter(characterUrl("ghosts", kind)).then((c) => {
    if (!c) return; // missing or broken file: keep the procedural figure
    const b = new ModelBody(kind, c);
    for (const part of Object.keys(PART_BONES)) {
      const o = b.bone(part);
      if (o) parts[part] = o;
    }
    root.remove(proc.root);
    root.add(b.wrapper);
    body = b;
    if (kind === "mannequin") b.snapPose(pose);
    else b.play("idle", true);
    b.update(0, { moving: false, fast: false, lookYaw: 0, searching: false, near: 0 });
  });
  return rig;
}
