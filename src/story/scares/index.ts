import * as THREE from "three";
import type { Game } from "../../game/Game";
import { BodyFall } from "./BodyFall";
import { CeilingCrawler } from "./CeilingCrawler";
import { CornerFigure } from "./CornerFigure";
import { EyesInDark } from "./EyesInDark";
import { FaceLunge } from "./FaceLunge";
import { HangingBody } from "./HangingBody";
import { MirrorHands } from "./MirrorHands";
import { RedWriting } from "./RedWriting";
import type { Scare, ScareCtx } from "./Scare";
import { StallBurst } from "./StallBurst";
import { preloadScareModels } from "./kit";

export { ScarePool } from "./pool";
export type { Scare } from "./Scare";

const FACTORIES: Record<string, () => Scare> = {
  faceLunge: () => new FaceLunge(),
  hangingBody: () => new HangingBody(),
  mirrorHands: () => new MirrorHands(),
  stallBurst: () => new StallBurst(),
  ceilingCrawler: () => new CeilingCrawler(),
  cornerFigure: () => new CornerFigure(),
  bodyFall: () => new BodyFall(),
  redWriting: () => new RedWriting(),
  eyesInDark: () => new EyesInDark(),
};

/** Every scare id, in the order of the design pool. */
export const SCARE_IDS: readonly string[] = Object.keys(FACTORIES);

/** Where a scare happens: a floor point, and the direction from there toward the player. */
export interface Anchor {
  x: number;
  z: number;
  towardX: number;
  towardZ: number;
}

/**
 * Runs one scare at a time on its own animation frames (so a frozen game still animates it).
 * Frozen scares (`freeze`) stop the game while they play; the others leave you free to run.
 */
export class ScarePlayer {
  private readonly made = new Map<string, Scare>();
  private current: Scare | null = null;

  constructor(private readonly game: Game) {
    preloadScareModels();
  }

  get busy(): boolean {
    return this.current !== null;
  }

  /** `hold`: dev only (`&scarehold=1`), stop at the scare's peak and stay there so a screenshot can catch it. */
  play(id: string, at: Anchor, hold = false): Promise<void> {
    const make = FACTORIES[id];
    if (!make || this.current) return Promise.resolve();
    let scare = this.made.get(id);
    if (!scare) {
      scare = make();
      scare.ensureBuilt();
      this.made.set(id, scare);
      this.game.scene.add(scare.root);
    }
    const s = scare;
    this.current = s;
    const { game } = this;
    const ctx: ScareCtx = {
      game,
      camera: game.camera,
      torch: game.flashlight,
      sfx: (kind, pos) => game.bus.emit("sfx", { kind, position: pos }),
    };
    s.root.position.set(at.x, 0, at.z);
    s.root.rotation.set(0, Math.atan2(at.towardX, at.towardZ), 0);
    s.root.updateMatrixWorld(true);
    if (s.freeze) {
      game.setRunning(false);
      game.interactions.setEnabled(false);
    }
    s.begin(ctx);

    let stung = false;
    const t0 = performance.now();
    return new Promise<void>((done) => {
      const frame = () => {
        const real = (performance.now() - t0) / 1000;
        const t = hold ? Math.min(real, s.peak) : real;
        if (!stung && t >= s.stingerAt) {
          stung = true;
          game.bus.emit("scare", { id: s.id, strength: s.strength });
        }
        s.update(t, ctx);
        if (hold || t < s.duration) {
          requestAnimationFrame(frame);
          return;
        }
        s.end(ctx);
        this.current = null;
        if (s.freeze) {
          game.interactions.setEnabled(true);
          // Resume only when the player is still playing (pointer locked, or debug mode); else the UI resumes.
          if (document.pointerLockElement || game.isDebug) game.setRunning(true);
        }
        done();
      };
      requestAnimationFrame(frame);
    });
  }
}

/** An anchor `inside` metres into the room behind a door at (x, z), facing the player at +Z. */
export function doorAnchor(doorX: number, doorZ: number, inside = 2.2): Anchor {
  return { x: doorX, z: doorZ - inside, towardX: 0, towardZ: 1 };
}

/** An anchor straight ahead of the camera (dev `&scare=`), facing back at it. */
export function aheadAnchor(camera: THREE.Camera, dist = 3): Anchor {
  const d = camera.getWorldDirection(new THREE.Vector3());
  d.y = 0;
  d.normalize();
  return { x: camera.position.x + d.x * dist, z: camera.position.z + d.z * dist, towardX: -d.x, towardZ: -d.z };
}
