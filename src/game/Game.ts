import * as THREE from "three";
import {
  BlendFunction,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { DevTools } from "../debug/devTools";
import type { DevOptions } from "../debug/debug";
import { Flashlight } from "../player/Flashlight";
import { Player } from "../player/Player";
import { SPAWN } from "../mall/layout";
import { MallWorld } from "../mall/MallWorld";
import { DEFAULT_SETTINGS, type GameSettings } from "./contracts";
import { EventBus } from "./events";
import { ExposureEffect } from "./ExposureEffect";
import { Interactions } from "./interact";

const FOG_COLOR = 0x0a0c0b;
const MAX_DT = 0.05;
const GRAIN = 0.35;
const VIGNETTE = 0.75;

export interface GameOptions {
  canvas: HTMLCanvasElement;
  /** Debug mode: no pointer lock, the camera can be placed from the URL. */
  debug?: { x?: number; z?: number; yaw?: number; pitch?: number };
  /** Dev URL options: start phase, fixed random picks, dev keys. */
  dev?: DevOptions;
}

/** Owns the renderer and the frame loop, and calls update(dt) on each part. */
export class Game {
  readonly bus = new EventBus();
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 70);
  readonly world = new MallWorld();
  readonly player: Player;
  readonly flashlight: Flashlight;
  readonly interactions: Interactions;
  private readonly composer: EffectComposer;
  private readonly exposure = new ExposureEffect(1);
  private readonly noise: NoiseEffect;
  private readonly vignette: VignetteEffect;
  private readonly clock = new THREE.Clock();
  private readonly updateHooks = new Set<(dt: number) => void>();
  private readonly dev: DevTools | null = null;
  private running = false;
  private effectsOn = true;
  /** Seconds left of the scare flash (grain and vignette bump). */
  private scareT = 0;
  private promptSink: (text: string | null) => void = () => {};

  constructor(private readonly opts: GameOptions) {
    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      antialias: false,
      stencil: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.info.autoReset = false; // the composer renders in passes; reset once per frame instead

    this.scene.background = new THREE.Color(FOG_COLOR);
    this.scene.fog = new THREE.FogExp2(FOG_COLOR, 0.11);
    this.scene.add(new THREE.HemisphereLight(0x3a4038, 0x0c0d0a, 0.12));
    this.scene.add(this.world.root);
    this.scene.add(this.camera); // the flashlight hangs off the camera

    this.player = new Player(this.camera, document.body, this.world.colliders, this.bus);
    this.flashlight = new Flashlight(this.camera);

    const d = opts.debug;
    this.player.place(d?.x ?? SPAWN.x, d?.z ?? SPAWN.z, d?.yaw ?? SPAWN.yawDeg);
    if (d?.pitch) this.camera.rotation.x = THREE.MathUtils.degToRad(d.pitch);

    // The prompt setter is filled in by main.ts once the UI exists.
    this.interactions = new Interactions(this.player, (t) => this.promptSink(t));

    this.composer = new EffectComposer(this.renderer, {
      multisampling: Math.min(4, this.renderer.capabilities.maxSamples),
    });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.noise = new NoiseEffect({ blendFunction: BlendFunction.SCREEN, premultiply: true });
    this.noise.blendMode.opacity.value = GRAIN;
    this.vignette = new VignetteEffect({ offset: 0.25, darkness: VIGNETTE });
    this.composer.addPass(
      new EffectPass(
        this.camera,
        this.exposure,
        new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
        this.vignette,
        this.noise,
      ),
    );

    if (opts.dev?.keys) {
      this.dev = new DevTools(this.camera, () => {
        const i = this.renderer.info.render;
        return `calls ${i.calls}  tris ${i.triangles}`;
      });
    }

    this.bus.on("scare", ({ strength }) => (this.scareT = 0.3 + 0.2 * strength));

    window.addEventListener("resize", () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** Where the interaction prompt goes (the UI). */
  setPromptSink(fn: (text: string | null) => void): void {
    this.promptSink = fn;
  }

  /** Start or resume play. Not used in debug mode. */
  lock(): void {
    this.player.controls.lock();
  }

  setRunning(on: boolean): void {
    this.running = on;
    this.player.setActive(on);
    this.clock.getDelta(); // drop the time spent paused
  }

  /** Apply player settings. masterVolume belongs to the audio part and is ignored here. */
  applySettings(s: GameSettings = DEFAULT_SETTINGS): void {
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.player.setSensitivity(s.mouseSensitivity);
    this.exposure.gain = s.brightness;
    this.effectsOn = s.effects;
    this.applyEffects();
  }

  /** Grain and vignette from the setting, plus a short bump while a scare is on. */
  private applyEffects(): void {
    const bump = this.effectsOn ? Math.min(1, this.scareT * 2) : 0;
    this.noise.blendMode.opacity.value = this.effectsOn ? GRAIN + 0.4 * bump : 0;
    this.vignette.darkness = this.effectsOn ? VIGNETTE + 0.25 * bump : 0;
  }

  /** Subscribe to the pointer lock. `true` when locked (playing), `false` when released. */
  onLockChange(fn: (locked: boolean) => void): () => void {
    const on = () => fn(true);
    const off = () => fn(false);
    this.player.controls.addEventListener("lock", on);
    this.player.controls.addEventListener("unlock", off);
    return () => {
      this.player.controls.removeEventListener("lock", on);
      this.player.controls.removeEventListener("unlock", off);
    };
  }

  /** Run `fn(dt)` every frame while playing, after the player update. Returns an unsubscribe function. */
  onUpdate(fn: (dt: number) => void): () => void {
    this.updateHooks.add(fn);
    return () => this.updateHooks.delete(fn);
  }

  private frame(): void {
    const dt = Math.min(this.clock.getDelta(), MAX_DT);
    this.world.update(dt);
    if (this.scareT > 0) {
      this.scareT = Math.max(0, this.scareT - dt);
      this.applyEffects();
    }
    if (this.running) {
      this.player.update(dt);
      this.interactions.update();
      for (const fn of [...this.updateHooks]) fn(dt);
    }
    this.renderer.info.reset();
    this.composer.render(dt);
    this.dev?.update();
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h, false);
  }

  get isDebug(): boolean {
    return this.opts.debug !== undefined;
  }

  /** Dev URL options (?phase=, ?ravi=, ?key=, ?ghosts=). Empty when none are set. */
  get devOptions(): DevOptions {
    return this.opts.dev ?? { keys: false };
  }

  /** The dev HUD with ?dev=1, else null. Parts can add lines to it. */
  get devTools(): DevTools | null {
    return this.dev;
  }
}
