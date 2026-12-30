import * as THREE from "three";
import type { Rect } from "../world/collision";
import {
  BACK_EXIT, CHECKOUTS, DESK, FITTING_ROOMS, FRONT_SHUTTER, HIDE_SPOTS, KEY_SPOTS, ROOMS, doorRect, type RoomSpec,
} from "./layout";
import { BuildCtx, removeRect } from "./ctx";
import { box, boxMM, hitBox, mergeNormalized, paint, quad, rod } from "./gb";
import { LOCKERS, STALLS } from "./rooms";
import { signQuad } from "./shop";
import { ROLLER_H, SHUTTER_H } from "./shell";
import { easeIn, easeInOut, Tweens } from "./tween";
import { swapInModel } from "../world/modelSwap";
import { glowTex, makeTex } from "./paint";

const DOOR_COLOR: Record<string, number> = {
  loading: 0x6a7076, staff: 0x4a6a58, toilets: 0x7a8a96, storage: 0x6a6e70, office: 0x7a5a3c, security: 0x3a3e46, cold: 0xaab4ba,
};
const DOOR_OPEN = 1.66;

interface DoorState {
  room: RoomSpec;
  pivot: THREE.Group;
  rect: Rect;
  open: boolean;
}

/** Everything that moves or is used with E: doors, drawers, shutter, roller door, key, torch prop, hide-spot objects. */
export class Actors {
  readonly tweens = new Tweens();
  private readonly doors = new Map<string, DoorState>();
  private readonly drawers: THREE.Group[] = [];
  private readonly drawerOpen = [false, false, false];
  /** Faint green-white glow tape on the drawer handles; unlit, so it shows in the dark. */
  private readonly glowTape = new THREE.MeshBasicMaterial({ color: 0x4f8a64, fog: false });
  private readonly hide = new Map<string, THREE.Object3D>();
  private shutter!: THREE.Mesh;
  private shutterRect!: Rect;
  private roller!: THREE.Mesh;
  private rollerRect!: Rect;
  private rollerRaised = false;
  private shutterClosed = false;
  private keypad!: THREE.Group;
  private phone!: THREE.Group;
  private key!: THREE.Group;
  private glint!: THREE.Sprite;
  private torch!: THREE.Group;
  private clock = 0;
  private staticT = 0;

  constructor(private readonly c: BuildCtx) {
    this.buildDoors();
    this.buildDrawers();
    this.buildPhone();
    this.buildShutter();
    this.buildRoller();
    this.buildHideSpots();
    this.buildKey();
    this.buildScreens();
    this.buildMirror();
  }

  // ------------------------------------------------------------------ doors

  private buildDoors(): void {
    const { c } = this;
    for (const room of ROOMS) {
      const d = doorRect(room);
      const w = d.x1 - d.x0 - 0.12;
      const pivot = new THREE.Group();
      pivot.name = room.door.id;
      pivot.position.set(d.x0 + 0.06, 0, (d.z0 + d.z1) / 2);
      const col = DOOR_COLOR[room.id];
      const parts = [
        box(w, 2.04, 0.05, w / 2, 1.02, 0, col),
        box(w - 0.2, 0.3, 0.052, w / 2, 0.2, 0, col, 0.7), // kick plate
        box(0.05, 0.05, 0.12, w - 0.1, 1.0, 0, 0xb8b8b0), // handle, both sides
        box(0.1, 0.02, 0.1, w - 0.1, 1.0, 0, 0xb8b8b0),
      ];
      if (room.id !== "cold" && room.id !== "storage") parts.push(box(0.3, 0.45, 0.054, w / 2, 1.6, 0, 0x181a1c)); // small window, dark
      const mesh = new THREE.Mesh(mergeNormalized(parts), c.mats.metal);
      mesh.name = `${room.door.id}_leaf`;
      pivot.add(mesh);
      if (room.id === "loading") {
        const sticker = new THREE.Mesh(
          signQuad(c.mats.signs.cell("STAFF ONLY", "warn"), 0.6, 0.15, w / 2, 1.35, 0.03, 0),
          c.mats.sign,
        );
        sticker.name = "STICKER_staff_only";
        pivot.add(sticker);
      }
      c.root.add(pivot);
      c.named.set(room.door.id, pivot);
      this.doors.set(room.door.id, { room, pivot, rect: c.solid(d, true), open: false });
    }
  }

