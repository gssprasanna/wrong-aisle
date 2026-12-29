import * as THREE from "three";
import { seededRandom } from "../world/random";

export type Ctx = CanvasRenderingContext2D;

export interface TexOpts {
  repeat?: boolean;
  /** false for data textures (not colour). */
  srgb?: boolean;
  aniso?: number;
}

/** Draw a canvas texture. Returns null where there is no canvas (Node tests), so materials fall back to flat colour. */
export function makeTex(w: number, h: number, draw: (g: Ctx, w: number, h: number) => void, o: TexOpts = {}): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = o.aniso ?? 4;
  return t;
}

const speckle = (g: Ctx, w: number, h: number, rand: () => number, n: number, light: string, dark: string, size = 3) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rand() > 0.5 ? light : dark;
    g.globalAlpha = 0.03 + rand() * 0.08;
    g.fillRect(rand() * w, rand() * h, 1 + rand() * size, 1 + rand() * size);
  }
  g.globalAlpha = 1;
};

/** Plaster above a painted dado. u repeats every 3.2 m, v spans the wall height 0..3.2 m. */
export function wallTexture(): THREE.CanvasTexture | null {
  return makeTex(512, 512, (g, w, h) => {
    const rand = seededRandom(11);
    g.fillStyle = "#cfcabb";
    g.fillRect(0, 0, w, h);
    // v is up: canvas y = h at the floor.
    g.fillStyle = "#4d6a58";
    g.fillRect(0, h * (1 - 1.15 / 3.2), w, h);
    g.fillStyle = "#e0dcc8";
    g.fillRect(0, h * (1 - 1.18 / 3.2), w, 5);
    speckle(g, w, h, rand, 1400, "#ffffff", "#2a2418", 5);
    // water stains running down from the ceiling
    for (let i = 0; i < 5; i++) {
      const x = rand() * w;
      const gr = g.createLinearGradient(0, 0, 0, h * 0.5);
      gr.addColorStop(0, "rgba(90,78,40,0.25)");
      gr.addColorStop(1, "rgba(90,78,40,0)");
      g.fillStyle = gr;
      g.fillRect(x, 0, 6 + rand() * 18, h * 0.5);
    }
    // scuffs near the floor
    for (let i = 0; i < 60; i++) {
      g.fillStyle = "rgba(20,20,16,0.18)";
      g.fillRect(rand() * w, h * 0.8 + rand() * h * 0.2, 6 + rand() * 20, 2);
    }
  });
}

/** Dark corrugated sheet, used for the fence, shutter and roller door. */
export function corrugatedTexture(base = "#5a5f62"): THREE.CanvasTexture | null {
  return makeTex(128, 128, (g, w, h) => {
    const rand = seededRandom(21);
    for (let x = 0; x < w; x += 8) {
      const gr = g.createLinearGradient(x, 0, x + 8, 0);
      gr.addColorStop(0, "#1c1f20");
      gr.addColorStop(0.5, base);
      gr.addColorStop(1, "#1c1f20");
      g.fillStyle = gr;
      g.fillRect(x, 0, 8, h);
    }
    speckle(g, w, h, rand, 300, "#c8b090", "#000000", 3);
  });
}

export function ceilingTexture(): THREE.CanvasTexture | null {
  return makeTex(256, 256, (g, w, h) => {
    const rand = seededRandom(31);
    g.fillStyle = "#b8b6a8";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#6e6c60";
    g.lineWidth = 4;
    g.strokeRect(0, 0, w, h);
    speckle(g, w, h, rand, 500, "#ffffff", "#403a28", 3);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = "rgba(80,66,30,0.12)";
      g.beginPath();
      g.arc(rand() * w, rand() * h, 10 + rand() * 25, 0, 7);
      g.fill();
    }
  });
}

