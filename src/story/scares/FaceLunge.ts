import * as THREE from "three";
import { Scare, clamp01, ease, hash, type ScareCtx } from "./Scare";

const DARK_TIME = 0.5;
const LUNGE_TIME = 0.18;
const HOLD_TIME = 0.9;
const START_DIST = 1.5;
const END_DIST = 0.36;
const HEAD_HEIGHT = 1.62; // centre of the ghost's face above its feet

/**
 * The pale woman from the old game (reviewed and liked): the torch stutters and dies, then she is
 * suddenly right in front of you and lunges at your face. The game is frozen while it plays.
 * She is placed in world space in front of the camera, not at the door, so she is always in your face.
 */
export class FaceLunge extends Scare {
  readonly id = "faceLunge";
  readonly strength = 3 as const;
  readonly duration = DARK_TIME + LUNGE_TIME + HOLD_TIME;
  readonly peak = DARK_TIME + LUNGE_TIME + 0.25;
  override readonly freeze = true;
  override readonly stingerAt = DARK_TIME;
  private readonly head = new THREE.Group();
  private readonly arms: THREE.Object3D[] = [];
  // Cold light from below the face. Created once and only its intensity changes, so no shader rebuild.
  private readonly faceLight = new THREE.PointLight(0xbcd0d8, 0, 0.9, 2);
  private readonly base = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  override begin(ctx: ScareCtx): void {
    super.begin(ctx);
    this.base.copy(ctx.camera.position);
    ctx.camera.getWorldDirection(this.dir);
    this.dir.y = 0;
    this.dir.normalize();
    this.root.position.set(0, -100, 0); // hidden until she appears
    ctx.game.scene.add(this.faceLight);
  }

  update(t: number, ctx: ScareCtx): void {
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (t < DARK_TIME) {
      // The torch stutters, then dies just before she appears.
      ctx.torch.setFlicker(t > DARK_TIME - 0.12 ? 0 : hash(Math.floor(t * 30)) < 0.45 ? 0 : 0.6);
      this.root.position.y = -100;
      return;
    }
    const since = t - DARK_TIME;
    const k = ease(since / LUNGE_TIME);
    const dist = START_DIST + (END_DIST - START_DIST) * k;
    const { base, dir } = this;
    this.root.position.set(base.x + dir.x * dist, base.y - HEAD_HEIGHT - 0.02, base.z + dir.z * dist);
    this.root.lookAt(base.x, this.root.position.y, base.z);
    this.faceLight.position.set(base.x + dir.x * (dist - 0.22), base.y - 0.28, base.z + dir.z * (dist - 0.22));
    this.faceLight.intensity = calm || hash(since * 40) > 0.12 ? 0.9 : 0.2;
    // Arms swing up from the sides as she comes; the head tilts and twitches.
    for (const arm of this.arms) arm.rotation.x = 0.9 * (1 - k) - 0.08;
    this.head.rotation.z = 0.22 + (calm ? 0 : (hash(since * 25) - 0.5) * 0.12);
    this.head.rotation.x = -0.08 + (calm ? 0 : (hash(since * 31 + 3) - 0.5) * 0.05);
    ctx.torch.setFlicker(calm ? 1 : hash(since * 17) < 0.2 ? 0 : 1);
    if (!calm) {
      const shake = 0.035 * (1 - clamp01(since / (LUNGE_TIME + HOLD_TIME)));
      ctx.camera.position.set(base.x + (hash(since * 53) - 0.5) * shake, base.y + (hash(since * 59) - 0.5) * shake, base.z);
    }
  }

  override end(ctx: ScareCtx): void {
    ctx.camera.position.copy(this.base);
    this.faceLight.intensity = 0;
    this.faceLight.removeFromParent();
    super.end(ctx);
  }