  private door(id: string): DoorState {
    const d = this.doors.get(id);
    if (!d) throw new Error(`MallWorld: no door "${id}"`);
    return d;
  }

  doorObject(id: string): THREE.Object3D {
    return this.door(id).pivot;
  }

  isDoorOpen(id: string): boolean {
    return this.door(id).open;
  }

  openDoor(id: string): void {
    const d = this.door(id);
    if (d.open) return;
    d.open = true;
    removeRect(this.c.colliders, d.rect);
    removeRect(this.c.sightBlockers, d.rect);
    void this.tweens.run(0.8, (k) => (d.pivot.rotation.y = DOOR_OPEN * easeInOut(k)));
  }

  // ------------------------------------------------------------------ desk: drawers, phone

  private buildDrawers(): void {
    const { c } = this;
    const photo = makeTex(64, 80, (g, w, h) => {
      g.fillStyle = "#cfc6b0";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#6a5a4a";
      g.beginPath();
      g.arc(w / 2, h * 0.38, 15, 0, 7);
      g.fill();
      g.fillStyle = "#3a4a6a";
      g.fillRect(w * 0.22, h * 0.58, w * 0.56, h * 0.4);
      g.fillStyle = "#e8e0c8";
      g.fillRect(0, h - 10, w, 10);
    }, { repeat: false });
    DESK.drawers.forEach((p, i) => {
      const g = new THREE.Group();
      g.name = `DESK_drawer_${i}`;
      g.position.set(p[0], 0.69, p[2]);
      const wood = 0x5a3c26;
      const parts = [
        box(0.7, 0.13, 0.03, 0, 0, 0.015, 0x7a5a3c), // front
        box(0.16, 0.02, 0.03, 0, 0.0, 0.04, 0xb0b0a8), // handle
        box(0.66, 0.015, 0.3, 0, -0.058, -0.15, wood), // tray floor
        box(0.015, 0.1, 0.3, -0.33, -0.01, -0.15, wood), box(0.015, 0.1, 0.3, 0.33, -0.01, -0.15, wood),
        box(0.66, 0.1, 0.015, 0, -0.01, -0.3, wood),
      ];
      // Junk: receipts, a pen, a stapler.
      parts.push(box(0.12, 0.012, 0.18, -0.15, -0.045, -0.12, 0xe0dccc), box(0.12, 0.012, 0.16, -0.1, -0.034, -0.14, 0xd8d4c4));
      if (i === 0) parts.push(rod("x", 0.006, 0.14, 0.2, -0.045, -0.1, 0x2a3a8a, 5));
      if (i === 2) parts.push(box(0.14, 0.03, 0.05, 0.18, -0.04, -0.12, 0x2a2a2c), box(0.1, 0.05, 0.1, 0.0, -0.035, -0.2, 0xb08a58));
      const mesh = new THREE.Mesh(mergeNormalized(parts), c.mats.vc);
      mesh.name = `DESK_drawer_${i}_body`;
      g.add(mesh);
      // Glow-in-the-dark tape on each handle (a night-shift trick): the only way to find them after the power cut.
      const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.012), this.glowTape);
      tape.name = `DESK_drawer_${i}_tape`;
      tape.position.set(0, 0.0, 0.0555);
      g.add(tape);
      // Aim anywhere on the drawer front (and a bit around it), not only at the thin handle.
      g.add(hitBox(`DESK_drawer_${i}_hit`, 0.84, 0.3, 0.34, 0, 0, 0.02));
      if (i === 1) {
        const ph = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.15), new THREE.MeshStandardMaterial({ map: photo, color: photo ? 0xffffff : 0x9a8a70, roughness: 0.6 }));
        ph.name = "PHOTO_ravi";
        ph.rotation.x = -Math.PI / 2;
        ph.rotation.z = 0.3;
        ph.position.set(0.12, -0.049, -0.15);
        g.add(ph);
      }
      c.root.add(g);
      c.named.set(g.name, g);
      this.drawers.push(g);
    });
    // The torch prop: a rubber torch lying across the tray. Not in the scene until placed.
    this.torch = new THREE.Group();
    this.torch.name = "TORCH";
    const body = new THREE.Mesh(
      mergeNormalized([rod("x", 0.022, 0.2, 0, 0, 0, 0x2a2c30, 8), rod("x", 0.032, 0.07, 0.12, 0, 0, 0x1c1e22, 8), rod("x", 0.012, 0.01, 0.16, 0, 0, 0xffffff, 6), box(0.03, 0.012, 0.02, -0.03, 0.022, 0, 0xc83a2a)]),
      c.mats.metal,
    );
    this.torch.add(body);
    this.torch.add(hitBox("TORCH_hit", 0.3, 0.12, 0.14));
  }

  drawerObject(index: number): THREE.Object3D {
    return this.drawers[index];
  }

  openDrawer(index: number): void {
    if (this.drawerOpen[index]) return;
    this.drawerOpen[index] = true;
    const g = this.drawers[index];
    const z0 = DESK.drawers[index][2];
    void this.tweens.run(0.3, (k) => (g.position.z = z0 + 0.3 * easeInOut(k)));
  }

  placeTorch(drawerIndex: number): void {
    this.removeTorch();
    this.torch.position.set(-0.1, -0.035, -0.15);
    this.torch.rotation.y = 0.5;
    this.drawers[drawerIndex].add(this.torch);
  }

  removeTorch(): void {
    this.torch.parent?.remove(this.torch);
  }

  private buildPhone(): void {
    const { c } = this;
    const g = new THREE.Group();
    g.name = "PHONE";
    g.position.set(...DESK.phone);
    g.rotation.y = 0.35;
    const parts = [
      box(0.22, 0.05, 0.2, 0, 0.025, 0, 0xcfc8b4), // base
      box(0.08, 0.012, 0.1, 0, 0.056, 0.03, 0x3a3a3c), // keypad
      box(0.05, 0.03, 0.05, -0.07, 0.065, -0.05, 0xcfc8b4),
      // handset lying in the cradle
      box(0.05, 0.035, 0.22, 0.0, 0.07, -0.02, 0xdad2bc), box(0.06, 0.05, 0.06, 0, 0.065, 0.1, 0xdad2bc), box(0.06, 0.05, 0.06, 0, 0.065, -0.14, 0xdad2bc),
    ];
    // Code-built placeholder, hidden once the Blender desk_phone model has loaded (LCD and glow stay).
    const body = new THREE.Mesh(mergeNormalized(parts), c.mats.vc);
    body.name = "PHONE_body";
    g.add(body, hitBox("PHONE_hit", 0.32, 0.2, 0.3, 0, 0.08, 0));
    // The base's little LCD runs on its own battery: after the power cut it is the only light on the
    // desk, just enough to make out the drawers. Created once and never removed (constant light count).
    const lcd = new THREE.Mesh(
      new THREE.PlaneGeometry(0.048, 0.018),
      new THREE.MeshBasicMaterial({ color: 0x7dffb0, fog: false }),
    );
    lcd.name = "PHONE_lcd";
    lcd.rotation.x = -Math.PI / 2 + 0.1376; // follows the slope of desk_phone's top
    lcd.position.set(-0.058, 0.0348, 0.0261); // on the model's display window
    const glow = new THREE.PointLight(0x6dffa0, 0.09, 1.6, 1.6);
    glow.name = "PHONE_glow";
    glow.position.set(-0.05, 0.12, 0.1);
    g.add(lcd, glow);
    c.root.add(g);
    swapInModel(body, "desk_phone");
    c.named.set("PHONE", g);
    this.phone = g;
  }

  phoneObject(): THREE.Object3D {
    return this.phone;
  }

  // ------------------------------------------------------------------ shutter, roller, keypad

  private buildShutter(): void {
    const s = FRONT_SHUTTER.rect;
    const w = s.x1 - s.x0;
    this.shutter = new THREE.Mesh(new THREE.BoxGeometry(w, SHUTTER_H, 0.05), this.c.mats.roller);
    this.shutter.name = FRONT_SHUTTER.id;
    // Up = rolled into the wall above the opening (hidden inside the header).
    this.shutter.position.set((s.x0 + s.x1) / 2, SHUTTER_H / 2 + SHUTTER_H, (s.z0 + s.z1) / 2 - 0.05);
    this.c.root.add(this.shutter);
    this.c.named.set(FRONT_SHUTTER.id, this.shutter);
    // Open but not a way out: an invisible barrier keeps people in the shop.
    this.shutterRect = this.c.solid(s);
  }

  closeShutter(): Promise<void> {
    if (this.shutterClosed) return Promise.resolve();
    this.shutterClosed = true;
    this.c.sightBlockers.push(this.shutterRect);
    const y0 = SHUTTER_H * 1.5;
    const y1 = SHUTTER_H / 2;
    return this.tweens.run(2.5, (k) => (this.shutter.position.y = y0 + (y1 - y0) * easeIn(k)));
  }

  private buildRoller(): void {
    const e = BACK_EXIT.rect;
    this.roller = new THREE.Mesh(new THREE.BoxGeometry(e.x1 - e.x0, ROLLER_H, 0.06), this.c.mats.roller);
    this.roller.name = BACK_EXIT.id;
    this.roller.position.set((e.x0 + e.x1) / 2, ROLLER_H / 2, (e.z0 + e.z1) / 2);
    this.c.root.add(this.roller);
    this.c.named.set(BACK_EXIT.id, this.roller);
    this.rollerRect = this.c.solid(e, true);

    const k = new THREE.Group();
    k.name = "KEYPAD";
    k.position.set(...BACK_EXIT.keypad);
    const parts = [box(0.18, 0.26, 0.14, 0, 0, -0.07, 0x1c1e20)];
    for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) parts.push(box(0.035, 0.03, 0.01, (q - 1) * 0.045, 0.06 - r * 0.045, 0.005, 0xc8c8c0));
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.015, 0.01), new THREE.MeshBasicMaterial({ color: 0xd02020, fog: false }));
    led.position.set(0, 0.1, 0.006);
    k.add(new THREE.Mesh(mergeNormalized(parts), this.c.mats.vc), led, hitBox("KEYPAD_hit", 0.3, 0.36, 0.3, 0, 0, -0.05));
    this.c.root.add(k);
    this.c.named.set("KEYPAD", k);
    this.keypad = k;
  }

  openBackExit(): Promise<void> {
    if (this.rollerRaised) return Promise.resolve();
    this.rollerRaised = true;
    const y0 = ROLLER_H / 2;
    let sightGone = false;
    let walkable = false;
    return new Promise((resolve) => {
      void this.tweens.run(BACK_EXIT.openSeconds, (k) => {
        this.roller.position.y = y0 + ROLLER_H * 1.05 * k;
        if (!sightGone && k > 0.5) (sightGone = true), removeRect(this.c.sightBlockers, this.rollerRect);
        if (!walkable && k >= 0.85) {
          // The bottom edge is 2 m up by now: a person fits under it.
          walkable = true;
          removeRect(this.c.colliders, this.rollerRect);
          resolve();
        }
      });
    });
  }

  keypadObject(): THREE.Object3D {
    return this.keypad;
  }

  // ------------------------------------------------------------------ hide spots

  private buildHideSpots(): void {
    const { c } = this;
    const S = STALLS;
    // Toilet stall doors: hinged on the west post, a little gap above and below.
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.name = `HIDE_stall_${i + 1}`;
      g.position.set(S.xs[i] + 0.03, 0, S.z1 - 0.02);
      const w = S.xs[i + 1] - S.xs[i] - 0.06;
      const parts = [box(w, S.height - S.floorGap, 0.03, w / 2, (S.height + S.floorGap) / 2, 0, 0x8aaab0), box(0.02, 0.1, 0.05, w - 0.1, 1.0, 0, 0xb8b8b0), box(0.12, 0.06, 0.012, w - 0.15, 1.25, 0.02, 0xc83a2a)];
      g.add(new THREE.Mesh(mergeNormalized(parts), c.mats.metal));
      c.root.add(g);
      this.hide.set(g.name, g);
      c.named.set(g.name, g);
    }
    // Locker doors for the two hide lockers (indexes 1 and 3 of the bank).
    [1, 3].forEach((idx, n) => {
      const L = LOCKERS;
      const zc = L.zFirst + (idx + 0.5) * L.width;
      const g = new THREE.Group();
      g.name = `HIDE_locker_${n + 1}`;
      g.position.set(L.x1 - 0.01, 0, zc + L.width / 2 - 0.015);
      const w = L.width - 0.03;
      const parts = [box(0.02, L.height - 0.1, w, 0, 1.0, -w / 2, 0x7a9a8a), box(0.03, 0.12, 0.03, 0.02, 1.0, -w + 0.05, 0x2a2c2e)];
      for (let s = 0; s < 4; s++) parts.push(box(0.025, 0.012, 0.24, 0.002, 1.65 + s * 0.045, -w / 2, 0x16181a));
      g.add(new THREE.Mesh(mergeNormalized(parts), c.mats.metal));
      c.root.add(g);
      this.hide.set(g.name, g);
      c.named.set(g.name, g);
    });
    // Fitting room curtains on a rail at x = 20.
    FITTING_ROOMS.forEach((q, i) => {
      const zc = (q.z0 + q.z1) / 2;
      const g = new THREE.Group();
      g.name = `HIDE_fitting_${i + 1}`;
      g.position.set(q.x0, 0, zc);
      const pg = new THREE.PlaneGeometry(1.9, 1.98, 16, 1);
      pg.rotateY(Math.PI / 2);
      pg.translate(0, 1.11, 0);
      const pos = pg.getAttribute("position");
      for (let v = 0; v < pos.count; v++) pos.setX(v, 0.04 * Math.sin(pos.getZ(v) * 13));
      const colors = new Float32Array(pos.count * 3);
      const base = new THREE.Color(i % 2 ? 0x6a3a52 : 0x4a5a6e);
      for (let v = 0; v < pos.count; v++) {
        const k = 0.75 + 0.25 * Math.sin(pos.getZ(v) * 13 + 1.57);
        colors.set([base.r * k, base.g * k, base.b * k], v * 3);
      }
      pg.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      g.add(new THREE.Mesh(mergeNormalized([pg]), c.mats.cloth));
      c.root.add(g);
      this.hide.set(g.name, g);
      c.named.set(g.name, g);
      c.stat.add(c.mats.metal, rod("z", 0.012, 2.0, q.x0, 2.15, zc, 0x9a9a94));
    });
    // Checkouts and the desk: an invisible box over the open space people crawl into.
    CHECKOUTS.forEach((q, i) => {
      const g = new THREE.Group();
      g.name = `HIDE_checkout_${i + 1}`;
      g.add(hitBox(`${g.name}_hit`, q.x1 - q.x0 - 0.2, 0.8, 0.7, (q.x0 + q.x1) / 2, 0.4, q.z1 - 0.3));
      c.root.add(g);
      this.hide.set(g.name, g);
      c.named.set(g.name, g);
    });
    const d = new THREE.Group();
    d.name = "HIDE_desk";
    d.add(hitBox("HIDE_desk_hit", 2.6, 0.78, 0.5, 0, 0.39, DESK.rect.z1 - 0.25));
    c.root.add(d);
    this.hide.set(d.name, d);
    c.named.set(d.name, d);
    for (const h of HIDE_SPOTS) if (!this.hide.has(h.id)) throw new Error(`MallWorld: hide spot ${h.id} has no object`);
  }

  hideSpotObject(id: string): THREE.Object3D {
    const o = this.hide.get(id);
    if (!o) throw new Error(`MallWorld: no hide spot "${id}"`);
    return o;
  }

  // ------------------------------------------------------------------ key

  private buildKey(): void {
    const { c } = this;
    const k = new THREE.Group();
    k.name = "KEY";
    const ring = new THREE.TorusGeometry(0.02, 0.0045, 5, 12);
    ring.rotateX(Math.PI / 2);
    ring.translate(-0.03, 0.0045, 0);
    const blade = box(0.05, 0.004, 0.012, 0.025, 0.003, 0, 0xd8c060);
    const teeth = box(0.012, 0.004, 0.012, 0.045, 0.003, 0.01, 0xd8c060);
    const tag = box(0.03, 0.004, 0.045, -0.065, 0.003, 0.0, 0xc01818);
    k.add(new THREE.Mesh(mergeNormalized([paint(ring, 0xd8d0b0), blade, teeth]), c.mats.metal), new THREE.Mesh(mergeNormalized([tag]), c.mats.vc));
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex("255,236,170"), color: 0xffffff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    sprite.scale.setScalar(0.1);
    sprite.position.set(0.0, 0.03, 0);
    this.glint = sprite;
    k.add(sprite, hitBox("KEY_hit", 0.22, 0.14, 0.22, -0.01, 0.03, 0));
    this.key = k;
  }

  placeKey(spotId: string): THREE.Object3D {
    const spot = KEY_SPOTS.find((s) => s.id === spotId);
    if (!spot) throw new Error(`MallWorld: no key spot "${spotId}"`);
    this.key.position.set(...spot.position);
    this.key.rotation.y = 0.7;
    this.c.root.add(this.key);
    return this.key;
  }

  removeKey(): void {
    this.key.parent?.remove(this.key);
  }

  // ------------------------------------------------------------------ security screens, mirror

  private buildScreens(): void {
    const geos: THREE.BufferGeometry[] = [];
    for (let r = 0; r < 2; r++) {
      for (let q = 0; q < 3; q++) geos.push(paint(quad(1.0, 0.64, 10.85 + q * 1.15, 1.35 + r * 0.72, -15.92, 0), 0xffffff));
    }
    const m = new THREE.Mesh(mergeNormalized(geos), this.c.mats.crt);
    m.name = "CCTV_screens";
    this.c.root.add(m);
    this.c.named.set(m.name, m);
  }

  private buildMirror(): void {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.95), this.c.mats.mirror);
    m.name = "MIRROR_toilets";
    m.rotation.y = -Math.PI / 2;
    m.position.set(-3.16, 1.55, -11.5);
    this.c.root.add(m);
    this.c.named.set(m.name, m);
    this.c.stat.add(this.c.mats.vc, boxMM([-3.17, 1.05, -12.5], [-3.15, 1.1, -10.5], 0x8a8e90), boxMM([-3.17, 2.0, -12.5], [-3.15, 2.05, -10.5], 0x8a8e90));
  }

  // ------------------------------------------------------------------ per frame

  update(dt: number): void {
    this.clock += dt;
    this.tweens.update(dt);
    // The key's glint breathes slowly, so a torch sweep can catch it.
    if (this.key.parent) (this.glint.material as THREE.SpriteMaterial).opacity = 0.1 + 0.2 * (0.5 + 0.5 * Math.sin(this.clock * 3.1));
    // Security screens: grey noise, shifted a few times a second.
    this.staticT += dt;
    const map = this.c.mats.crtStatic;
    if (map && this.staticT > 0.07) {
      this.staticT = 0;
      map.offset.set(Math.random(), Math.random());
    }
  }
}

