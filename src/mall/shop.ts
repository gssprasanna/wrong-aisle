import * as THREE from "three";
import {
  CHECKOUTS, CLOTHES_RACKS, DESK, EXIT_SIGNS, FITTING_ROOMS, FREEZER_WALL, FRONT_SHUTTER, GONDOLAS, GONDOLA_HEIGHT,
  HALL, HALL_CEILING_Y, MANNEQUIN_STAND, MAP_BOARD, ROOMS, SECTIONS, type Rect2, type SectionId,
} from "./layout";
import { BuildCtx } from "./ctx";
import { Collect, atlasUV, box, boxMM, boxY, cyl, paint, quad, rod } from "./gb";
import type { Cell } from "./signs";
import { freezerRun } from "../world/freezers";
import { gondolaFace } from "../world/shelves";
import { seededRandom } from "../world/random";
import { makeTex } from "./paint";

const STOCK: Record<SectionId, "food" | "drinks" | "home" | "toys" | "tech" | "frozen" | "clothes"> = {
  frozen: "frozen", food: "food", drinks: "drinks", home: "home", toys: "toys", tech: "tech", clothes: "clothes",
};

export const COUNTER_TOP = 0.94;
/** Tech counter: the collider is a little smaller than the slab (the clerk's patrol point is 0.3 m from the slab edge). */
export const TECH_COUNTER = { slab: { x0: 5.8, x1: 7.2, z0: -7.22, z1: -6.5 }, collider: { x0: 5.8, x1: 7.2, z0: -7.15, z1: -6.5 } };
export const TOY_BIN: Rect2 = { x0: 1.15, x1: 2.05, z0: 1.7, z1: 2.3 };

/** A printed sign quad (one draw call for all signs). `rotY` 0 faces +Z, PI faces -Z. */
export function signQuad(cell: Cell, w: number, h: number, x: number, y: number, z: number, rotY: number): THREE.BufferGeometry {
  return atlasUV(quad(w, h, x, y, z, rotY), cell.u0, cell.v0, cell.u1, cell.v1);
}

export function buildShop(c: BuildCtx): void {
  const { mats, stat } = c;
  const rand = seededRandom(20261225);
  gondolas(c, rand);
  freezers(c, rand);
  hangingSigns(c);
  clothesArea(c, rand);
  checkouts(c);
  deskStatic(c);
  techCounter(c);
  toyBin(c, rand);
  frontWall(c);
  exitSigns(c);
  mapBoard(c);
  void stat;
  void mats;
}

// ------------------------------------------------------------------ gondolas

function gondolas(c: BuildCtx, rand: () => number): void {
  const { mats } = c;
  for (const g of GONDOLAS) {
    const len = g.rect.z1 - g.rect.z0;
    const col = new Collect();
    const a = gondolaFace({
      frontX: g.rect.x0, sign: 1, zStart: g.rect.z1, length: len, depth: 0.6, height: GONDOLA_HEIGHT, stock: STOCK[g.faces[0]], rand,
    });
    const b = gondolaFace({
      frontX: g.rect.x1, sign: -1, zStart: g.rect.z1, length: len, depth: 0.6, height: GONDOLA_HEIGHT, stock: STOCK[g.faces[1]], rand,
    });
    col.add(mats.atlas, ...a.frame, ...a.items, ...b.frame, ...b.items);
    const mesh = col.build(c.root, g.name)[0];
    mesh.name = g.name;
    c.named.set(g.name, mesh);
    c.solid(g.rect, true);
  }
  // TVs on three end caps (+Z end), dead after the power cut.
  for (const g of GONDOLAS.slice(3, 6)) {
    const x = (g.rect.x0 + g.rect.x1) / 2;
    const z = g.rect.z1;
    c.stat.add(mats.vc, boxMM([x - 0.52, 1.0, z], [x + 0.52, 1.64, z + 0.07], 0x0c0c0e));
    const screen = new THREE.PlaneGeometry(0.96, 0.54);
    screen.translate(x, 1.32, z + 0.075);
    c.stat.add(mats.tv, paint(screen, 0xffffff));
  }
}

function freezers(c: BuildCtx, rand: () => number): void {
  const f = FREEZER_WALL;
  const run = freezerRun({ frontX: f.x1, sign: -1, zStart: f.z1, length: f.z1 - f.z0, depth: f.x1 - f.x0, rand });
  c.stat.add(c.mats.atlas, ...run.body);
  c.stat.add(c.mats.freezerGlow, ...run.glow);
  c.stat.add(c.mats.glass, ...run.glass.map((g) => paint(g, 0xffffff)));
  c.solid(f);
}

