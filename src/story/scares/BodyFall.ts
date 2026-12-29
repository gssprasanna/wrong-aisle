import * as THREE from "three";
import { Scare, clamp01, ease, type ScareCtx } from "./Scare";
import { attachModel, buildCorpse, poseModel } from "./kit";
import type { Character } from "../../world/character";
import type { Person } from "../people";

const FALL_AT = 0.3;
const FALL_TIME = 0.45;

/**
 * A body that was propped against the inside of the door topples out of the doorway, limp, and lands
 * face down at your feet. Arms flung up, head lolling, knees giving way.
 */
export class BodyFall extends Scare {
  readonly id = "bodyFall";
  readonly strength = 2 as const;
  readonly duration = 2.0;
  readonly peak = FALL_AT + FALL_TIME * 0.6; // mid-fall, about 60 degrees over
  override readonly stingerAt = FALL_AT + FALL_TIME;
  private readonly pivot = new THREE.Group(); // at the feet
  private corpse!: Person;
  private landed = false;
  private model: Character | null = null;

  protected build(): void {
    this.corpse = buildCorpse(0x3c2c2a, 1.72, { trousers: 0x1e2024 });
    this.pivot.add(this.corpse.root);
    // A little way inside: it falls through the doorway (the door is at local z 2.2) and lands on the sill.
    this.pivot.position.set(0.05, 0, 1.0);
    this.root.add(this.pivot);
    // The MPFB body (baked "fall" clip: topples about its feet, lands face down). Until it loads, the capsule body plays.
    void attachModel("fall_body", this.pivot).then((c) => {
      this.model = c;
      if (c) this.corpse.root.visible = false;
    });
  }

  override begin(ctx: ScareCtx): void {
    super.begin(ctx);
    this.landed = false;
    ctx.sfx("doorCreak", this.at(0, 1, 1.9));
  }

  update(t: number, ctx: ScareCtx): void {
    const k = clamp01((t - FALL_AT) / FALL_TIME);
    if (this.model) {
      // 15 frames (0.625 s) from upright to flat, in FALL_TIME; the clip then settles on the floor.
      poseModel(this.model, { fall: ((t - FALL_AT) / FALL_TIME) * (15 / 24) });
      this.pivot.rotation.x = 0;
      if (!this.landed && k >= 1) {
        this.landed = true;
        ctx.sfx("bodyFall", this.at(0, 0.2, 3.0));
      }
      return;
    }
    const p = this.corpse.parts;
    // Leans, slips, then falls forward (toward +Z, the player) faster and faster, with a small bounce.
    const land = t - FALL_AT - FALL_TIME;
    const bounce = land > 0 ? 0.06 * Math.exp(-land * 7) * Math.abs(Math.sin(land * 16)) : 0;
    this.pivot.rotation.x = 0.07 * Math.sin(t * 5) * (1 - k) + k * k * (Math.PI / 2 - 0.02) - bounce;
    // Limp: arms thrown up and forward, head lolling back then forward, knees buckling.
    const fling = ease(k * 1.3);
    p.armL.rotation.set(-2.3 * fling, 0, 0.3 * fling);
    p.armR.rotation.set(-2.0 * fling, 0, -0.35 * fling);
    p.elbowL.rotation.x = -0.4 - 0.5 * fling;
    p.elbowR.rotation.x = -0.2 - 0.7 * fling;
    p.head.rotation.set(0.5 * Math.sin(k * 3) - 0.2, 0, 0.35 * fling);
    p.legL.rotation.x = -0.3 * fling;
    p.legR.rotation.x = 0.1 * fling;
    p.kneeL.rotation.x = 0.8 * fling;
    p.kneeR.rotation.x = 0.3 * fling;
    if (!this.landed && k >= 1) {
      this.landed = true;
      ctx.sfx("bodyFall", this.at(0, 0.2, 3.0));
    }
  }
}
