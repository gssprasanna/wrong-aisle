import { Scare, clamp01, ease, type ScareCtx } from "./Scare";
import { attachModel, buildCorpse, poseModel } from "./kit";
import type { Character } from "../../world/character";
import type { Person } from "../people";

const CEILING = 2.8;
const STOP_AT = 0.9;
const LOOK_AT = 0.9;
const LEAVE_AT = 1.9;

/**
 * Just inside the door, something pale scuttles across the ceiling on all fours, belly down, stops
 * right above the doorway and turns its head down to look at you. Then it is gone, fast.
 */
export class CeilingCrawler extends Scare {
  readonly id = "ceilingCrawler";
  readonly strength = 2 as const;
  readonly duration = 2.3;
  readonly peak = 1.45;
  override readonly stingerAt = LOOK_AT + 0.2;
  private crawler!: Person;
  private model: Character | null = null;

  protected build(): void {
    this.crawler = buildCorpse(0x353a36, 1.75, { glow: 0x262926, neckStretch: 1.6, ghoul: true });
    // 'YXZ': lie down on the belly first (head toward +Z, the player), then turn about the vertical.
    this.crawler.root.rotation.order = "YXZ";
    this.crawler.root.rotation.set(Math.PI / 2, 0, 0);
    const p = this.crawler.parts;
    // Spread like a spider on the ceiling.
    p.armL.rotation.z = 1.35;
    p.armR.rotation.z = -1.35;
    p.legL.rotation.z = 0.9;
    p.legR.rotation.z = -0.9;
    this.root.add(this.crawler.root);
    // The MPFB crawler is authored standing, limbs splayed; it is laid belly down the same way as the capsule one.
    void attachModel("ceiling_crawler", this.root, 0.22).then((c) => {
      this.model = c;
      if (!c) return;
      c.root.rotation.order = "YXZ";
      c.root.rotation.set(Math.PI / 2, 0, 0);
      this.crawler.root.visible = false;
    });
  }

  override begin(ctx: ScareCtx): void {
    super.begin(ctx);
    ctx.sfx("drag", this.at(0, CEILING, 1));
  }

  update(t: number): void {
    const run = clamp01((t - 0.1) / (STOP_AT - 0.1));
    const away = clamp01((t - LEAVE_AT) / 0.25);
    const x = -2.6 + 2.7 * ease(run) + 4.5 * away * away;
    // Belly down under the ceiling, deep enough in that the lintel of the door does not hide it from the walkway.
    this.crawler.root.position.set(x, CEILING - 0.3, -2.5);
    const look = ease((t - LOOK_AT) / 0.35);
    if (this.model) {
      const m = this.model.root;
      // Lower and nearer than the capsule one: the door lintel would hide a body pressed to the ceiling.
      m.position.set(x, CEILING - 0.62, -2.0);
      m.visible = t > 0.1 && t < LEAVE_AT + 0.3;
      // The scuttle cycle runs while it moves and freezes when it stops; "look" blends its head round to you.
      const tm = t < LEAVE_AT ? Math.min(t, STOP_AT) : t;
      poseModel(this.model, { scuttle: tm * 1.4, look: 0 }, { scuttle: 1 - look, look }, true);
      return;
    }
    const p = this.crawler.parts;
    // Limbs scrabble while it moves.
    const moving = t > 0.1 && t < STOP_AT || t > LEAVE_AT ? 1 : 0.12;
    const ph = t * 24;
    p.armL.rotation.x = 0.5 * Math.sin(ph) * moving;
    p.armR.rotation.x = -0.5 * Math.sin(ph) * moving;
    p.legL.rotation.x = -0.45 * Math.sin(ph) * moving;
    p.legR.rotation.x = 0.45 * Math.sin(ph) * moving;
    // The head turns down toward the player (face along local +Y is world +Z).
    p.head.rotation.set(-1.15 * look, 0, 0.25 * look);
    this.crawler.root.visible = t > 0.1 && t < LEAVE_AT + 0.3;
  }
}