// ------------------------------------------------------------------ hanging signs

function hangingSigns(c: BuildCtx): void {
  const { mats, stat } = c;
  const y = 2.6;
  const wires = (x: number, z: number, w: number) => {
    for (const dx of [-w / 2 + 0.1, w / 2 - 0.1]) stat.add(mats.metal, box(0.01, HALL_CEILING_Y - y, 0.01, x + dx, (HALL_CEILING_Y + y) / 2, z, 0x888880));
  };
  for (const s of SECTIONS) {
    const x = (s.rect.x0 + s.rect.x1) / 2;
    const z = s.id === "clothes" ? 6.4 : 3.8;
    const cell = mats.signs.cell(s.label, "section");
    stat.add(mats.sign, signQuad(cell, 1.8, 0.45, x, y, z + 0.015, 0), signQuad(cell, 1.8, 0.45, x, y, z - 0.015, Math.PI));
    wires(x, z, 1.8);
  }
  // Door signs over each back-room door, on the walkway side of the wall band.
  for (const room of ROOMS) {
    stat.add(mats.sign, signQuad(mats.signs.cell(room.label, "door"), 1.0, 0.25, room.door.x, 2.4, HALL.z0 + 0.012, 0));
  }
  stat.add(mats.sign, signQuad(mats.signs.cell("STAFF ONLY", "warn"), 0.8, 0.2, -8, 2.0, HALL.z0 + 0.012, 0));
}

// ------------------------------------------------------------------ clothes

const GARMENT = [0x6a7a9a, 0x8a5a5a, 0x5a7a62, 0xa89a6a, 0x4a4e5a, 0x9a7a8a, 0x7a8a8a, 0xb0a8a0, 0x7a3a3a, 0x3a4a6a];

function garment(out: THREE.BufferGeometry[], x: number, y: number, z: number, rotY: number, color: number, coat = false): void {
  const h = coat ? 1.0 : 0.7;
  const tx = Math.cos(rotY);
  const tz = -Math.sin(rotY);
  out.push(boxY(0.42, h, 0.05, x, y - h / 2 - 0.12, z, rotY, color));
  for (const s of [-1, 1]) out.push(boxY(0.2, coat ? 0.55 : 0.22, 0.05, x + tx * s * 0.3, y - (coat ? 0.4 : 0.24), z + tz * s * 0.3, rotY, color, 0.9));
  out.push(rod("x", 0.006, 0.12, x, y - 0.06, z, 0x888880, 4)); // hanger
}

function clothesArea(c: BuildCtx, rand: () => number): void {
  const { mats, stat } = c;
  const g: THREE.BufferGeometry[] = [];
  const hw: THREE.BufferGeometry[] = [];
  CLOTHES_RACKS.forEach((r, ri) => {
    hw.push(cyl(0.3, 0.03, r.x, 0.015, r.z, 0x2a2c2e, 10));
    hw.push(cyl(0.015, 1.7, r.x, 0.86, r.z, 0x9a9a94, 6));
    const ring = new THREE.TorusGeometry(0.52, 0.012, 4, 20);
    ring.rotateX(Math.PI / 2);
    ring.translate(r.x, 1.7, r.z);
    hw.push(paint(ring, 0x9a9a94));
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (i === 0 ? 0 : 0);
      const ang = i === 0 ? Math.PI / 2 : a;
      const coat = i === 0;
      garment(g, r.x + Math.cos(ang) * 0.52, 1.68, r.z + Math.sin(ang) * 0.52, -(ang + Math.PI / 2), coat ? 0x2a2e36 : GARMENT[Math.floor(rand() * GARMENT.length)], coat);
    }
    c.solidAt(r.x, r.z, 0.55, 0.55);
    void ri;
  });
  // Wall rails along the back wall of the clothes area.
  const z = HALL.z0 + 0.3;
  hw.push(rod("x", 0.012, 9.5, 15.25, 1.85, z, 0x9a9a94));
  for (const x of [10.5, 15, 19.5]) hw.push(box(0.03, 0.03, 0.3, x, 1.85, HALL.z0 + 0.15, 0x9a9a94));
  for (let x = 10.6; x < 19.8; x += 0.13) garment(g, x, 1.83, z, 0, GARMENT[Math.floor(rand() * GARMENT.length)]);
  stat.add(mats.vc, ...hw);
  stat.add(mats.cloth, ...g);

  // The mannequin's stand: an empty low podium. No collider: the ghost stands on it.
  const m = MANNEQUIN_STAND;
  stat.add(mats.vc, cyl(0.6, 0.16, m.x, 0.08, m.z, 0x3a3a3c, 16), cyl(0.5, 0.03, m.x, 0.175, m.z, 0xb8b4a8, 16));

  // Fitting rooms: partitions, benches and mirrors. Curtains are separate (hide spots).
  const zs = [...new Set(FITTING_ROOMS.flatMap((q) => [q.z0, q.z1]))];
  for (const zz of zs) {
    const q = FITTING_ROOMS[0];
    stat.add(mats.vc, box(q.x1 - q.x0, 2.0, 0.05, (q.x0 + q.x1) / 2, 1.0, zz, 0xa89a82));
    c.solid({ x0: q.x0, x1: q.x1, z0: zz - 0.04, z1: zz + 0.04 }, true);
  }
  for (const q of FITTING_ROOMS) {
    const zc = (q.z0 + q.z1) / 2;
    stat.add(mats.vc, box(0.5, 0.05, 0.9, q.x1 - 0.25, 0.415, zc, 0x6a4a30), box(0.46, 0.39, 0.86, q.x1 - 0.25, 0.195, zc, 0x4a3a2c));
    stat.add(mats.mirror, box(0.03, 1.1, 0.7, q.x1 - 0.015, 1.5, zc, 0xffffff));
  }
}

