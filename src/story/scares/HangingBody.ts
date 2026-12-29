import * as THREE from "three";
import { Scare, type ScareCtx } from "./Scare";
import { attachModel, buildCorpse, poseModel } from "./kit";
import type { Character } from "../../world/character";
import type { Person } from "../people";

const CEILING = 2.8;
const FEET_Y = 0.5;
const OMEGA = 2.1; // pendulum about 2.3 m long

/** A body hangs from the ceiling and swings out of the dark into the torch beam, toward you. */
export class HangingBody extends Scare {
  readonly id = "hangingBody";
  readonly strength = 2 as const;
  readonly duration = 2.4;
  readonly peak = 0.75;
  private readonly pivot = new THREE.Group();
  private corpse!: Person;
  private model: Character | null = null;

  protected build(): void {
    this.pivot.position.set(0, CEILING, -0.4);
    this.corpse = buildCorpse(0x4a463a);
    this.corpse.root.position.y = FEET_Y - CEILING;
    this.corpse.pose(0, 0, 0, 0.5); // head forward, arms limp-ish
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, CEILING - FEET_Y - 1.7, 6), new THREE.MeshStandardMaterial({ color: 0x4d3f2c, roughness: 1 }));
    rope.position.y = -(CEILING - FEET_Y - 1.7) / 2;
    this.pivot.add(this.corpse.root, rope);
    this.root.add(this.pivot);
    // The MPFB man: neck stretched, head lolled, toes down. Same feet height as the capsule body.
    void attachModel("hanging_man", this.pivot).then((c) => {
      this.model = c;
      if (!c) return;
      c.root.position.y = FEET_Y - CEILING;
      this.corpse.root.visible = false;
    });
  }

  override begin(ctx: ScareCtx): void {
    super.begin(ctx);
    ctx.sfx("doorCreak", this.at(0, 2.4, -0.4));
  }

  update(t: number): void {
    // Swings toward the player (+Z) and back, getting smaller.
    this.pivot.rotation.x = -0.85 * Math.sin(OMEGA * t) * Math.exp(-0.25 * t);
    const body = this.model?.root ?? this.corpse.root;
    body.rotation.z = 0.04 * Math.sin(3.1 * t); // a slow twist
    body.rotation.y = 0.5 * Math.sin(1.3 * t);
    if (this.model) poseModel(this.model, { swing: t }, {}, true);
  }
}
