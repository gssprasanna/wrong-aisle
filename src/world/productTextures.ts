import * as THREE from "three";
import { seededRandom } from "./random";
import {
  ATLAS_H, ATLAS_W, CELL_H, CELL_W, PRODUCTS, SWATCH_SIZE, VARIANTS, brandOf, cellIndex, cellOrigin, faceSize,
  swatchOrigin, SWATCH_Y, WHITE_CELL, type Picture, type ProductType,
} from "./products";

type Ctx = CanvasRenderingContext2D;

const css = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
const luma = (n: number) => (((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
const inkFor = (bg: number) => (luma(bg) > 0.55 ? "#241f1a" : "#efe8d6");

function fitText(g: Ctx, text: string, maxW: number, maxPx: number): void {
  g.font = `bold ${maxPx}px Arial, Helvetica, sans-serif`;
  const w = g.measureText(text).width;
  if (w > maxW) g.font = `bold ${Math.max(6, Math.floor((maxPx * maxW) / w))}px Arial, Helvetica, sans-serif`;
}

/** The little picture on the label, drawn in a box of radius r around (x, y). */
function picture(g: Ctx, kind: Picture, x: number, y: number, r: number, ink: string, acc: string): void {
  g.save();
  g.translate(x, y);
  g.lineWidth = Math.max(2, r * 0.12);
  g.strokeStyle = ink;
  g.fillStyle = acc;
  const disc = (px: number, py: number, pr: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(px, py, pr, 0, Math.PI * 2);
    g.fill();
  };
  switch (kind) {
    case "bowl":
      g.beginPath();
      g.arc(0, -r * 0.1, r * 0.8, 0, Math.PI);
      g.closePath();
      g.fill();
      for (let i = -1; i <= 1; i++) disc(i * r * 0.35, -r * 0.2, r * 0.18, "#e6d9a8");
      break;
    case "tomato":
      disc(0, r * 0.1, r * 0.7, "#b8321f");
      g.fillStyle = "#3f6b2a";
      g.fillRect(-r * 0.3, -r * 0.7, r * 0.6, r * 0.22);
      break;
    case "wheat":
    case "sack":
      g.beginPath();
      g.moveTo(0, r);
      g.lineTo(0, -r * 0.8);
      g.stroke();
      for (let i = 0; i < 4; i++) {
        disc(-r * 0.25, -r * 0.7 + i * r * 0.4, r * 0.17, "#d9b95a");
        disc(r * 0.25, -r * 0.5 + i * r * 0.4, r * 0.17, "#d9b95a");
      }
      break;
    case "leaf":
      g.beginPath();
      g.ellipse(0, 0, r * 0.45, r * 0.85, 0.6, 0, Math.PI * 2);
      g.fillStyle = "#6f9a4a";
      g.fill();
      break;
    case "spiral":
      g.beginPath();
      for (let a = 0; a < 18; a += 0.4) g.lineTo(Math.cos(a) * a * r * 0.05, Math.sin(a) * a * r * 0.05);
      g.stroke();
      break;
    case "bean":
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.ellipse(-r * 0.4 + i * r * 0.4, (i % 2) * r * 0.3 - r * 0.15, r * 0.3, r * 0.2, 0.5, 0, Math.PI * 2);
        g.fillStyle = "#8a3a1e";
        g.fill();
      }
      break;
    case "fish":
      g.beginPath();
      g.ellipse(-r * 0.1, 0, r * 0.65, r * 0.32, 0, 0, Math.PI * 2);
      g.moveTo(r * 0.5, 0);
      g.lineTo(r * 0.95, -r * 0.35);
      g.lineTo(r * 0.95, r * 0.35);
      g.closePath();
      g.fillStyle = "#7f9aa8";
      g.fill();
      break;
    case "drop":
      g.beginPath();
      g.moveTo(0, -r * 0.9);
      g.quadraticCurveTo(r * 0.8, r * 0.1, 0, r * 0.8);
      g.quadraticCurveTo(-r * 0.8, r * 0.1, 0, -r * 0.9);
      g.fillStyle = "#9cc6dc";
      g.fill();
      break;
    case "bubbles":
      disc(-r * 0.3, r * 0.2, r * 0.3, "#e8e0d0");
      disc(r * 0.25, -r * 0.1, r * 0.4, "#e8e0d0");
      disc(-r * 0.1, -r * 0.55, r * 0.18, "#e8e0d0");
      break;
    case "orange":
      disc(0, 0, r * 0.7, "#d98a2a");
      g.fillStyle = "#4a7a2a";
      g.fillRect(-r * 0.05, -r * 0.9, r * 0.1, r * 0.3);
      break;
    case "chip":
      g.beginPath();
      g.ellipse(0, 0, r * 0.8, r * 0.5, -0.4, 0, Math.PI * 2);
      g.fillStyle = "#e0b84a";
      g.fill();
      break;
    case "roll":
      for (let i = 0; i < 2; i++) {
        g.fillStyle = "#e8e4d8";
        g.fillRect(-r * 0.8 + i * r * 0.85, -r * 0.4, r * 0.75, r * 0.8);
        g.strokeRect(-r * 0.8 + i * r * 0.85, -r * 0.4, r * 0.75, r * 0.8);
      }
      break;
    case "jar":
      g.fillStyle = "#8a2a4a";
      g.fillRect(-r * 0.5, -r * 0.4, r, r * 1.0);
      g.fillStyle = "#d8d0b8";
      g.fillRect(-r * 0.55, -r * 0.65, r * 1.1, r * 0.25);
      break;
    case "pizza":
      disc(0, 0, r * 0.85, "#d8a84a");
      disc(-r * 0.3, -r * 0.2, r * 0.2, "#a8321f");
      disc(r * 0.3, r * 0.2, r * 0.2, "#a8321f");
      disc(r * 0.1, -r * 0.5, r * 0.15, "#a8321f");
      break;
    case "cone":
      g.beginPath();
      g.moveTo(-r * 0.4, 0);
      g.lineTo(r * 0.4, 0);
      g.lineTo(0, r * 0.9);
      g.closePath();
      g.fillStyle = "#c8903a";
      g.fill();
      disc(0, -r * 0.2, r * 0.45, "#efd0d8");
      break;
    case "pea":
      for (let i = 0; i < 4; i++) disc(-r * 0.6 + i * r * 0.4, (i % 2) * r * 0.3 - r * 0.15, r * 0.22, "#7ab04a");
      break;
    case "flake":
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(-r * 0.8, 0);
        g.lineTo(r * 0.8, 0);
        g.stroke();
        g.rotate(Math.PI / 3);
      }
      break;
    case "star":
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r * 0.8 : r * 0.35;
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath();
      g.fillStyle = "#f0d040";
      g.fill();
      break;
    case "bear":
      disc(0, r * 0.1, r * 0.6, "#a8784a");
      disc(-r * 0.45, -r * 0.45, r * 0.22, "#a8784a");
      disc(r * 0.45, -r * 0.45, r * 0.22, "#a8784a");
      disc(0, r * 0.25, r * 0.22, "#e8d0b0");
      break;
    case "block":
      for (let i = 0; i < 3; i++) {
        g.fillStyle = ["#d04a2a", "#2a6ab0", "#e8c83a"][i];
        g.fillRect(-r * 0.8 + i * r * 0.55, -r * 0.3 + (i % 2) * r * 0.35, r * 0.5, r * 0.5);
      }
      break;
    case "car":
      g.fillStyle = "#c83a2a";
      g.fillRect(-r * 0.8, -r * 0.1, r * 1.6, r * 0.45);
      g.fillRect(-r * 0.4, -r * 0.5, r * 0.8, r * 0.4);
      disc(-r * 0.45, r * 0.4, r * 0.2, "#1e1e1e");
      disc(r * 0.45, r * 0.4, r * 0.2, "#1e1e1e");
      break;
    case "screen":
      g.fillStyle = "#101820";
      g.fillRect(-r * 0.7, -r * 0.85, r * 1.4, r * 1.7);
      g.fillStyle = "#4a8ab8";
      g.fillRect(-r * 0.58, -r * 0.7, r * 1.16, r * 1.2);
      break;
    case "wave":
      g.beginPath();
      for (let x = -r * 0.9; x <= r * 0.9; x += r * 0.1) g.lineTo(x, Math.sin((x * 9) / r) * r * 0.35);
      g.stroke();
      disc(0, 0, r * 0.2, "#e8e8e0");
      break;
    case "bolt":
      g.beginPath();
      g.moveTo(r * 0.2, -r * 0.9);
      g.lineTo(-r * 0.5, r * 0.1);
      g.lineTo(-r * 0.05, r * 0.1);
      g.lineTo(-r * 0.25, r * 0.9);
      g.lineTo(r * 0.5, -r * 0.2);
      g.lineTo(r * 0.05, -r * 0.2);
      g.closePath();
      g.fillStyle = "#f0d040";
      g.fill();
      break;
    case "cup":
      g.fillStyle = "#e8e0d0";
      g.fillRect(-r * 0.5, -r * 0.4, r, r * 0.9);
      g.beginPath();
      g.arc(r * 0.55, 0, r * 0.28, -Math.PI / 2, Math.PI / 2);
      g.stroke();
      break;
    case "cow":
      disc(0, 0, r * 0.55, "#e8e4d8");
      disc(-r * 0.2, -r * 0.1, r * 0.15, "#2a2a28");
      disc(r * 0.25, r * 0.15, r * 0.2, "#2a2a28");
      break;
  }
  g.restore();
}

/** Draw one label at the physical aspect of its face. `dx..dx+dw` is the part that faces the aisle. */
function drawLabel(g: Ctx, t: ProductType, variant: number, type: number, W: number, H: number, dx: number, dw: number): void {
  const [base, accent] = t.pals[variant];
  const ink = inkFor(base);
  const accInk = inkFor(accent);
  const cx = dx + dw / 2;
  g.fillStyle = css(base);
  g.fillRect(0, 0, W, H);
  g.fillStyle = css(accent);
  g.fillRect(0, 0, W, H * 0.17);
  g.fillRect(0, H * 0.95, W, H * 0.05);
  g.textAlign = "center";
  g.textBaseline = "middle";
  const brand = brandOf(type, variant);
  g.fillStyle = accInk;
  fitText(g, brand, dw * 0.9, H * 0.11);
  g.fillText(brand, cx, H * 0.085);
  // The back of a round pack repeats the brand, small.
  if (dw < W) {
    g.fillStyle = ink;
    fitText(g, brand, W * 0.2, H * 0.08);
    g.fillText(brand, W * 0.1, H * 0.5);
    g.fillText(brand, W * 0.9, H * 0.5);
  }
  const r = Math.min(dw * 0.34, H * 0.21);
  g.fillStyle = "rgba(255,255,255,0.2)";
  g.beginPath();
  g.arc(cx, H * 0.42, r * 1.15, 0, Math.PI * 2);
  g.fill();
  picture(g, t.picture, cx, H * 0.42, r, ink, css(accent));
  g.fillStyle = ink;
  g.fillRect(dx + dw * 0.04, H * 0.66, dw * 0.92, H * 0.18);
  g.fillStyle = css(base);
  fitText(g, t.word, dw * 0.86, H * 0.14);
  g.fillText(t.word, cx, H * 0.75);
  g.fillStyle = ink;
  fitText(g, "NET 400 g", dw * 0.5, H * 0.05);
  g.fillText("NET 400 g", cx, H * 0.9);
}

/** Dull the cell: less colour, dust, specks, scuffs. Labels read as old stock, not glossy. */
function wear(g: Ctx, x: number, y: number, w: number, h: number, rand: () => number): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.globalCompositeOperation = "saturation";
  g.fillStyle = "rgba(128,128,128,0.4)";
  g.fillRect(x, y, w, h);
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "rgba(24,20,14,0.22)";
  g.fillRect(x, y, w, h);
  const dust = g.createLinearGradient(0, y, 0, y + h);
  dust.addColorStop(0, "rgba(40,36,28,0)");
  dust.addColorStop(1, "rgba(40,36,28,0.35)");
  g.fillStyle = dust;
  g.fillRect(x, y, w, h);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${rand() > 0.5 ? "230,225,205" : "20,18,14"},${0.05 + rand() * 0.12})`;
    g.fillRect(x + rand() * w, y + rand() * h, 1 + rand() * 4, 1 + rand() * 2);
  }
  g.restore();
}

/** The whole product atlas on one canvas: label cells on top, plain colour swatches along the bottom. */
export function drawProductAtlas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#3a3a36";
  g.fillRect(0, 0, ATLAS_W, ATLAS_H);
  const rand = seededRandom(4242);
  const scratch = document.createElement("canvas");
  const sg = scratch.getContext("2d")!;
  PRODUCTS.forEach((t, type) => {
    const face = faceSize(t);
    for (let v = 0; v < VARIANTS; v++) {
      const i = cellIndex(type, v);
      const o = cellOrigin(i);
      const H = CELL_H;
      const W = Math.round(Math.min(1024, Math.max(48, (H * face.w) / face.h)));
      scratch.width = W;
      scratch.height = H;
      // A wrapped label only shows its middle half to the aisle.
      const dw = face.wrap ? W / 2 : W;
      drawLabel(sg, t, v, type, W, H, face.wrap ? W / 4 : 0, dw);
      g.drawImage(scratch, 0, 0, W, H, o.x, o.y, CELL_W, CELL_H);
      wear(g, o.x, o.y, CELL_W, CELL_H, rand);
      const s = swatchOrigin(i);
      g.fillStyle = css(t.pals[v][0]);
      g.fillRect(s.x, s.y, SWATCH_SIZE / 2, SWATCH_SIZE);
      g.fillStyle = css(t.pals[v][1]);
      g.fillRect(s.x + SWATCH_SIZE / 2, s.y, SWATCH_SIZE / 2, SWATCH_SIZE);
    }
  });
  // Swatches get the same dulling, minus the specks.
  g.globalCompositeOperation = "saturation";
  g.fillStyle = "rgba(128,128,128,0.4)";
  g.fillRect(0, SWATCH_Y, ATLAS_W, ATLAS_H - SWATCH_Y);
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "rgba(24,20,14,0.22)";
  g.fillRect(0, SWATCH_Y, ATLAS_W, ATLAS_H - SWATCH_Y);
  const w = swatchOrigin(WHITE_CELL);
  g.fillStyle = "#cfcfcf";
  g.fillRect(w.x, w.y, SWATCH_SIZE, SWATCH_SIZE);
  return canvas;
}

let material: THREE.MeshStandardMaterial | null = null;

/** One material for every product in the store. Vertex colour multiplies the atlas. */
export function productMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  if (typeof document === "undefined") {
    // Node (tests): no canvas, so no atlas. Geometry is what matters there.
    material = new THREE.MeshStandardMaterial({ vertexColors: true });
    return material;
  }
  const map = new THREE.CanvasTexture(drawProductAtlas());
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.9, metalness: 0 });
  return material;
}
