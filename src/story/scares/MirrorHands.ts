import * as THREE from "three";
import { Scare, ease, type ScareCtx } from "./Scare";
import { buildHand, canvasTexture, paleMat } from "./kit";

const SLAMS = [0.25, 0.6, 0.95] as const;

/** Hands slam against a mirror from the inside, three times, and the glass cracks. */
export class MirrorHands extends Scare {
  readonly id = "mirrorHands";
  readonly strength = 2 as const;
  readonly duration = 2.0;
  readonly peak = 1.2;
  private readonly hands: THREE.Group[] = [];
  private crack!: THREE.Mesh;
  private slammed = 0;

  protected build(): void {
    const glass = new THREE.MeshStandardMaterial({ color: 0x20292b, metalness: 0.85, roughness: 0.18, emissive: 0x0a1012 });
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.7), glass);
    mirror.position.set(0, 1.4, 0);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.8, 0.05), new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.7 }));
    frame.position.set(0, 1.4, -0.03);
    this.crack = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.7),
      new THREE.MeshBasicMaterial({
        map: canvasTexture(256, 400, (g) => {
          g.strokeStyle = "rgba(220,230,230,0.85)";
          g.lineWidth = 2;
          for (const [x, y] of [[90, 160], [170, 230]]) {
            for (let a = 0; a < 9; a++) {
              g.beginPath();
              g.moveTo(x, y);
              let px = x;
              let py = y;
              for (let s = 0; s < 5; s++) {
                px += Math.cos(a * 0.7 + s) * (18 + s * 9);
                py += Math.sin(a * 0.7 + s * 0.6) * (18 + s * 9);
                g.lineTo(px, py);
              }
              g.stroke();
            }
          }
        }),
        transparent: true,
      }),
    );
    this.crack.position.set(0, 1.4, 0.004);
    this.crack.visible = false;
    this.root.add(frame, mirror, this.crack);
    const skin = paleMat(0xa9aca2);
    for (const [x, y, roll] of [[-0.22, 1.5, -0.2], [0.18, 1.2, 0.25]] as const) {
      const hand = buildHand(skin);
      hand.rotation.set(-Math.PI / 2, 0, roll); // flat on the glass, fingers up
      hand.position.set(x, y, 0.04);
      hand.scale.setScalar(2.2);
      this.hands.push(hand);
      this.root.add(hand);
    }
  }

  override begin(ctx: ScareCtx): void {
    super.begin(ctx);
    this.slammed = 0;
    this.crack.visible = false;
  }

  update(t: number, ctx: ScareCtx): void {
    // Each hand appears on its first slam, snaps to the glass from a little way off, and stays pressed there.
    this.hands.forEach((h, i) => {
      const first = SLAMS[i];
      h.visible = t >= first;
      h.position.z = 0.04 + 0.35 * (1 - ease((t - first) / 0.06));
    });
    while (this.slammed < SLAMS.length && t >= SLAMS[this.slammed]) {
      ctx.sfx("doorSlam", this.at(0, 1.4, 0));
      this.slammed++;
      ctx.torch.setFlicker(0.3);
    }
    if (t > SLAMS[2]) this.crack.visible = true;
    if (t > SLAMS[2] + 0.1) ctx.torch.setFlicker(1);
  }
}
