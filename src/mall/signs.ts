import * as THREE from "three";
import { makeTex, type Ctx } from "./paint";

export type SignStyle = "section" | "door" | "warn" | "poster" | "light" | "exit" | "plain";

export interface Cell {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

const COLS = 4;
const ROWS = 16;
const CW = 256;
const CH = 64;

const STYLES: Record<SignStyle, { bg: string; fg: string; edge: string }> = {
  section: { bg: "#1d4a30", fg: "#eef0e0", edge: "#d8dccf" },
  door: { bg: "#d8d4c0", fg: "#1c1c1a", edge: "#2a2a28" },
  warn: { bg: "#d8c030", fg: "#1c1a10", edge: "#1c1a10" },
  poster: { bg: "#a42820", fg: "#f4ecd8", edge: "#f4ecd8" },
  light: { bg: "#e8e8dc", fg: "#202020", edge: "#202020" },
  exit: { bg: "#c01818", fg: "#ffffff", edge: "#ffffff" },
  plain: { bg: "#303236", fg: "#e0e0d8", edge: "#a0a098" },
};

/** One canvas holding every printed sign, so all signs share one material and one draw call. */
export class SignAtlas {
  readonly texture: THREE.CanvasTexture | null;
  private ctx: Ctx | null = null;
  private count = 0;
  private readonly cells = new Map<string, Cell>();

  constructor() {
    this.texture = makeTex(COLS * CW, ROWS * CH, (g, w, h) => {
      this.ctx = g;
      g.fillStyle = "#808080";
      g.fillRect(0, 0, w, h);
    }, { repeat: false });
  }

  /** The UV rectangle of a sign; draws it the first time. Same text and style share a cell. */
  cell(text: string, style: SignStyle = "section"): Cell {
    const key = `${style}:${text}`;
    const hit = this.cells.get(key);
    if (hit) return hit;
    const i = this.count++;
    if (i >= COLS * ROWS) throw new Error("SignAtlas full");
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const c: Cell = {
      u0: (col * CW + 1) / (COLS * CW),
      u1: ((col + 1) * CW - 1) / (COLS * CW),
      v1: 1 - (row * CH + 1) / (ROWS * CH),
      v0: 1 - ((row + 1) * CH - 1) / (ROWS * CH),
    };
    this.cells.set(key, c);
    if (this.ctx) this.draw(this.ctx, col * CW, row * CH, text, STYLES[style]);
    if (this.texture) this.texture.needsUpdate = true;
    return c;
  }

  private draw(g: Ctx, x: number, y: number, text: string, s: { bg: string; fg: string; edge: string }): void {
    g.fillStyle = s.bg;
    g.fillRect(x, y, CW, CH);
    g.strokeStyle = s.edge;
    g.lineWidth = 4;
    g.strokeRect(x + 4, y + 4, CW - 8, CH - 8);
    g.fillStyle = s.fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let px = 38;
    g.font = `bold ${px}px Arial, Helvetica, sans-serif`;
    const w = g.measureText(text).width;
    if (w > CW - 24) {
      px = Math.floor((px * (CW - 24)) / w);
      g.font = `bold ${px}px Arial, Helvetica, sans-serif`;
    }
    g.fillText(text, x + CW / 2, y + CH / 2 + 2);
  }
}