/** Worn vinyl floor tiles, one tile = 0.6 m. */
export function vinylTexture(a = "#aeb0a4", b = "#9ea094"): THREE.CanvasTexture | null {
  return makeTex(256, 256, (g, w, h) => {
    const rand = seededRandom(41);
    const n = 2;
    const s = w / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? a : b;
        g.fillRect(x * s, y * s, s, s);
      }
    }
    g.strokeStyle = "rgba(30,30,24,0.55)";
    g.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * s, 0);
      g.lineTo(i * s, h);
      g.moveTo(0, i * s);
      g.lineTo(w, i * s);
      g.stroke();
    }
    speckle(g, w, h, rand, 900, "#ffffff", "#1c1810", 6);
    // scuff trails where trolleys go
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = "rgba(20,18,14,0.14)";
      g.lineWidth = 1 + rand() * 2;
      g.beginPath();
      const x = rand() * w;
      const y = rand() * h;
      g.moveTo(x, y);
      g.lineTo(x + (rand() - 0.5) * 80, y + (rand() - 0.5) * 80);
      g.stroke();
    }
  });
}

export function smallTileTexture(): THREE.CanvasTexture | null {
  return makeTex(256, 256, (g, w, h) => {
    const rand = seededRandom(51);
    g.fillStyle = "#c8d0cc";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#7a8480";
    g.lineWidth = 2;
    for (let i = 0; i <= 8; i++) {
      g.beginPath();
      g.moveTo((i * w) / 8, 0);
      g.lineTo((i * w) / 8, h);
      g.moveTo(0, (i * h) / 8);
      g.lineTo(w, (i * h) / 8);
      g.stroke();
    }
    speckle(g, w, h, rand, 700, "#ffffff", "#403c2c", 8);
  });
}

export function concreteTexture(tint = "#7c7c76"): THREE.CanvasTexture | null {
  return makeTex(256, 256, (g, w, h) => {
    const rand = seededRandom(61);
    g.fillStyle = tint;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, rand, 2200, "#ffffff", "#000000", 4);
    g.strokeStyle = "rgba(0,0,0,0.25)";
    g.lineWidth = 2;
    g.strokeRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = "rgba(30,24,10,0.12)";
      g.beginPath();
      g.arc(rand() * w, rand() * h, 8 + rand() * 24, 0, 7);
      g.fill();
    }
  });
}

export function carpetTexture(): THREE.CanvasTexture | null {
  return makeTex(128, 128, (g, w, h) => {
    const rand = seededRandom(71);
    g.fillStyle = "#4a4e5a";
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, rand, 2500, "#9aa0b0", "#000000", 2);
  });
}

/** Wet dark asphalt with puddle shine. */
export function asphaltTexture(): THREE.CanvasTexture | null {
  return makeTex(256, 256, (g, w, h) => {
    const rand = seededRandom(81);
    g.fillStyle = "#26292a";
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, rand, 2500, "#a0a8a8", "#000000", 3);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = "rgba(120,140,150,0.16)";
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, 14 + rand() * 30, 8 + rand() * 14, 0, 0, 7);
      g.fill();
    }
  });
}

/** Grey TV static. A small canvas the update loop shifts around. */
export function staticTexture(seed = 5): THREE.CanvasTexture | null {
  return makeTex(64, 64, (g, w, h) => {
    const rand = seededRandom(seed);
    const img = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = 60 + rand() * 150;
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}

/** Soft round glow. */
export function glowTex(rgb = "255,214,150"): THREE.CanvasTexture | null {
  return makeTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 1, 32, 32, 32);
    gr.addColorStop(0, `rgba(${rgb},0.95)`);
    gr.addColorStop(0.35, `rgba(${rgb},0.25)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }, { repeat: false });
}

/** Colour bars, dim, for the demo TVs. */
export function tvTexture(): THREE.CanvasTexture | null {
  return makeTex(128, 72, (g, w, h) => {
    const cols = ["#c0c0c0", "#c0c000", "#00c0c0", "#00c000", "#c000c0", "#c00000", "#0000c0"];
    cols.forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect((i * w) / 7, 0, w / 7 + 1, h * 0.7);
    });
    g.fillStyle = "#101010";
    g.fillRect(0, h * 0.7, w, h * 0.3);
  }, { repeat: false });
}
