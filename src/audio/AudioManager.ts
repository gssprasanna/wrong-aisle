import * as THREE from "three";
import type { EndingId, GhostKind } from "../game/contracts";
import type { EventBus } from "../game/events";
import { SOUNDS, type SoundKind } from "./synth";

/** Looping sounds. Attach one to an object with attachLoop(). */
export type LoopKind = Extract<
  SoundKind,
  "lightHum" | "freezerHum" | "phoneRing" | "rain" | "heartbeat" | "pant" | "clerkLoop" | "listenerLoop" | "mannequinLoop"
>;

/** Sounds you can fire once with play() / playAt(). Everything that is not a loop. */
export type OneShotKind = Exclude<SoundKind, LoopKind>;

/** Names of every one-shot, for the bus 'sfx' filter. Built from the registry, so a new sound needs no second list. */
export const ONE_SHOT_KINDS: readonly OneShotKind[] = (Object.keys(SOUNDS) as SoundKind[]).filter(
  (k): k is OneShotKind => !SOUNDS[k].loop,
);

/** Rare far-off sounds. Silence is the base of the game: these come every 60-120 s, and never when a ghost is near. */
const CREEPS: readonly OneShotKind[] = ["shelfCreak", "metalThud", "doorSlam", "doorCreak"];
const CREEP_MIN = 60;
const CREEP_SPAN = 60;
const CREEP_FIRST = 45;
/** A ghost closer than this (m) fades the small ambient sounds to nothing. */
export const AMBIENT_FADE_DIST = 10;

export interface LoopOptions {
  /** 0..1, relative to the master volume. */
  volume?: number;
  /** Distance (m) where the sound starts to fall off. */
  refDistance?: number;
  rolloff?: number;
  /** Start now (needs unlock first). Default true, except phoneRing. */
  autoplay?: boolean;
}

export interface LoopHandle {
  setVolume(v: number): void;
  play(): void;
  stop(): void;
}

export interface PlayOptions {
  volume?: number;
  /** Playback speed, 1 = normal. */
  rate?: number;
}

const LOOP_DEFAULTS: Record<LoopKind, Required<LoopOptions>> = {
  lightHum: { volume: 0.3, refDistance: 1.5, rolloff: 2, autoplay: true },
  freezerHum: { volume: 0.5, refDistance: 1.5, rolloff: 2, autoplay: true },
  phoneRing: { volume: 0.8, refDistance: 2.5, rolloff: 1, autoplay: false },
  rain: { volume: 0.6, refDistance: 3, rolloff: 0.6, autoplay: true },
  heartbeat: { volume: 0, refDistance: 1, rolloff: 0, autoplay: true },
  pant: { volume: 0, refDistance: 1, rolloff: 0, autoplay: true },
  clerkLoop: { volume: 0, refDistance: 2, rolloff: 1.4, autoplay: true },
  listenerLoop: { volume: 0, refDistance: 2, rolloff: 1.4, autoplay: true },
  mannequinLoop: { volume: 0, refDistance: 2, rolloff: 1.4, autoplay: true },
};

export interface AudioDebugState {
  contextState: string;
  ready: boolean;
  ended: boolean;
  paused: boolean;
  buffers: number;
  master: number;
  ambient: number;
  chasing: string[];
  loopsPlaying: string[];
  listener: number[];
  rmsDb: number;
}

const FOOTSTEP_VARIANTS = 4;
const MAX_VOICES = 12;
const END_FADE_SECONDS = 2.5;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Master volume while holding your breath: the world goes dull. */
const HOLD_DUCK = 0.45;
const HEART_CHASE = 0.7;
const HEART_HOLD = 0.55;
const PANT_VOLUME = 0.6;

/**
 * Recorded creature sounds (public/audio/sfx/<kind>.mp3, cut by `npm run sfx` from a CC-BY horror library). Each file
 * is used in place of the synthesized sound of the same kind; if a file fails to load, the synth version plays instead.
 */
