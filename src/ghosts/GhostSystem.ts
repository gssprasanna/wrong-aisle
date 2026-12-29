import * as THREE from "three";
import type { Game } from "../game/Game";
import type { Phase } from "../game/contracts";
import type { GameUI } from "../ui/types";
import {
  BOUNDS, GHOST_NAMES, GHOST_SPAWN, HIDE_SPOTS, MANNEQUIN_STAND, PATROL, ZONES, inRects,
  type GhostKind, type HideSpotSpec,
} from "../mall/layout";
import { resolveCircle } from "../world/collision";
import { Brain, SPEEDS, type BrainOut, type HeardNoise } from "./brain";
import { HideSystem } from "./hiding";
import { KillOverlay, KillScene } from "./killScenes";
import { MANNEQUIN_POSES, type GhostRig } from "./models";
import { buildGhost } from "./rig";
import { NavGrid, type ZoneMask } from "./nav";
import { angleDiff, clerkSees, ghostLit, hears, playerCanSee, yawTo, type CameraPose, type P2 } from "./perception";
import type { GhostSystemApi, GhostView } from "./types";

const KINDS: readonly GhostKind[] = ["clerk", "listener", "mannequin"];
const HUNT_PHASES: readonly Phase[] = ["hunt", "freed", "escaping"];
const REPATH_EVERY = 0.35; // seconds between path requests per ghost
const TURN_RATE = 5; // rad/s
const BODY_RADIUS = 0.25;
const FLICKER_RANGE = 8; // torch flickers when a ghost is this close

interface Ghost extends GhostView {
  rig: GhostRig;
  brain: Brain;
  zone: ZoneMask;
  yaw: number;
  /** Extra head-and-body sweep while searching, radians. */
  lookOff: number;
  lookAt: P2 | null;
  lookT: number;
  path: P2[];
  direct: boolean;
  pathGoal: P2 | null;
  repath: number;
  pathFailed: boolean;
  speedNow: number;
  moving: boolean;
  seen: boolean;
  noises: HeardNoise[];
  sawEnter: string | null;
  state: string;
  dist: number;
  pose: number;
}

