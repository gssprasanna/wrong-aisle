import * as THREE from "three";
import { Scare, ease, type ScareCtx } from "./Scare";
import { attachModel, buildCorpse, clipLength, poseModel } from "./kit";
import type { Character } from "../../world/character";
import type { Person } from "../people";

const OPEN_AT = 0.4;

/** A stall door bursts open with a scream, and a pale shape lunges out of the dark behind it. */
export class StallBurst extends Scare {
  readonly id = "stallBurst";
  readonly strength = 3 as const;
  readonly duration = 1.8;
  readonly peak = 0.9;
  override readonly stingerAt = OPEN_AT;
  private readonly hinge = new THREE.Group();
  private woman!: Person;
  private opened = false;
  private model: Character | null = null;

  protected build(): void {
    const wall = new THREE.MeshStandardMaterial({ color: 0x6f7a78, roughness: 0.6 });
    // Partitions left and right, a door on a left hinge.
    for (const x of [-0.58, 0.58]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.9, 1.5), wall);
      p.position.set(x, 1.05, -0.7);
      this.root.add(p);
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.04), new THREE.MeshStandardMaterial({ color: 0x0b0d0d }));
    back.position.set(0, 1.1, -1.4);
    this.hinge.position.set(-0.55, 0, 0);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.08, 1.8, 0.035), wall);
    door.position.set(0.54, 1.0, 0);
    this.hinge.add(door);
    this.woman = buildCorpse(0xcfcfc4, 1.68);
    this.woman.root.position.set(0, 0, -1.0);
    this.root.add(back, this.hinge, this.woman.root);
    // The MPFB woman (long wet hair over her face, one eye through it). Her "lunge" clip runs stand -> arms out.
    void attachModel("pale_woman", this.root).then((c) => {
      this.model = c;
      if (!c) return;
      c.root.position.set(0, 0, -1.0);
      this.woman.root.visible = false;
    });
  }

  override begin(ctx: ScareCtx): void {
    super.begin(ctx);
    this.opened = false;
  }

  update(t: number, ctx: ScareCtx): void {
    const k = ease((t - OPEN_AT) / 0.15);
    // Swings out toward the player (negative Y rotation), and bounces off the stop.
    this.hinge.rotation.y = -(t < OPEN_AT ? 0.04 * Math.sin(t * 60) : 1.7 * k - 0.15 * Math.sin(Math.max(0, t - OPEN_AT - 0.15) * 14) * Math.exp(-(t - OPEN_AT) * 3));
    // She leans out and stretches her arms toward you.
    const lunge = t < OPEN_AT ? 0 : ease((t - OPEN_AT) / 0.35);
    if (this.model) {
      this.model.root.position.z = -1.0 + 0.9 * lunge;
      poseModel(this.model, { lunge: lunge * clipLength(this.model, "lunge") });
    } else {
      this.woman.root.position.z = -1.0 + 0.9 * lunge;
      this.woman.root.rotation.x = 0.25 * lunge;
      this.woman.pose(0, 0, 0, lunge);
    }
    if (!this.opened && t >= OPEN_AT) {
      this.opened = true;
      ctx.sfx("doorSlam", this.at(0, 1.2, 0));
      ctx.sfx("screech", this.at(0, 1.6, -0.5));
    }
  }
}