  /** A pale, long-haired woman with hollow eyes and a jaw stretched too far. All procedural. */
  protected build(): void {
    const skin = new THREE.MeshStandardMaterial({ color: 0x9a9e95, roughness: 0.85, emissive: 0x101410, emissiveIntensity: 1 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.6, side: THREE.DoubleSide });
    const robe = new THREE.MeshStandardMaterial({ color: 0x23251f, roughness: 1, side: THREE.DoubleSide });

    // Head: a long skull with the face texture wrapped over the front half.
    this.head.position.y = HEAD_HEIGHT;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 18), skin);
    skull.scale.set(0.88, 1.5, 1);
    const faceTex = new THREE.CanvasTexture(drawFace());
    faceTex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.1015, 32, 24, 0, Math.PI, 0.1 * Math.PI, 0.82 * Math.PI),
      new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.8, emissive: 0xffffff, emissiveMap: faceTex, emissiveIntensity: 0.05 }),
    );
    face.scale.copy(skull.scale);
    this.head.add(skull, face);

    // Wet hair: strands hang from the crown, down the sides and back, and over the edges of the face.
    const strand = new THREE.PlaneGeometry(0.022, 1, 1, 6);
    strand.translate(0, -0.5, 0);
    const rand = mulberry(7);
    for (let i = 0; i < 70; i++) {
      // a = 0 is straight behind the head; |a| near 0.62 pi reaches the front edges of the face.
      const a = -Math.PI * 0.56 + (i / 69) * Math.PI * 1.12 + (rand() - 0.5) * 0.08;
      const s = new THREE.Mesh(strand, hairMat);
      const r = 0.105;
      s.position.set(Math.sin(a + Math.PI) * r, 0.13, Math.cos(a + Math.PI) * r * 1.05);
      const front = Math.abs(a) > Math.PI * 0.48;
      s.scale.y = (front ? 0.38 : 0.55) + rand() * 0.35;
      s.rotation.y = -a;
      s.rotation.x = front ? -0.12 : 0.18 + rand() * 0.1;
      s.rotation.z = (rand() - 0.5) * 0.25;
      this.head.add(s);
    }
    // A wet fringe over the face: it covers the left eye and the cheeks, and parts for one eye and the mouth.
    for (let i = 0; i < 24; i++) {
      const x = -0.088 + (i / 23) * 0.176 + (rand() - 0.5) * 0.006;
      if (x > -0.008 && x < 0.058) continue; // the parting over the right eye
      const s = new THREE.Mesh(strand, hairMat);
      const bulge = Math.sqrt(Math.max(0, 1 - (x / 0.1) ** 2));
      s.position.set(x, 0.14, 0.07 * bulge + 0.012);
      s.scale.set(0.4 + rand() * 0.35, 0.14 + rand() * 0.06 + Math.abs(x) * 2.4, 1);
      s.rotation.x = -0.32 - rand() * 0.06;
      s.rotation.y = x * 4;
      s.rotation.z = (rand() - 0.5) * 0.12;
      this.head.add(s);
    }
    this.root.add(this.head);

    // Neck, thin shoulders, a ragged gown fading into the dark.
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.2, 10), skin);
    neck.position.y = HEAD_HEIGHT - 0.2;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.32, 1.35, 12, 1, true), robe);
    body.position.y = HEAD_HEIGHT - 0.98;
    this.root.add(neck, body);

    // Long arms reaching for your face, with spread fingers.
    for (const sideX of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(sideX * 0.17, HEAD_HEIGHT - 0.3, 0);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.62, 8), skin);
      fore.rotation.x = Math.PI / 2;
      fore.position.z = 0.31;
      arm.add(fore);
      for (let f = 0; f < 4; f++) {
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.007, 0.13, 5), skin);
        finger.rotation.x = Math.PI / 2 + 0.35;
        finger.rotation.z = (f - 1.5) * 0.28 * sideX;
        finger.position.set((f - 1.5) * 0.012, 0.01, 0.66);
        arm.add(finger);
      }
      arm.rotation.y = -sideX * 0.18;
      this.arms.push(arm);
      this.root.add(arm);
    }
  }
}

