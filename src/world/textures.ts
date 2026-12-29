import * as THREE from "three";
import { seededRandom } from "./random";

/** Small canvas-made textures, so Week 1 needs no image files. */

export function tileTexture(repeatX: number, repeatY: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const rand = seededRandom(7);
  const tiles = 4;
  const step = size / tiles;
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const shade = (x + y) % 2 === 0 ? 168 : 150;
      const n = Math.floor(rand() * 8);
      g.fillStyle = `rgb(${shade + n}, ${shade + n + 2}, ${shade + n - 4})`;
      g.fillRect(x * step, y * step, step, step);
    }
  }
  g.strokeStyle = "rgba(40, 40, 35, 0.6)";
  g.lineWidth = 2;
  for (let i = 0; i <= tiles; i++) {
    g.beginPath();
    g.moveTo(i * step, 0);
    g.lineTo(i * step, size);
    g.moveTo(0, i * step);
    g.lineTo(size, i * step);
    g.stroke();
  }
  // A little grime.
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(30, 28, 20, ${rand() * 0.08})`;
    const s = rand() * 10 + 2;
    g.fillRect(rand() * size, rand() * size, s, s);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function signTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 144;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1d3b2a";
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#d8dccf";
  g.lineWidth = 8;
  g.strokeRect(10, 10, c.width - 20, c.height - 20);
  g.fillStyle = "#e8ecdf";
  g.font = "bold 84px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, c.width / 2, c.height / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function canvasTexture(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** Yellow and black caution tape. Repeats along its length. */
export function tapeTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 32);
  g.fillStyle = "#d9b51c";
  g.fillRect(0, 0, 128, 32);
  g.fillStyle = "#16150f";
  for (let x = -32; x < 160; x += 32) {
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 16, 32);
    g.lineTo(x + 48, 0);
    g.lineTo(x + 32, 0);
    g.closePath();
    g.fill();
  }
  const t = canvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** A placeholder poster. A later worker swaps `material.map`. */
export function posterTexture(title: string, tint: string): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 360);
  g.fillStyle = "#cfc8b0";
  g.fillRect(0, 0, 256, 360);
  g.fillStyle = tint;
  g.fillRect(0, 0, 256, 90);
  g.fillStyle = "#f2efe2";
  g.font = "bold 34px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(title, 128, 46);
  g.fillStyle = "rgba(40, 36, 30, 0.55)";
  for (let i = 0; i < 6; i++) g.fillRect(28, 120 + i * 32, 200 - (i % 3) * 40, 12);
  g.fillStyle = tint;
  g.globalAlpha = 0.5;
  g.beginPath();
  g.arc(128, 300, 30, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  return canvasTexture(c);
}

/** Translucent frosted freezer glass with a door handle near the right edge. */
export function freezerGlassTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 256);
  g.fillStyle = "rgba(170, 205, 225, 0.16)";
  g.fillRect(0, 0, 128, 256);
  const rand = seededRandom(31);
  for (let i = 0; i < 220; i++) {
    g.fillStyle = `rgba(225, 240, 250, ${rand() * 0.18})`;
    g.fillRect(rand() * 128, rand() * 256, 1 + rand() * 6, 1 + rand() * 3);
  }
  g.strokeStyle = "rgba(20, 24, 26, 0.9)";
  g.lineWidth = 8;
  g.strokeRect(4, 4, 120, 248);
  g.fillStyle = "rgba(25, 28, 30, 0.95)";
  g.fillRect(104, 70, 8, 116);
  return canvasTexture(c);
}

/** Grey steel door with a STAFF ONLY plate. */
export function staffOnlyTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 256);
  g.fillStyle = "#4b5258";
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = "#343a3f";
  g.lineWidth = 4;
  g.strokeRect(10, 10, 108, 236);
  g.fillStyle = "#d9d6c6";
  g.fillRect(16, 50, 96, 54);
  g.fillStyle = "#7a1d18";
  g.font = "bold 24px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("STAFF", 64, 66);
  g.fillText("ONLY", 64, 90);
  g.fillStyle = "#c9c9c0";
  g.fillRect(100, 140, 10, 26); // handle
  return canvasTexture(c);
}

/** Category sign that hangs inside Aisle 7. */
export function hangingSignTexture(text: string): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 160);
  g.fillStyle = "#b8321f";
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = "#f0e9d6";
  g.lineWidth = 8;
  g.strokeRect(8, 8, 496, 144);
  g.fillStyle = "#f6f1e0";
  g.font = "bold 54px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 256, 84);
  return canvasTexture(c);
}

/** The small board next to the aisle sign. `draw(n)` repaints the lap number. */
export class LapBoardTexture {
  readonly texture: THREE.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;

  constructor() {
    const [c, g] = makeCanvas(128, 128);
    this.ctx = g;
    this.texture = canvasTexture(c);
    this.draw(0);
  }

  draw(n: number): void {
    const g = this.ctx;
    g.fillStyle = "#0d0f0e";
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "#d8dccf";
    g.lineWidth = 6;
    g.strokeRect(5, 5, 118, 118);
    g.fillStyle = "#9bd6a0";
    g.font = "bold 84px 'Courier New', monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(n), 64, 68);
    this.texture.needsUpdate = true;
  }
}

/** Soft round glow for the street lamp. */
export function glowTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, "rgba(255, 214, 150, 0.9)");
  grad.addColorStop(0.35, "rgba(255, 190, 110, 0.25)");
  grad.addColorStop(1, "rgba(255, 190, 110, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return canvasTexture(c);
}