/** Ghosts: brains, navigation, senses, models, warning signs and kill scenes. See docs/escape-design.md. */
export class GhostSystem implements GhostSystemApi {
  readonly ghosts: Ghost[] = [];
  private readonly nav: NavGrid;
  private readonly zones: Record<GhostKind, ZoneMask>;
  private readonly hiding: HideSystem;
  private readonly kill: KillScene;
  private readonly overlay: KillOverlay;
  private readonly rigs = new Map<GhostKind, GhostRig>();
  private active = false;
  private alerted = false;
  private hunting = false;
  private caught = false;
  private visibleKey = "";
  private labelKind: GhostKind | null = null;
  private flickering = false;
  private flickT = 0;
  private flickK = 1;
  private time = 0;
  // dev flags (URL), see the file header of docs: &spawn=1 &killtest=<kind> &killhold=<s> &gfreeze=1
  private readonly devSpawn: boolean;
  private readonly devKill: GhostKind | null;
  private readonly devHold: number;
  private readonly devFreeze: boolean;
  private devKillPending = false;
  /** Dev ghosts (&spawn=1, &killtest) survive the story's own spawn() and stop() calls. */
  private readonly devLocked: boolean;
  private readonly camPose: CameraPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vfov: 1, aspect: 1 };
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(
    readonly game: Game,
    readonly ui: GameUI,
  ) {
    this.nav = new NavGrid(BOUNDS, game.world.colliders);
    this.zones = {
      clerk: this.nav.zoneMask(ZONES.clerk),
      listener: this.nav.zoneMask(ZONES.listener),
      mannequin: this.nav.zoneMask(ZONES.mannequin),
    };
    this.overlay = new KillOverlay(game.camera);
    this.kill = new KillScene(
      game.camera,
      this.overlay,
      {
        sfx: (kind) => game.bus.emit("sfx", { kind }),
        scare: () => game.bus.emit("scare", { id: "kill", strength: 3 }),
      },
      () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    this.hiding = new HideSystem(game, ui, (spot) => this.noticeHiding(spot));

    const q = new URLSearchParams(window.location.search);
    const dev = q.get("debug") === "1" || q.get("dev") === "1";
    const kt = q.get("killtest") as GhostKind | null;
    this.devSpawn = dev && q.get("spawn") === "1";
    this.devKill = dev && kt && KINDS.includes(kt) ? kt : null;
    this.devHold = Number(q.get("killhold") ?? -1);
    this.devFreeze = dev && q.get("gfreeze") === "1";
    this.devLocked = this.devSpawn || this.devKill !== null;

    const bus = game.bus;
    bus.on("phase", ({ phase }) => {
      this.hunting = HUNT_PHASES.includes(phase);
      this.hiding.allowed = this.hunting || this.devSpawn || this.devKill !== null;
    });
    bus.on("noise", (n) => this.onNoise(n));
    // A door opening changes the map: refresh the walk grid (colliders is a live array).
    bus.on("door:open", () => this.nav.rebuild());
    bus.on("nav:changed", () => this.nav.rebuild());

    game.onUpdate((dt) => this.update(dt));

    game.devTools?.addLine(() => this.devLine());

    if (this.devSpawn) {
      this.hiding.allowed = true;
      if (!game.flashlight.isAvailable) game.flashlight.setAvailable(true); // dev: the story would hand it over
      this.spawn(KINDS);
    }
    if (this.devKill) {
      this.hiding.allowed = true;
      if (!game.flashlight.isAvailable) game.flashlight.setAvailable(true); // dev: show the scene in the beam
      this.devKillPending = true;
      this.spawn([this.devKill]);
    }
  }

  // ------------------------------------------------------------------ API

  spawn(kinds: readonly GhostKind[]): void {
    if (this.devLocked && this.ghosts.length) return;
    this.stop();
    this.active = true;
    this.alerted = false;
    this.caught = false;
    for (const kind of kinds) {
      let rig = this.rigs.get(kind);
      if (!rig) {
        rig = buildGhost(kind);
        this.rigs.set(kind, rig);
        this.game.scene.add(rig.root);
      }
      rig.setVisible(true);
      const spawn = GHOST_SPAWN[kind];
      const g: Ghost = {
        kind, x: spawn.x, z: spawn.z, chasing: false, rig,
        brain: new Brain(kind, PATROL[kind], spawn),
        zone: this.zones[kind],
        yaw: kind === "mannequin" ? THREE.MathUtils.degToRad(MANNEQUIN_STAND.yawDeg) : 0,
        lookOff: 0, lookAt: null, lookT: 0, path: [], direct: false, pathGoal: null, repath: 0, pathFailed: false,
        speedNow: 0, moving: false, seen: false, noises: [], sawEnter: null, state: "", dist: Infinity,
        pose: Math.floor(Math.random() * MANNEQUIN_POSES.length),
      };
      if (kind === "mannequin") rig.setPose(g.pose);
      this.ghosts.push(g);
      this.place(g);
    }
  }

  alert(x: number, z: number): void {
    this.alerted = true;
    for (const g of this.ghosts) {
      g.brain.alert({ x, z });
      g.path = [];
      g.pathGoal = null;
    }
  }

  stop(): void {
    if (this.devLocked && this.ghosts.length) return;
    this.active = false;
    for (const g of this.ghosts) {
      g.rig.setVisible(false);
      if (g.chasing) this.game.bus.emit("ghost:chase", { kind: g.kind, on: false });
    }
    this.ghosts.length = 0;
    this.setLabel(null);
    this.setFlicker(1, true);
    if (this.visibleKey) {
      this.visibleKey = "";
      this.game.bus.emit("ghost:visible", { kinds: [] });
    }
  }

  object(kind: GhostKind): THREE.Object3D | null {
    return this.rigs.get(kind)?.root ?? null;
  }

  moving(kind: GhostKind): boolean {
    return this.ghosts.find((g) => g.kind === kind)?.moving ?? false;
  }

  // ------------------------------------------------------------------ events

  private onNoise(n: { x: number; z: number; radius: number; kind: import("../game/contracts").NoiseKind }): void {
    if (!this.active) return;
    for (const g of this.ghosts) {
      if (!hears(g.kind, g, n, n.radius, n.kind)) continue;
      if (!this.alerted && !inRects(n.x, n.z, ZONES[g.kind])) continue;
      g.noises.push({ x: n.x, z: n.z, fast: n.radius >= 6 });
      g.lookAt = { x: n.x, z: n.z };
      g.lookT = 2;
    }
  }

  /** The player is about to hide: a clerk that is looking at them right now will follow them in. */
  private noticeHiding(spot: HideSpotSpec): void {
    const p = this.game.player.feet;
    for (const g of this.ghosts) {
      if (g.kind !== "clerk") continue;
      const sees = clerkSees({
        ghost: g, ghostYaw: g.yaw + g.lookOff, player: p, playerHidden: false,
        torchOn: this.game.flashlight.isOn, blockers: this.game.world.sightBlockers,
      });
      if (sees) g.sawEnter = spot.id;
    }
  }

  // ------------------------------------------------------------------ frame

  private update(dt: number): void {
    this.time += dt;
    if (this.kill.running) {
      if (this.kill.update(dt)) this.finishKill();
      return;
    }
    if (!this.active) return;
    const player = this.game.player;
    const cam = this.game.camera;
    this.euler.setFromQuaternion(cam.quaternion, "YXZ");
    Object.assign(this.camPose, {
      x: cam.position.x, y: cam.position.y, z: cam.position.z, yaw: this.euler.y, pitch: this.euler.x,
      vfov: THREE.MathUtils.degToRad(cam.fov), aspect: cam.aspect,
    });
    const pp = player.feet;
    const torchOn = this.game.flashlight.isOn;
    const blockers = this.game.world.sightBlockers;
    const hidden = player.hiddenIn !== null;

    if (this.devSpawn && !this.game.flashlight.isOn) this.game.flashlight.setAvailable(true);

    if (this.devKillPending) {
      this.devKillPending = false;
      this.startKill(this.ghosts[0], this.devHold);
      return;
    }

    let nearest = Infinity;
    let nearestChasing = Infinity;
    const visible: Ghost[] = [];

    for (const g of this.ghosts) {
      g.dist = Math.hypot(g.x - pp.x, g.z - pp.z);
      g.seen = playerCanSee({ cam: this.camPose, ghost: g, height: g.rig.height, kind: g.kind, torchOn, blockers });
      // The name label needs the ghost lit (in the beam or very close); on screen in the dark is not enough.
      if (g.seen && ghostLit({ cam: this.camPose, ghost: g, height: g.rig.height, kind: g.kind, torchOn, blockers })) {
        visible.push(g);
      }

      if (!this.devFreeze) this.think(g, dt, pp, hidden, torchOn, blockers);
      else this.faceCamera(g);
      nearest = Math.min(nearest, g.dist);
      if (g.chasing) nearestChasing = Math.min(nearestChasing, g.dist);
      if (this.caught) return;
    }

    this.reportVisible(visible);
    if (this.hunting) this.game.bus.emit("ghost:near", { distance: nearest });
    this.warn(dt, nearest, nearestChasing);

    // Hidden: keep the breath meter in step with the player's breath.
    if (hidden) this.ui.setBreath(player.breathLeft);
  }

  private think(g: Ghost, dt: number, pp: P2, hidden: boolean, torchOn: boolean, blockers: readonly import("../world/collision").Rect[]): void {
    const player = this.game.player;
    const zone = ZONES[g.kind];
    const sees =
      g.kind === "clerk" &&
      clerkSees({ ghost: g, ghostYaw: g.yaw + g.lookOff, player: pp, playerHidden: hidden, torchOn, blockers });
    const input = {
      dt,
      self: { x: g.x, z: g.z },
      player: pp,
      dist: g.dist,
      playerInZone: inRects(pp.x, pp.z, zone),
      playerHidden: hidden,
      playerHiddenIn: player.hiddenIn,
      holdingBreath: player.holdingBreath,
      sees,
      noises: g.noises,
      seenByPlayer: g.seen,
      sawHideEnter: g.sawEnter,
      stuck: g.pathFailed,
      spotsNear: (p: P2, range: number) =>
        HIDE_SPOTS.filter((s) => Math.hypot(s.enter.x - p.x, s.enter.z - p.z) <= range && (this.alerted || inRects(s.enter.x, s.enter.z, zone))).map((s) => ({ id: s.id, enter: s.enter })),
      spot: (id: string) => {
        const s = HIDE_SPOTS.find((h) => h.id === id);
        return s ? { id: s.id, enter: s.enter } : null;
      },
      rand: Math.random,
    };
    const out = g.brain.update(input);
    g.noises = [];
    g.sawEnter = null;
    g.state = out.state;
    if (out.newPose && g.kind === "mannequin") this.nextPose(g);

    const was = g.chasing;
    g.chasing = out.chasing;
    if (was !== g.chasing) this.game.bus.emit("ghost:chase", { kind: g.kind, on: g.chasing });

    this.move(g, out, dt, pp);
    if (out.catchPlayer) this.startKill(g, -1);
  }

  /** It was watched and now is not: the next time you look it stands differently. */
  private nextPose(g: Ghost): void {
    const n = MANNEQUIN_POSES.length;
    g.pose = (g.pose + 1 + Math.floor(Math.random() * (n - 1))) % n;
    g.rig.setPose(g.pose);
  }

  // ------------------------------------------------------------------ movement

  private move(g: Ghost, out: BrainOut, dt: number, pp: P2): void {
    const mask = this.alerted ? null : g.zone;
    let moved = 0;
    const want = out.target && out.speed > 0 && !out.frozen ? out.target : null;

    if (want) {
      g.repath -= dt;
      const goalMoved = !g.pathGoal || Math.hypot(g.pathGoal.x - want.x, g.pathGoal.z - want.z) > 0.6;
      if (goalMoved || g.repath <= 0) {
        g.repath = REPATH_EVERY;
        g.pathGoal = { x: want.x, z: want.z };
        g.pathFailed = false;
        g.direct = this.nav.lineWalkable(g, want, mask);
        if (g.direct) g.path = [];
        else {
          const path = this.nav.findPath(g, want, mask);
          if (path) g.path = path;
          else {
            g.path = [];
            g.pathFailed = true;
          }
        }
      }
      if (!g.pathFailed) {
        const wp = g.path[0] ?? want;
        const dx = wp.x - g.x;
        const dz = wp.z - g.z;
        const d = Math.hypot(dx, dz);
        g.speedNow += (out.speed - g.speedNow) * (1 - Math.exp(-8 * dt));
        const step = Math.min(d, g.speedNow * dt);
        if (d > 1e-4) {
          const next = resolveCircle({ x: g.x + (dx / d) * step, z: g.z + (dz / d) * step }, BODY_RADIUS, this.game.world.colliders);
          moved = Math.hypot(next.x - g.x, next.z - g.z);
          g.x = next.x;
          g.z = next.z;
        }
        if (d < 0.2 && g.path.length) g.path.shift();
        const face = g.kind === "mannequin" ? pp : wp;
        this.turn(g, yawTo(g, face), dt);
      }
    } else {
      g.speedNow = 0;
      g.pathGoal = null;
      g.pathFailed = false;
      if (g.kind === "mannequin" && !out.frozen && out.state === "stand") this.turn(g, THREE.MathUtils.degToRad(MANNEQUIN_STAND.yawDeg), dt);
    }

    g.moving = moved > dt * 0.3;
    // Looking around: sweep the head and body while standing; the listener turns toward sounds.
    const sweepTarget = out.lookAround ? Math.sin(this.time * 1.1 + g.x) * 1.1 : 0;
    g.lookOff += (sweepTarget - g.lookOff) * Math.min(1, dt * 3);
    g.lookT -= dt;
    let lookYaw = g.lookOff;
    if (g.kind === "listener" && g.lookAt && g.lookT > 0) {
      lookYaw = THREE.MathUtils.clamp(angleDiff(yawTo(g, g.lookAt), g.yaw), -1.3, 1.3);
    }
    const near = g.kind === "listener" ? THREE.MathUtils.clamp(1 - (g.dist - 1) / 2, 0, 1) : 0;
    g.rig.update(dt, { moving: g.moving, fast: out.speed > SPEEDS[g.kind].patrol * 1.6, lookYaw, searching: out.lookAround, near });
    this.place(g);
  }

  private turn(g: Ghost, want: number, dt: number): void {
    const d = angleDiff(want, g.yaw);
    const max = TURN_RATE * dt;
    g.yaw += Math.max(-max, Math.min(max, d));
  }

  private place(g: Ghost): void {
    g.rig.root.position.set(g.x, 0, g.z);
    g.rig.root.rotation.y = g.yaw;
  }

  private faceCamera(g: Ghost): void {
    g.yaw = yawTo(g, this.game.camera.position);
    this.place(g);
    const dist = Math.hypot(g.x - this.game.camera.position.x, g.z - this.game.camera.position.z);
    const near = g.kind === "listener" ? THREE.MathUtils.clamp(1 - (dist - 1) / 2, 0, 1) : 0;
    g.rig.update(0.016, { moving: false, fast: false, lookYaw: 0, searching: false, near });
  }

  // ------------------------------------------------------------------ warning signs and labels

  private reportVisible(visible: Ghost[]): void {
    const key = visible.map((g) => g.kind).sort().join(",");
    if (key !== this.visibleKey) {
      this.visibleKey = key;
      this.game.bus.emit("ghost:visible", { kinds: visible.map((g) => g.kind) });
    }
    const nearest = visible.reduce<Ghost | null>((a, g) => (!a || g.dist < a.dist ? g : a), null);
    this.setLabel(nearest ? nearest.kind : null);
  }

  private setLabel(kind: GhostKind | null): void {
    if (kind === this.labelKind) return;
    this.labelKind = kind;
    this.ui.setGhostLabel(kind ? GHOST_NAMES[kind] : null);
  }

  /** Torch flickers when a ghost is within 8 m (more when closer) and stutters while one chases. */
  private warn(dt: number, nearest: number, nearestChasing: number): void {
    const near = Math.max(0, 1 - nearest / FLICKER_RANGE);
    const chase = nearestChasing < 14 ? 0.55 + 0.4 * (1 - nearestChasing / 14) : 0;
    const strength = Math.max(near, chase);
    if (strength <= 0) {
      this.setFlicker(1, false);
      return;
    }
    this.flickT -= dt;
    if (this.flickT <= 0) {
      const hit = Math.random() < strength * 0.6;
      // Deep stutter only while something chases; a ghost merely nearby never drops the beam below 0.3.
      const floor = chase > 0 ? 0.05 : 0.3;
      this.flickK = hit ? floor + Math.random() * 0.4 : 1;
      this.flickT = hit ? 0.03 + Math.random() * 0.1 : 0.05 + Math.random() * (0.5 - strength * 0.4);
    }
    this.setFlicker(this.flickK, false);
  }

  private setFlicker(k: number, force: boolean): void {
    if (k >= 1 && !this.flickering && !force) return;
    this.flickering = k < 1;
    this.game.flashlight.setFlicker(k);
  }

  // ------------------------------------------------------------------ kill

  private startKill(g: Ghost | undefined, hold: number): void {
    if (!g || this.caught) return;
    this.caught = true;
    const { game, ui } = this;
    game.bus.emit("caught", { by: g.kind });
    game.player.setControlsLocked(true);
    game.interactions.setEnabled(false);
    this.hiding.lock();
    ui.setBreath(null);
    this.setLabel(null);
    this.setFlicker(1, true);
    for (const o of this.ghosts) if (o !== g) o.rig.setVisible(false);
    this.kill.start(g.kind, g.rig, hold);
    this.killKind = g.kind;
  }

  private killKind: GhostKind = "clerk";

  private finishKill(): void {
    const kind = this.killKind;
    void this.ui.fade(true, 400).then(() => this.game.bus.emit("gameover:screen", { cause: kind }));
  }

  private devLine(): string {
    if (!this.ghosts.length) return "ghosts: none";
    return this.ghosts
      .map((g) => {
        const inZone = inRects(g.x, g.z, ZONES[g.kind]) ? "in" : "OUT";
        return `${g.kind.padEnd(9)} ${g.state.padEnd(11)} d=${g.dist.toFixed(1)} zone=${inZone}${g.seen ? " SEEN" : ""}${g.chasing ? " CHASE" : ""}`;
      })
      .join("\n");
  }
}