/** The face, drawn front-centred on a 2:1 canvas (u 0.5 = straight ahead). */
function drawFace(): HTMLCanvasElement {
  const W = 1024;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const cx = W / 2;
  const skin = g.createRadialGradient(cx, H * 0.45, 20, cx, H * 0.5, W * 0.4);
  skin.addColorStop(0, "#b8bab0");
  skin.addColorStop(0.5, "#8a8e84");
  skin.addColorStop(1, "#3f443d");
  g.fillStyle = skin;
  g.fillRect(0, 0, W, H);
  const rand = mulberry(3);
  for (let i = 0; i < 220; i++) {
    g.fillStyle = `rgba(${40 + rand() * 40},${50 + rand() * 30},${40 + rand() * 30},${rand() * 0.08})`;
    g.beginPath();
    g.arc(rand() * W, rand() * H, 4 + rand() * 30, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "rgba(60,40,70,0.35)";
  g.lineWidth = 1.5;
  for (let i = 0; i < 26; i++) {
    let x = cx + (rand() - 0.5) * 360;
    let y = H * (0.15 + rand() * 0.7);
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (rand() - 0.5) * 30;
      y += (rand() - 0.5) * 30;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // Hollow eye sockets: bruised rims, black pits, a tiny pale glint deep inside.
  for (const ex of [cx - 62, cx + 62]) {
    const ey = H * 0.4;
    const rim = g.createRadialGradient(ex, ey, 10, ex, ey, 70);
    rim.addColorStop(0, "rgba(0,0,0,1)");
    rim.addColorStop(0.45, "rgba(10,5,8,0.95)");
    rim.addColorStop(0.75, "rgba(60,30,45,0.5)");
    rim.addColorStop(1, "rgba(60,30,45,0)");
    g.fillStyle = rim;
    g.beginPath();
    g.ellipse(ex, ey, 70, 58, 0, 0, Math.PI * 2);
    g.fill();
    if (ex < cx) {
      g.fillStyle = "#000";
      g.beginPath();
      g.ellipse(ex, ey + 4, 26, 22, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      // Right eye: wide open, bloodshot, a tiny pupil staring straight at you.
      g.fillStyle = "#d9d3c0";
      g.beginPath();
      g.ellipse(ex, ey + 2, 30, 20, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(150,20,25,0.55)";
      g.lineWidth = 1.2;
      for (let v = 0; v < 14; v++) {
        const a = rand() * Math.PI * 2;
        g.beginPath();
        g.moveTo(ex + Math.cos(a) * 29, ey + 2 + Math.sin(a) * 19);
        g.quadraticCurveTo(ex + Math.cos(a) * 18 + (rand() - 0.5) * 8, ey + Math.sin(a) * 12, ex + Math.cos(a) * 9, ey + 2 + Math.sin(a) * 6);
        g.stroke();
      }
      g.fillStyle = "#1a1210";
      g.beginPath();
      g.arc(ex - 2, ey + 3, 6.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#000";
      g.beginPath();
      g.arc(ex - 2, ey + 3, 3, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(20,8,10,0.9)";
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(ex, ey + 2, 31, 21, 0, 0, Math.PI * 2);
      g.stroke();
    }
    // Black tears running down.
    g.strokeStyle = "rgba(0,0,0,0.75)";
    for (let d = 0; d < 3; d++) {
      g.lineWidth = 3 + rand() * 4;
      const dx = ex - 18 + rand() * 36;
      g.beginPath();
      g.moveTo(dx, ey + 30);
      g.bezierCurveTo(dx + 4, ey + 80, dx - 6, ey + 120, dx + (rand() - 0.5) * 10, ey + 120 + rand() * 90);
      g.stroke();
    }
  }
  // Mouth: a long black scream, jaw dropped far past where it should stop.
  const mx = cx;
  const my = H * 0.74;
  const mouth = g.createRadialGradient(mx, my, 6, mx, my, 90);
  mouth.addColorStop(0, "#000");
  mouth.addColorStop(0.7, "#060203");
  mouth.addColorStop(1, "rgba(50,15,20,0.6)");
  g.fillStyle = mouth;
  g.beginPath();
  g.ellipse(mx, my, 40, 88, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#cfc6a8";
  for (let i = -3; i <= 3; i++) {
    g.beginPath();
    g.moveTo(mx + i * 9 - 4, my - 76 + Math.abs(i) * 4);
    g.lineTo(mx + i * 9 + 4, my - 76 + Math.abs(i) * 4);
    g.lineTo(mx + i * 9, my - 60 + Math.abs(i) * 4);
    g.fill();
  }
  g.strokeStyle = "rgba(40,10,12,0.8)";
  g.lineWidth = 2.5;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(mx + side * 34, my - 30);
    g.lineTo(mx + side * 58, my - 44);
    g.lineTo(mx + side * 70, my - 40);
    g.stroke();
  }
  g.fillStyle = "rgba(20,15,15,0.8)";
  for (const nx of [cx - 9, cx + 9]) {
    g.beginPath();
    g.ellipse(nx, H * 0.55, 4, 9, nx < cx ? 0.3 : -0.3, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
