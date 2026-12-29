import * as THREE from "three";
import { ONE_SHOT_KINDS, type AudioManager, type LoopHandle, type LoopKind, type OneShotKind } from "../audio/AudioManager";
import type { Game } from "../game/Game";
import type { GhostSystemApi } from "../ghosts/types";
import type { GhostKind } from "../mall/layout";
import {
  FREEZER_FULL, FREEZER_GONE, FREEZER_SPOTS, HUM_FULL, HUM_GONE, HUM_SPOTS, RAIN_FULL, RAIN_GONE, RAIN_SPOTS, spotGain,
} from "./audioSeam";

/**
 * Light hum is off: the buzz right over the desk played through the whole intro and read as music.
 * Before the power cut the store is quiet, with only soft rain on the front shutter.
 */
const HUM_VOLUME = 0;
const FREEZER_VOLUME = 0.12;
/** Per rain spot (RAIN_SPOTS order): a soft patter on the front shutter, real rain at the back exit. */
const RAIN_VOLUMES = [0.1, 0.45] as const;
const ONE_SHOTS: ReadonlySet<string> = new Set<OneShotKind>(ONE_SHOT_KINDS);

/** What each ghost sounds like, and how loud (they are mixed above the ambience). */
const GHOST_LOOPS: Record<GhostKind, { kind: LoopKind; volume: number }> = {
  clerk: { kind: "clerkLoop", volume: 0.9 },
  listener: { kind: "listenerLoop", volume: 0.8 },
  mannequin: { kind: "mannequinLoop", volume: 0.8 },
};

let hub: { game: Game; audio: AudioManager } | null = null;

/** Emitters are plain objects in the world; the loops hang off them and are driven from update(). */
function emitter(game: Game, name: string, at: readonly [number, number, number]): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(...at);
  game.world.root.add(o);
  return o;
}

/**
 * Attaches the looping ambience (see src/audio/README.md) and routes bus 'sfx'.
 * Light hums, freezer hums and rain are all local: each loop's volume follows the distance to its spot,
 * and fades to nothing when a ghost is near (audio.ambient). Returns the light setter that keeps the
 * world lights and the hums in step.
 */
export function wireAudio(game: Game, audio: AudioManager): { setLights(level: number): void } {
  hub = { game, audio };
  const world = game.world;
  let lights = 1;

  const hums = HUM_VOLUME > 0
    ? HUM_SPOTS.map((p, i) => ({ p, h: audio.attachLoop(emitter(game, `AUDIO_hum_${i}`, p), "lightHum", { volume: 0, rolloff: 3 }) }))
    : [];
  const freezers = FREEZER_SPOTS.map((p, i) => ({ p, h: audio.attachLoop(emitter(game, `AUDIO_freezer_${i}`, p), "freezerHum", { volume: 0, rolloff: 3 }) }));
  const rains = RAIN_SPOTS.map((p, i) => ({ p, h: audio.attachLoop(emitter(game, `AUDIO_rain_${i}`, p), "rain", { volume: 0, rolloff: 0.5 }) }));
  audio.attachLoop(world.phoneObject(), "phoneRing", { refDistance: 2.5, rolloff: 1.8 });

  game.bus.on("sfx", ({ kind, position }) => {
    if (!ONE_SHOTS.has(kind)) return;
    if (position) audio.playAt(kind as OneShotKind, new THREE.Vector3(...position));
    else audio.play(kind as OneShotKind);
  });

  const drive = (list: { p: readonly [number, number, number]; h: LoopHandle }[], x: number, z: number, vol: number, full: number, gone: number) => {
    for (const { p, h } of list) h.setVolume(vol * spotGain(p, x, z, full, gone) * audio.ambient);
  };
  game.onUpdate((dt) => {
    audio.update(dt);
    const { x, z } = game.camera.position;
    drive(hums, x, z, HUM_VOLUME * lights, HUM_FULL, HUM_GONE);
    drive(freezers, x, z, FREEZER_VOLUME, FREEZER_FULL, FREEZER_GONE);
    rains.forEach(({ p, h }, i) => h.setVolume(RAIN_VOLUMES[i] * spotGain(p, x, z, RAIN_FULL, RAIN_GONE) * audio.ambient));
  });

  return {
    setLights(level) {
      lights = Math.max(0, level);
      world.setLightLevel(level);
    },
  };
}

/**
 * Hangs a looping sound on each ghost once its object exists, and plays it only while the ghost moves
 * (a clerk standing still is silent). Called by EscapeStory, which owns the ghost system.
 */
export function attachGhostSounds(game: Game, ghosts: GhostSystemApi): void {
  if (!hub) return;
  const { audio } = hub;
  const handles = new Map<GhostKind, { h: LoopHandle; now: number }>();
  game.onUpdate((dt) => {
    for (const kind of Object.keys(GHOST_LOOPS) as GhostKind[]) {
      let entry = handles.get(kind);
      if (!entry) {
        const obj = ghosts.object(kind);
        if (!obj) continue;
        entry = { h: audio.attachLoop(obj, GHOST_LOOPS[kind].kind, { volume: 0 }), now: 0 };
        handles.set(kind, entry);
      }
      const want = ghosts.moving(kind) ? GHOST_LOOPS[kind].volume : 0;
      entry.now += (want - entry.now) * Math.min(1, dt * 8);
      entry.h.setVolume(entry.now);
    }
  });
}