export const SFX_FILES: readonly SoundKind[] = [
  "stinger1", "stinger2", "stinger3", "screech", "crunch", "neckCrack",
  "clerkLoop", "listenerLoop", "mannequinLoop", "killClerk", "killListener", "killMannequin",
];

/** Build order for unlock(): what the player hears first goes first. */
const BUILD_ORDER: SoundKind[] = [
  "lightHum", "freezerHum", "rain", "footstep", "ownerMumble", "shutterRoll", "shutterClank", "powerCut",
  "drawerSlide", "paper", "phoneRing", "radioVoice", "lineDead", "keyJingle", "door", "doorCreak", "knock", "muffledHelp",
  "raviVoice", "keypadBeep", "rollerDoor", "heartbeat", "pant", "breathHold", "gasp", "raviScream",
  "clerkLoop", "listenerLoop", "mannequinLoop", "flicker", "stinger1", "stinger2", "stinger3",
  "grab", "crunch", "neckCrack", "drag", "bodyFall", "screech", "killClerk", "killListener", "killMannequin", "metalThud", "shelfCreak", "doorSlam", "endEscape", "endAlone",
];

class Loop implements LoopHandle {
  readonly audio: THREE.PositionalAudio;
  private want: boolean;
  private vol: number;

  constructor(
    private readonly owner: AudioManager,
    private readonly kind: LoopKind,
    listener: THREE.AudioListener,
    opts: Required<LoopOptions>,
  ) {
    this.audio = new THREE.PositionalAudio(listener);
    this.audio.setDistanceModel("inverse");
    this.audio.setRefDistance(opts.refDistance);
    this.audio.setRolloffFactor(opts.rolloff);
    this.audio.setMaxDistance(60);
    this.audio.setLoop(true);
    this.vol = opts.volume;
    this.want = opts.autoplay;
    this.audio.gain.gain.value = this.vol;
  }

  setVolume(v: number): void {
    this.vol = clamp01(v);
    if (!this.owner.isEnded) this.audio.setVolume(this.vol);
  }

  play(): void {
    this.want = true;
    this.sync();
  }

  stop(): void {
    this.want = false;
    this.sync();
  }

  /** Make the real audio match what was asked for. Called again once buffers exist. */
  sync(): void {
    if (!this.owner.isReady || this.owner.isEnded) return;
    if (this.want && !this.audio.isPlaying) {
      const buf = this.owner.buffer(this.kind);
      if (!buf) return;
      this.audio.setBuffer(buf);
      // Random start so several loops with the same buffer do not phase-lock into a comb.
      this.audio.offset = Math.random() * buf.duration;
      this.audio.setVolume(this.vol);
      this.audio.play();
    } else if (!this.want && this.audio.isPlaying) {
      this.audio.stop();
    }
  }

  describe(): string {
    return `${this.kind}@${this.audio.gain.gain.value.toFixed(2)}`;
  }

  isKind(kind: LoopKind): boolean {
    return this.kind === kind;
  }

  fadeOut(seconds: number): void {
    fadeGain(this.audio, seconds);
  }
}

function fadeGain(a: THREE.Audio | THREE.PositionalAudio, seconds: number): void {
  const g = a.gain.gain;
  const t = a.context.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(0, t + seconds);
}

function setGainNow(a: THREE.Audio | THREE.PositionalAudio, v: number): void {
  const g = a.gain.gain;
  g.cancelScheduledValues(a.context.currentTime);
  g.setValueAtTime(v, a.context.currentTime);
}

/**
 * Plays the synthesised sounds. Silence is the base: nothing plays constantly. Loops are attached to
 * things in the world (lamps, freezers, ghosts) and are driven by whoever owns them (audioSetup.ts).
 * Reacts to bus events by itself: footsteps, phone, stingers, heartbeat while chased, panting,
 * held breath, gasp, ending, pause.
 */