// ------------------------------------------------------------------ checkouts, desk

function checkouts(c: BuildCtx): void {
  const { mats, stat } = c;
  CHECKOUTS.forEach((q, i) => {
    const cx = (q.x0 + q.x1) / 2;
    const w = q.x1 - q.x0;
    stat.add(mats.vc,
      box(w, 0.88, 0.1, cx, 0.44, q.z0 + 0.05, 0x3a5a6e), // customer-side panel
      box(0.08, 0.88, q.z1 - q.z0 - 0.1, q.x0 + 0.04, 0.44, (q.z0 + q.z1) / 2 + 0.05, 0x3a5a6e),
      box(0.08, 0.88, q.z1 - q.z0 - 0.1, q.x1 - 0.04, 0.44, (q.z0 + q.z1) / 2 + 0.05, 0x3a5a6e),
      box(w, 0.04, q.z1 - q.z0, cx, COUNTER_TOP - 0.02, (q.z0 + q.z1) / 2, 0x8a8a84), // top, open underneath on the +Z side
      box(w - 0.2, 0.012, 0.42, cx - 0.1, COUNTER_TOP + 0.006, q.z0 + 0.3, 0x1a1a1c), // belt
      box(w - 0.2, 0.04, 0.02, cx - 0.1, COUNTER_TOP + 0.02, q.z0 + 0.08, 0x9a9a94),
      box(0.36, 0.14, 0.32, q.x1 - 0.35, COUNTER_TOP + 0.07, q.z1 - 0.22, 0xa0a09a), // till
      box(0.34, 0.2, 0.03, q.x1 - 0.35, COUNTER_TOP + 0.24, q.z1 - 0.3, 0x14181c),
    );
    stat.add(mats.sign, signQuad(mats.signs.cell(String(i + 1), "light"), 0.5, 0.125, cx, 2.35, q.z0 - 0.02, Math.PI), signQuad(mats.signs.cell(String(i + 1), "light"), 0.5, 0.125, cx, 2.35, q.z0 + 0.02, 0));
    stat.add(mats.metal, box(0.01, HALL_CEILING_Y - 2.35, 0.01, cx, (HALL_CEILING_Y + 2.35) / 2, q.z0, 0x888880));
    c.solid(q);
  });
}

