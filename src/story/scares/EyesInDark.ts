import * as THREE from "three";
import { Scare, clamp01, ease } from "./Scare";
import { canvasTexture } from "./kit";

const OPEN_AT = 0.4;
const FACE_AT = 1.2;
const EYES = 16;

interface Eye {
  g: THREE.Group;
  size: number;
  blinkAt: number;
  open: number;
}

/** Many eyes open in the dark room at once and catch the torch. Then a pale face forms around one pair. */
export class EyesInDark extends Scare {
  readonly id = "eyesInDark";
  readonly strength = 2 as const;
  readonly duration = 2.8;
  readonly peak = 1.9;
  override readonly stingerAt = OPEN_AT;
  private readonly eyes: Eye[] = [];
  private face!: THREE.Mesh;
  private faceMat!: THREE.MeshBasicMaterial;

  protected build(): void {
    const white = new THREE.MeshBasicMaterial({ color: 0xf3efd2 });
    const iris = new THREE.MeshBasicMaterial({ color: 0xb59a52 });
    const pupil = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const ball = new THREE.SphereGeometry(1, 12, 8);
    const disc = new THREE.CircleGeometry(1, 10);
    // Fixed spread, so every run and every screenshot is the same.
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const centre = new THREE.Vector3(0, 1.75, -2.6);
    for (let i = 0; i < EYES; i++) {
      const pair = i < 2;
      const pos = pair
        ? new THREE.Vector3(centre.x + (i === 0 ? -0.12 : 0.12), centre.y, centre.z)
        : new THREE.Vector3((rnd() - 0.5) * 3.4, 0.35 + rnd() * 2.2, -0.8 - rnd() * 3.2);
      const size = pair ? 0.05 : 0.025 + rnd() * 0.04 + (-pos.z - 0.8) * 0.01;
      const g = new THREE.Group();
      const eye = new THREE.Mesh(ball, white);
      eye.scale.set(size, size * 0.8, size * 0.4);
      const ir = new THREE.Mesh(disc, iris);
      ir.scale.setScalar(size * 0.55);
      ir.position.z = size * 0.42;
      const pu = new THREE.Mesh(disc, pupil);
      pu.scale.set(size * 0.12, size * 0.4, 1);
      pu.position.z = size * 0.43;
      g.add(eye, ir, pu);
      g.position.copy(pos);
      g.lookAt(pos.x * 0.3, 1.5, 3); // all look toward the doorway
      this.eyes.push({ g, size, blinkAt: 0.9 + ((i * 0.37) % 1.4), open: OPEN_AT + (i % 5) * 0.035 });
      this.root.add(g);
    }
    this.faceMat = new THREE.MeshBasicMaterial({
      map: canvasTexture(512, 640, (c) => this.drawFace(c)),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.6), this.faceMat);
    this.face.position.set(centre.x, 1.45, centre.z - 0.05);
    this.root.add(this.face);
  }

  /** A pale oval, black hollows where the eyes of the pair sit, and a grin far too wide. */
  private drawFace(g: CanvasRenderingContext2D): void {
    g.clearRect(0, 0, 512, 640);
    const skin = g.createRadialGradient(256, 300, 20, 256, 320, 280);
    skin.addColorStop(0, "#c9cbc0");
    skin.addColorStop(0.7, "#7c8078");
    skin.addColorStop(1, "rgba(30,32,30,0)");
    g.fillStyle = skin;
    g.beginPath();
    g.ellipse(256, 320, 205, 290, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#000";
    for (const x of [213, 299]) {
      g.beginPath();
      g.ellipse(x, 198, 42, 52, 0, 0, Math.PI * 2);
      g.fill();
    }
    // The mouth: a black crescent from cheek to cheek, with teeth.
    g.fillStyle = "#050202";
    g.beginPath();
    g.moveTo(96, 410);
    g.quadraticCurveTo(256, 640, 416, 410);
    g.quadraticCurveTo(256, 520, 96, 410);
    g.fill();
    g.fillStyle = "#d8d2b6";
    for (let i = 0; i < 17; i++) {
      const x = 118 + i * 17.5;
      const y = 436 + Math.sin((i / 16) * Math.PI) * 40;
      g.beginPath();
      g.moveTo(x - 6, y);
      g.lineTo(x + 6, y);
      g.lineTo(x, y + 20);
      g.fill();
    }
  }

  update(t: number): void {
    for (const e of this.eyes) {
      const opened = ease((t - e.open) / 0.1);
      // A quick blink, and every eye goes shut at the very end.
      const blink = t > e.blinkAt && t < e.blinkAt + 0.12 ? 0.05 : 1;
      const end = 1 - ease((t - 2.5) / 0.15);
      e.g.scale.set(1, Math.max(0.001, opened * blink * end), 1);
    }
    this.faceMat.opacity = 0.92 * ease((t - FACE_AT) / 0.5) * (1 - clamp01((t - 2.4) / 0.3));
  }
}