export class AudioManager {
  readonly listener: THREE.AudioListener;
  private readonly ctx: AudioContext;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loops: Loop[] = [];
  private readonly flat: THREE.Audio[] = [];
  private readonly spatial: THREE.PositionalAudio[] = [];
  private readonly offBus: (() => void)[] = [];
  private readonly chasing = new Set<GhostKind>();
  private readonly heart: Loop;
  private readonly panting: Loop;
  private unlocking: Promise<void> | null = null;
  private ready = false;
  private ended = false;
  private paused = false;
  private master = 1;
  private lastStep = -1;
  private creepIn = CREEP_FIRST;
  private lastCreep = -1;
  private analyser: AnalyserNode | null = null;
  /** 1 = small ambient sounds play, 0 = a ghost is near and they are silent. Eased in update(). */
  private ambientNow = 1;
  private ambientWant = 1;
  private holding = false;
  private exhausted = false;
  private dead = false;
  private duckNow = 1;
  private heartNow = 0;
  private pantNow = 0;

  constructor(camera: THREE.Camera, bus: EventBus) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.ctx = this.listener.context;
    // These two sit on the listener itself: no position, no fall-off.
    this.heart = this.attachLoop(camera, "heartbeat") as Loop;
    this.panting = this.attachLoop(camera, "pant") as Loop;
    this.offBus.push(
      bus.on("player:step", ({ speed }) => {
        // Pick a different variant than last time; louder and slightly higher when running.
        let v = Math.floor(Math.random() * FOOTSTEP_VARIANTS);
        if (v === this.lastStep) v = (v + 1) % FOOTSTEP_VARIANTS;
        this.lastStep = v;
        this.shot("footstep", `footstep${v}`, v, undefined, {
          volume: Math.min(0.9, 0.3 + speed * 0.12),
          rate: 0.93 + Math.random() * 0.14 + Math.min(speed, 6) * 0.01,
        });
      }),
      bus.on("phone:ring", ({ on }) => this.ring(on)),
      bus.on("phone:answered", () => this.ring(false)),
      bus.on("scare", ({ strength }) => this.play(`stinger${strength}`, { volume: [0, 0.9, 1, 1][strength] })),
      bus.on("ghost:near", ({ distance }) => (this.ambientWant = distance < AMBIENT_FADE_DIST ? 0 : 1)),
      bus.on("ghost:chase", ({ kind, on }) => {
        if (on) this.chasing.add(kind);
        else this.chasing.delete(kind);
      }),
      bus.on("player:exhausted", ({ on }) => (this.exhausted = on)),
      bus.on("breath", ({ holding, gasp }) => {
        this.holding = holding;
        if (holding) this.play("breathHold", { volume: 0.7 });
        else if (gasp) this.play("gasp", { volume: 0.9 });
      }),
      bus.on("caught", () => {
        // The kill scene owns the sound now: cut the ambience and the body sounds.
        this.dead = true;
        this.chasing.clear();
        this.holding = false;
        this.ambientWant = 0;
        this.play("stinger3", { volume: 0.6 });
      }),
      bus.on("ending", ({ id }) => this.endGame(id)),
      bus.on("pause", ({ paused }) => this.setPaused(paused)),
    );
  }

  get isReady(): boolean {
    return this.ready;
  }
  get isEnded(): boolean {
    return this.ended;
  }

  /** 0..1: how much of the small ambient sounds (hums, rain, creaks) may play right now. */
  get ambient(): number {
    return this.ambientNow;
  }

  /** Call from the Start button click. Resumes the context, then builds buffers in small slices. */
  unlock(): Promise<void> {
    this.unlocking ??= this.doUnlock();
    return this.unlocking;
  }

  private async doUnlock(): Promise<void> {
    await this.ctx.resume().catch(() => undefined);
    // Fetch the recorded sounds first; build() then finds them in the cache and skips the synth.
    await this.loadFiles();
    for (const kind of BUILD_ORDER) {
      this.build(kind);
      // Yield between buffers so the page keeps painting.
      await new Promise((r) => setTimeout(r, 0));
    }
    this.ready = true;
    for (const l of this.loops) l.sync();
    if (this.paused) void this.ctx.suspend();
  }

  setMasterVolume(v: number): void {
    this.master = clamp01(v);
    this.applyMaster();
  }

  private applyMaster(): void {
    this.listener.setMasterVolume(this.master * this.duckNow);
  }

  /**
   * Attach a looping positional sound to an object (it moves with it).
   * Safe to call before unlock(): it starts once audio is unlocked.
   */
  attachLoop(object: THREE.Object3D, kind: LoopKind, opts: LoopOptions = {}): LoopHandle {
    const loop = new Loop(this, kind, this.listener, { ...LOOP_DEFAULTS[kind], ...opts });
    object.add(loop.audio);
    this.loops.push(loop);
    loop.sync();
    return loop;
  }

  /** Fire a sound with no position. */
  play(kind: OneShotKind, opts: PlayOptions = {}): void {
    this.shot(kind, kind, 1, undefined, opts);
  }

  /** Fire a sound at a world position. */
  playAt(kind: OneShotKind, position: THREE.Vector3, opts: PlayOptions = {}): void {
    this.shot(kind, kind, 1, position, opts);
  }

  /** Call every frame with the frame time in seconds. Eases the ambient level, the heartbeat and the panting; times the far creaks. */
  update(dt: number): void {
    if (!this.ready || this.ended || this.paused) return;
    const ease = (now: number, want: number, rate: number) => now + (want - now) * Math.min(1, dt * rate);
    this.ambientNow = ease(this.ambientNow, this.ambientWant, this.ambientWant < this.ambientNow ? 2.5 : 0.6);

    const heartWant = this.dead ? 0 : this.chasing.size > 0 ? HEART_CHASE : this.holding ? HEART_HOLD : 0;
    this.heartNow = ease(this.heartNow, heartWant, 4);
    this.heart.setVolume(this.heartNow);
    this.pantNow = ease(this.pantNow, this.exhausted && !this.dead && !this.holding ? PANT_VOLUME : 0, 5);
    this.panting.setVolume(this.pantNow);
    const duck = this.holding ? HOLD_DUCK : 1;
    if (Math.abs(duck - this.duckNow) > 0.002) {
      this.duckNow = ease(this.duckNow, duck, 6);
      this.applyMaster();
    }

    this.creepIn -= dt * (this.ambientNow > 0.5 ? 1 : 0); // the timer waits while a ghost is close
    if (this.creepIn <= 0) {
      this.creepIn = CREEP_MIN + Math.random() * CREEP_SPAN;
      this.playCreep();
    }
  }

  /** One random far-off sound, 9-18 m away, quiet. */
  playCreep(): void {
    let i = Math.floor(Math.random() * CREEPS.length);
    if (i === this.lastCreep) i = (i + 1) % CREEPS.length;
    this.lastCreep = i;
    const ang = Math.random() * Math.PI * 2;
    const dist = 9 + Math.random() * 9;
    const at = new THREE.Vector3();
    this.listener.getWorldPosition(at);
    at.x += Math.sin(ang) * dist;
    at.z += Math.cos(ang) * dist;
    at.y = 1 + Math.random() * 1.5;
    this.playAt(CREEPS[i], at, { volume: 0.55, rate: 0.95 + Math.random() * 0.1 });
  }

  /** Dev-only (?dev=1): what the audio graph is doing, plus an analyser on the listener output. */
  debugState(): AudioDebugState {
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 8192;
      this.listener.gain.connect(this.analyser);
    }
    const a = this.analyser;
    const buf = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const rms = Math.sqrt(sum / buf.length);
    const lp = new THREE.Vector3();
    this.listener.getWorldPosition(lp);
    return {
      contextState: this.ctx.state,
      ready: this.ready,
      ended: this.ended,
      paused: this.paused,
      buffers: this.buffers.size,
      master: this.listener.getMasterVolume(),
      ambient: this.ambientNow,
      chasing: [...this.chasing],
      loopsPlaying: this.loops.filter((l) => l.audio.isPlaying).map((l) => l.describe()),
      listener: [lp.x, lp.y, lp.z],
      rmsDb: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
    };
  }

  dispose(): void {
    this.offBus.forEach((off) => off());
    for (const l of this.loops) {
      l.stop();
      l.audio.removeFromParent();
    }
    this.listener.removeFromParent();
    void this.ctx.suspend();
  }

  // ------------------------------------------------------------ internals

  private async loadFiles(): Promise<void> {
    const base = `${import.meta.env.BASE_URL}audio/sfx/`;
    await Promise.all(
      SFX_FILES.map(async (kind) => {
        try {
          const res = await fetch(`${base}${kind}.mp3`);
          if (!res.ok) return;
          this.buffers.set(kind, await this.ctx.decodeAudioData(await res.arrayBuffer()));
        } catch {
          // Missing or undecodable: build() falls back to the synth sound.
        }
      }),
    );
  }

  /** Cached buffer, building it now if needed. */
  buffer(kind: SoundKind): AudioBuffer {
    return this.build(kind, kind, 1);
  }

  private build(kind: SoundKind, key: string = kind, seed = 1): AudioBuffer {
    const hit = this.buffers.get(key);
    if (hit) return hit;
    // The seed only matters for footsteps (one variant per seed).
    const sr = this.ctx.sampleRate;
    const data = SOUNDS[kind].make(sr, seed);
    const buf = this.ctx.createBuffer(1, data.length, sr);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    this.buffers.set(key, buf);
    if (kind === "footstep" && key === "footstep") {
      for (let v = 0; v < FOOTSTEP_VARIANTS; v++) this.build("footstep", `footstep${v}`, v);
    }
    return buf;
  }

  private ring(on: boolean): void {
    for (const l of this.loops) if (l.isKind("phoneRing")) (on ? l.play() : l.stop());
  }

  private endGame(id: EndingId): void {
    if (this.ended) return;
    // Play the sting first (it is gated by `ended` for everything else), then fade the rest.
    this.shot(id === "escape" ? "endEscape" : "endAlone", undefined, 1, undefined, { volume: 0.8 });
    this.ended = true;
    for (const l of this.loops) l.fadeOut(END_FADE_SECONDS);
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ready) return;
    void (paused ? this.ctx.suspend() : this.ctx.resume());
  }

  private shot(kind: OneShotKind, key: string | undefined, seed: number, pos: THREE.Vector3 | undefined, opts: PlayOptions): void {
    if (!this.ready || this.paused) return;
    if (this.ended && !kind.startsWith("end")) return;
    const buf = this.build(kind, key ?? kind, seed);
    const pool = pos ? this.spatial : this.flat;
    let a = pool.find((p) => !p.isPlaying) as THREE.Audio | THREE.PositionalAudio | undefined;
    if (!a) {
      if (pool.length >= MAX_VOICES) return;
      if (pos) {
        const p = new THREE.PositionalAudio(this.listener);
        p.setDistanceModel("inverse");
        p.setRefDistance(2);
        p.setRolloffFactor(1.2);
        this.spatial.push(p);
        a = p;
      } else {
        const f = new THREE.Audio(this.listener);
        this.flat.push(f);
        a = f;
      }
    }
    if (pos) {
      const pn = (a as THREE.PositionalAudio).panner;
      pn.positionX.value = pos.x;
      pn.positionY.value = pos.y;
      pn.positionZ.value = pos.z;
    }
    a.setBuffer(buf);
    a.setLoop(false);
    a.setPlaybackRate(opts.rate ?? 1);
    setGainNow(a, clamp01(opts.volume ?? 1));
    a.play();
  }
}