function deskStatic(c: BuildCtx): void {
  const { mats, stat } = c;
  const d = DESK.rect;
  const cx = (d.x0 + d.x1) / 2;
  const cz = (d.z0 + d.z1) / 2;
  const wood = 0x6a4a30;
  stat.add(mats.vc,
    box(d.x1 - d.x0, 0.04, d.z1 - d.z0, cx, 0.78, cz, 0x7a5a3c), // top
    box(d.x1 - d.x0, 0.7, 0.05, cx, 0.4, d.z0 + 0.025, wood), // front panel (customer side)
    box(0.05, 0.76, d.z1 - d.z0, d.x0 + 0.025, 0.38, cz, wood),
    box(0.05, 0.76, d.z1 - d.z0, d.x1 - 0.025, 0.38, cz, wood),
    box(0.4, 0.3, 0.04, -0.7, 0.95, d.z0 + 0.3, 0x1a1c1e), // dead monitor
    box(0.06, 0.12, 0.06, -0.7, 0.85, d.z0 + 0.3, 0x2a2c2e),
    box(0.36, 0.02, 0.12, -0.7, 0.81, d.z0 + 0.5, 0x2a2a2c), // keyboard
    box(0.26, 0.01, 0.2, 0.4, 0.805, d.z0 + 0.4, 0xd8d4c4), // papers
    box(0.08, 0.1, 0.08, -1.1, 0.85, d.z0 + 0.25, 0x8a2a22), // mug
  );
  stat.add(mats.sign, signQuad(mats.signs.cell("LUCKY MART", "section"), 1.4, 0.35, cx, 0.5, d.z0 - 0.012, Math.PI));
  // Your chair, pushed back from the desk.
  const [chx, , chz] = DESK.chair;
  const zc = chz + 0.5;
  stat.add(mats.vc,
    box(0.46, 0.06, 0.46, chx, 0.5, zc, 0x23262a), box(0.46, 0.5, 0.06, chx, 0.8, zc + 0.23, 0x23262a),
    cyl(0.03, 0.45, chx, 0.25, zc, 0x55585a, 6), cyl(0.28, 0.04, chx, 0.03, zc, 0x2a2c2e, 5),
  );
  c.solid(d, false);
}

function techCounter(c: BuildCtx): void {
  const { mats, stat } = c;
  const s = TECH_COUNTER.slab;
  stat.add(mats.vc,
    box(s.x1 - s.x0, 0.04, s.z1 - s.z0, (s.x0 + s.x1) / 2, COUNTER_TOP - 0.02, (s.z0 + s.z1) / 2, 0xb0b4b6),
    boxMM([s.x0 + 0.05, 0, s.z0 + 0.1], [s.x1 - 0.05, COUNTER_TOP - 0.04, s.z1 - 0.05], 0x30343a),
    box(0.3, 0.22, 0.03, 6.2, COUNTER_TOP + 0.13, -6.7, 0x14181c), // display tablet on a stand
    box(0.12, 0.16, 0.1, 6.8, COUNTER_TOP + 0.08, -6.8, 0x2a2e34), // demo speaker
  );
  stat.add(mats.sign, signQuad(mats.signs.cell("TECH HELP", "door"), 0.8, 0.2, 6.5, 1.5, -6.52, Math.PI));
  c.solid(TECH_COUNTER.collider);
}

function toyBin(c: BuildCtx, rand: () => number): void {
  const { mats, stat } = c;
  const q = TOY_BIN;
  const cx = (q.x0 + q.x1) / 2;
  const cz = (q.z0 + q.z1) / 2;
  stat.add(mats.vc,
    box(q.x1 - q.x0, 0.5, 0.03, cx, 0.25, q.z0 + 0.015, 0xb08a56), box(q.x1 - q.x0, 0.5, 0.03, cx, 0.25, q.z1 - 0.015, 0xb08a56),
    box(0.03, 0.5, q.z1 - q.z0, q.x0 + 0.015, 0.25, cz, 0xa0804e), box(0.03, 0.5, q.z1 - q.z0, q.x1 - 0.015, 0.25, cz, 0xa0804e),
    box(q.x1 - q.x0, 0.03, q.z1 - q.z0, cx, 0.15, cz, 0x8a6a40),
  );
  const colors = [0xc8402a, 0x2a6ab0, 0xe8c83a, 0x4a9a4a, 0xd070a0];
  const balls: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 26; i++) {
    const s = new THREE.SphereGeometry(0.085, 6, 5);
    s.translate(q.x0 + 0.12 + rand() * (q.x1 - q.x0 - 0.24), 0.2 + rand() * 0.08 + (i > 12 ? 0.12 : 0), q.z0 + 0.12 + rand() * (q.z1 - q.z0 - 0.24));
    balls.push(paint(s, colors[i % colors.length]));
  }
  stat.add(mats.vc, ...balls);
  c.solid(q);
}

// ------------------------------------------------------------------ front wall, exit signs, map

