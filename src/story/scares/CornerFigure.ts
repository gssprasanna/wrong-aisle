import * as THREE from "three";
import { Scare, ease, hash, type ScareCtx } from "./Scare";
import { buildPerson, type Person } from "../people";
import { attachModel, clipLength, poseModel } from "./kit";
import type { Character } from "../../world/character";

const TURN_AT = 0.9;
const TURN_TIME = 0.7;
const VANISH_AT = 2.0;

/**
 * A figure far too tall, with a neck too long, stands with its face to a corner and does not move.
 * Then its head turns round on that neck, almost all the way, and tilts sideways to look at you.
 * The torch flickers and it is gone.
 */
export class CornerFigure extends Scare {
  readonly id = "cornerFigure";
  readonly strength = 2 as const;
  readonly duration = 2.8;
  readonly peak = TURN_AT + TURN_TIME + 0.15;
  override readonly stingerAt = TURN_AT + TURN_TIME * 0.6;
  private figure!: Person;
  private model: Character | null = null;

  protected build(): void {
    // Two boards make the corner it faces.
    const board = new THREE.MeshStandardMaterial({ color: 0x585c55, roughness: 0.95 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.6, 0.05), board);
    back.position.set(0.1, 1.3, -0.05); // the corner is just inside the door, so its face can be read from the walkway
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.6, 1.3), board);
    side.position.set(-0.65, 1.3, 0.6);
    this.figure = buildPerson({
      skin: 0xd2d5cc, hair: 0x0b0a09, shirt: 0x34363a, trousers: 0x25262a, shoes: 0x050505,
      height: 2.25, neckStretch: 2.8, armLength: 1.35, ghoul: true, glow: 0x232523,
    });
    this.figure.root.position.set(-0.2, 0, 0.55);
    this.figure.root.rotation.y = -Math.PI * 0.92; // face the corner; the head, turned ~170 degrees, then looks back at the door
    this.figure.pose(0, 0, 0, 0);
    this.figure.parts.elbowL.rotation.x = -0.35;
    this.figure.parts.elbowR.rotation.x = -0.35;
    this.root.add(back, side, this.figure.root);
    // The MPFB tall figure (neck 0.3 m too long, black eyes). Clip "turn" swings the head round and tips it.
    void attachModel("tall_figure", this.root).then((c) => {
      this.model = c;
      if (!c) return;
      c.root.position.copy(this.figure.root.position);
      c.root.rotation.y = this.figure.root.rotation.y;
      this.figure.root.visible = false;
    });
  }

  update(t: number, ctx: ScareCtx): void {
    const turn = ease((t - TURN_AT) / TURN_TIME);
    const shiver = t < TURN_AT ? 0.006 * Math.sin(t * 40) : 0; // a very small shiver while it stands still
    if (this.model) {
      // Almost all the way round (about 170 degrees past the body), then tipped onto its shoulder.
      const len = clipLength(this.model, "turn");
      const tilt = ease((t - TURN_AT - 0.35) / 0.5);
      poseModel(this.model, t < TURN_AT ? { stand: t } : { turn: (0.5 * turn + 0.5 * tilt) * len });
      this.model.root.rotation.z = shiver;
      this.model.root.visible = t < VANISH_AT + 0.02;
    } else {
      const head = this.figure.parts.head;
      head.rotation.y = 2.95 * turn;
      head.rotation.z = 1.25 * ease((t - TURN_AT - 0.35) / 0.5);
      head.rotation.x = -0.15 * turn;
      this.figure.root.rotation.z = shiver;
    }
    const flick = (t > VANISH_AT && t < VANISH_AT + 0.14) || (t > VANISH_AT + 0.3 && t < VANISH_AT + 0.4);
    ctx.torch.setFlicker(flick ? 0 : t > TURN_AT + 0.3 ? 0.35 + 0.65 * hash(Math.floor(t * 25)) : 1);
    if (!this.model) this.figure.root.visible = t < VANISH_AT + 0.02;
  }
}