function frontWall(c: BuildCtx): void {
  const { mats, stat } = c;
  const z = HALL.z1 - 0.012;
  const posters: [string, number][] = [["FRESH BREAD", -14], ["MEGA SALE", -10.5], ["OPEN LATE", 9.5], ["2 FOR 1", 13], ["LUCKY MART", 17]];
  for (const [t, x] of posters) stat.add(mats.sign, signQuad(mats.signs.cell(t, "poster"), 1.5, 0.4, x, 1.9, z, Math.PI));
  // Shutter rails.
  const s = FRONT_SHUTTER.rect;
  stat.add(mats.metal, boxMM([s.x0 - 0.06, 0, s.z0 - 0.05], [s.x0, SHUTTER_TOP, s.z0], 0x5a5e60), boxMM([s.x1, 0, s.z0 - 0.05], [s.x1 + 0.06, SHUTTER_TOP, s.z0], 0x5a5e60));
  // Floor mat inside the entrance.
  stat.add(mats.vc, box(5, 0.01, 1.2, 0, 0.005, HALL.z1 - 0.7, 0x2a2c2e));
}
const SHUTTER_TOP = 2.7;

function exitSigns(c: BuildCtx): void {
  const { mats, stat } = c;
  const cell = mats.signs.cell("EXIT", "exit");
  const glowGeos: THREE.BufferGeometry[] = [];
  EXIT_SIGNS.forEach((s, i) => {
    const [x, y, z] = s.position;
    const nz = Math.cos(s.rotY);
    stat.add(mats.exit, signQuad(cell, 0.6, 0.15, x, y, z + nz * 0.004, s.rotY));
    stat.add(mats.vc, box(0.62, 0.17, 0.03, x, y, z - nz * 0.016, 0x181818));
    const g = new THREE.PlaneGeometry(1.8, 1.0);
    g.rotateY(s.rotY);
    g.translate(x, y, z + nz * 0.02);
    glowGeos.push(g);
    void i;
  });
  stat.add(mats.exitGlow, ...glowGeos);
}

function mapBoard(c: BuildCtx): void {
  const m = MAP_BOARD;
  const tex = makeTex(768, 512, (g, w, h) => {
    g.fillStyle = "#1c2a26";
    g.fillRect(0, 0, w, h);
    const s = 14;
    const px = (x: number) => w / 2 - x * s;
    const py = (z: number) => h / 2 + 18 - z * s;
    const rectDraw = (q: Rect2, fill: string, stroke = "#d8dccf") => {
      g.fillStyle = fill;
      g.fillRect(px(q.x1), py(q.z1), (q.x1 - q.x0) * s, (q.z1 - q.z0) * s);
      g.strokeStyle = stroke;
      g.lineWidth = 1.5;
      g.strokeRect(px(q.x1), py(q.z1), (q.x1 - q.x0) * s, (q.z1 - q.z0) * s);
    };
    rectDraw(HALL, "#2c3e38");
    for (const r of ROOMS) {
      rectDraw(r.rect, "#3a4a44");
      g.fillStyle = "#e8ecdf";
      g.font = "bold 10px Arial";
      g.textAlign = "center";
      g.fillText(r.label, px((r.rect.x0 + r.rect.x1) / 2), py((r.rect.z0 + r.rect.z1) / 2));
    }
    for (const q of GONDOLAS) rectDraw(q.rect, "#6a7a72", "#9aa8a0");
    for (const q of CHECKOUTS) rectDraw(q, "#8a8a70");
    rectDraw(DESK.rect, "#a8884a");
    for (const s2 of SECTIONS) {
      g.fillStyle = "#e8ecdf";
      g.font = "bold 11px Arial";
      g.textAlign = "center";
      g.fillText(s2.label, px((s2.rect.x0 + s2.rect.x1) / 2), py(s2.id === "clothes" ? 6 : 6.4));
    }
    g.fillStyle = "#e84a3a";
    g.beginPath();
    g.arc(px(0), py(12) , 7, 0, 7);
    g.fill();
    g.fillStyle = "#ffffff";
    g.font = "bold 16px Arial";
    g.fillText("YOU ARE HERE", px(0), py(12) + 26);
    g.font = "bold 24px Arial";
    g.textAlign = "left";
    g.fillText("LUCKY MART  FLOOR PLAN", 16, 30);
  }, { repeat: false });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(m.width, m.height), new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : 0x2c3e38, roughness: 0.6 }));
  board.name = "MAP_BOARD";
  board.position.set(m.position[0], m.position[1], m.position[2]);
  board.rotation.y = m.rotY;
  c.root.add(board);
  c.named.set("MAP_BOARD", board);
  c.stat.add(c.mats.vc, box(m.width + 0.1, m.height + 0.1, 0.04, m.position[0], m.position[1], m.position[2] + 0.03, 0x2a2a28));
}
