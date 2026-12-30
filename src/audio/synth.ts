/**
 * Base sound synthesis (hums, rain, phone, footsteps, doors, paper, stingers, far creaks, endings).
 * Voices, body sounds and effects are in synthVoice.ts and synthFx.ts. Every function writes plain
 * Float32Arrays, so it runs in Node (tests) and in the browser alike, with no AudioContext.
 * Same seed -> same samples.
 */
import {
  TAU, bandpass, expDecay, fadeEnds, frames, highpass, loopNoise, lowpass, mixIn, mulberry32, noise, normalize, render, sin,
} from "./dsp";
import { breathHold, gasp, heartbeat, lineDead, muffledHelp, ownerMumble, pant, radioVoice, raviScream, raviVoice } from "./synthVoice";
import {
  bodyFall, clerkLoop, crunch, doorCreak, drag, drawerSlide, grab, keyJingle, keypadBeep, knock, listenerLoop, mannequinLoop,
  neckCrack, powerCut, rollerDoor, screech, shutterClank, shutterRoll,
} from "./synthFx";

export { PEAK, mulberry32, normalize } from "./dsp";

// ---------------------------------------------------------------- loops

/** Fluorescent tube: 50 Hz mains, strong 100 Hz buzz, harmonics, slight wobble. 2 s, exact cycles. */
export function lightHum(sr: number, seed = 1): Float32Array {
  const r = mulberry32(seed);
  const ph = Array.from({ length: 7 }, () => r() * TAU);
  // Mostly 100-1200 Hz: laptop speakers and earbuds play nothing below ~150 Hz, so a 50/100 Hz hum was inaudible.
  const parts: [number, number][] = [[50, 0.15], [100, 0.5], [150, 0.4], [200, 0.55], [300, 0.8], [600, 0.5], [1200, 0.3]];
  return normalize(
    render(2, sr, (t) => {
      const wob = 1 + 0.08 * sin(1, t) + 0.03 * sin(3, t, ph[0]);
      let s = 0;
      parts.forEach(([f, a], k) => (s += a * sin(f, t, ph[k])));
      return Math.tanh(1.4 * s * wob);
    }),
  );
}

/** Freezer compressor: low 50/100 Hz body with a 25 Hz rumble. 2 s, exact cycles. */
export function freezerHum(sr: number, seed = 2): Float32Array {
  const r = mulberry32(seed);
  const ph = [r() * TAU, r() * TAU, r() * TAU, r() * TAU];
  return normalize(
    render(2, sr, (t) => {
      const wob = 1 + 0.1 * sin(0.5, t, ph[3]);
      return wob * (0.5 * sin(25, t, ph[0]) + 0.7 * sin(50, t, ph[1]) + 1 * sin(100, t, ph[2]) + 0.25 * sin(150, t) + 0.1 * sin(250, t));
    }),
  );
}

/** Rain on a window: hiss plus random drop ticks. 6 s, crossfaded loop. */
export function rain(sr: number, seed = 3): Float32Array {
  const r = mulberry32(seed);
  const dur = 6;
  return normalize(
    loopNoise(sr, dur, 0.4, (n) => {
      const hiss = bandpass(noise(n, r), 500, 7000, sr);
      for (let i = 0; i < n; i++) hiss[i] *= 0.5;
      const drops = Math.round((n / sr) * 45);
      const len = Math.round(0.02 * sr);
      for (let d = 0; d < drops; d++) {
        const at = Math.floor(r() * (n - len));
        const amp = 0.3 + r() * 1.2;
        const f = 1500 + r() * 3000;
        for (let k = 0; k < len; k++) hiss[at + k] += amp * expDecay(k / sr, 0.004) * (0.6 * (r() * 2 - 1) + 0.4 * sin(f, k / sr));
      }
      return hiss;
    }),
  );
}

/** Classic double ring (two bursts, pause), 3 s. Silent at the seam, so it loops cleanly. */
export function phoneRing(sr: number): Float32Array {
  const burst = (t: number) => {
    if (t < 0 || t > 0.4) return 0;
    const env = Math.min(1, t / 0.008) * Math.min(1, (0.4 - t) / 0.012);
    const am = 0.65 + 0.35 * sin(20, t);
    return env * am * (sin(440, t) + sin(480, t) + 0.25 * sin(1320, t));
  };
  return normalize(render(3, sr, (t) => burst(t) + burst(t - 0.6)));
}

// ---------------------------------------------------------------- one-shots

/** One footstep on tile. `variant` picks different noise, pitch and thump. */
export function footstep(sr: number, variant = 0): Float32Array {
  const r = mulberry32(100 + variant);
  const dur = 0.2;
  const n = frames(dur, sr);
  const click = lowpass(noise(n, r), 1200 + r() * 1400, sr);
  const f0 = 60 + r() * 25;
  const clickAmp = 0.6 + r() * 0.4;
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => click[i] * clickAmp * expDecay(t, 0.012) * 2.5 + sin(f0 * (1 - 0.3 * t * 5), t) * expDecay(t, 0.045) * 0.9),
      sr,
    ),
  );
}

/** Door unlock (two clicks, a clunk) then the door sliding open. */
export function doorOpen(sr: number, seed = 6): Float32Array {
  const r = mulberry32(seed);
  const dur = 1.1;
  const out = new Float32Array(frames(dur, sr));
  const click = (f: number, tau: number) => render(0.12, sr, (t) => (sin(f, t) * 0.7 + (r() * 2 - 1) * 0.5) * expDecay(t, tau));
  mixIn(out, click(1800, 0.004), 0, sr, 0.8);
  mixIn(out, click(900, 0.01), 0.11, sr, 1);
  mixIn(out, render(0.25, sr, (t) => sin(70, t) * expDecay(t, 0.07)), 0.12, sr, 0.9);
  const slide = lowpass(noise(frames(0.7, sr), r), 700, sr);
  mixIn(out, render(0.7, sr, (t, i) => slide[i] * Math.sin((Math.PI * t) / 0.7) * 1.5), 0.3, sr, 0.5);
  return normalize(fadeEnds(out, sr));
}

/** Paper rustle: a cloud of short filtered grains. */
export function paper(sr: number, seed = 7): Float32Array {
  const r = mulberry32(seed);
  const dur = 0.7;
  const out = new Float32Array(frames(dur, sr));
  for (let g = 0; g < 26; g++) {
    const len = 0.01 + r() * 0.035;
    const grain = bandpass(noise(frames(len, sr), r), 1500, 7000, sr);
    for (let i = 0; i < grain.length; i++) grain[i] *= Math.sin((Math.PI * i) / grain.length);
    const at = r() * r() * (dur - len - 0.02);
    mixIn(out, grain, at, sr, 0.3 + r() * 0.7);
  }
  return normalize(fadeEnds(out, sr));
}

/** Light flicker: buzz that cuts in and out with crackle. */
export function flicker(sr: number, seed = 8): Float32Array {
  const r = mulberry32(seed);
  const dur = 0.7;
  const n = frames(dur, sr);
  const gate = new Float32Array(n);
  let pos = 0;
  let on = 1;
  while (pos < n) {
    const len = Math.round((0.02 + r() * 0.07) * sr);
    gate.fill(on, pos, Math.min(n, pos + len));
    pos += len;
    on = 1 - on;
  }
  lowpass(gate, 400, sr);
  const crackle = new Float32Array(n);
  for (let i = 0; i < n; i++) if (r() < 0.004) crackle[i] = (r() * 2 - 1) * 2;
  lowpass(crackle, 6000, sr);
  return normalize(fadeEnds(render(dur, sr, (t, i) => gate[i] * (Math.tanh(2 * (sin(100, t) + 0.5 * sin(300, t) + 0.3 * sin(500, t))) * 0.6 + crackle[i]) + crackle[i] * 0.3), sr));
}

/** Scare stinger. 1 = low whoosh, 2 = metallic screech, 3 = loud dissonant hit. */
export function stinger(sr: number, strength: 1 | 2 | 3, seed = 9): Float32Array {
  const r = mulberry32(seed + strength);
  if (strength === 1) {
    const dur = 1.4;
    const n = frames(dur, sr);
    const x = noise(n, r);
    const bright = highpass(noise(n, r), 2500, sr); // sharp attack so it cuts through the room tone
    let y = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const env = Math.sin(Math.PI * u) ** 2;
      const a = 1 - Math.exp((-TAU * (150 + 800 * env)) / sr);
      y += a * (x[i] - y);
      x[i] = y * env;
    }
    return normalize(fadeEnds(render(dur, sr, (t, i) => x[i] * 3 + bright[i] * expDecay(t, 0.1) * 2.5 + 0.5 * sin(45, t) * Math.sin((Math.PI * t) / dur) ** 2), sr));
  }
  if (strength === 2) {
    const dur = 1.2;
    const n = frames(dur, sr);
    const hiss = highpass(noise(n, r), 3000, sr);
    const ratios = [1, 1.47, 2.09, 2.76, 3.51];
    let phase = 0;
    return normalize(
      fadeEnds(
        render(dur, sr, (t, i) => {
          phase += (TAU * (1800 - 600 * (t / dur))) / sr;
          let s = 0;
          ratios.forEach((k, j) => (s += Math.sin(phase * k) / (j + 1)));
          const env = Math.min(1, t / 0.01) * expDecay(t, 0.35);
          return env * (s * (0.6 + 0.4 * sin(60, t)) + hiss[i] * 0.4);
        }),
        sr,
      ),
    );
  }
  const dur = 2.2;
  const n = frames(dur, sr);
  const burst = lowpass(noise(n, r), 2500, sr);
  const freqs = [55, 58.3, 110, 116.5, 233, 349.2, 466];
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const env = Math.min(1, t / 0.003) * expDecay(t, 0.7);
        let s = 0;
        freqs.forEach((f, k) => (s += sin(f, t) / (1 + k * 0.2)));
        return Math.tanh(2.5 * env * (s * 0.6 + burst[i] * expDecay(t, 0.15) * 2));
      }),
      sr,
    ),
  );
}

// ---------------------------------------------------------------- ambient creeps
// Random far-away sounds. They say nothing about anomalies: they play on a timer at a random spot.

/** Heavy metal object hitting a floor or shelf somewhere far off: thump plus a ringing tail. */
export function metalThud(sr: number, seed = 21): Float32Array {
  const r = mulberry32(seed);
  const dur = 1.3;
  const n = frames(dur, sr);
  const tick = lowpass(noise(n, r), 2500, sr);
  const f0 = 400 + r() * 200;
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const body = sin(150 - 80 * Math.min(1, t / 0.2), t) * expDecay(t, 0.12);
        const ring = (sin(f0, t) + 0.6 * sin(f0 * 1.58, t) + 0.4 * sin(f0 * 2.31, t)) * expDecay(t, 0.3) * 0.35;
        return Math.min(1, t / 0.002) * (body * 1.1 + ring + tick[i] * expDecay(t, 0.02) * 1.5);
      }),
      sr,
    ),
  );
}

/** Wood or metal shelf slowly taking a load: a stick-slip groan that rises and falls. */
export function shelfCreak(sr: number, seed = 22): Float32Array {
  const r = mulberry32(seed);
  const dur = 1.8;
  const n = frames(dur, sr);
  const stick = lowpass(noise(n, r), 38, sr);
  const jitter = lowpass(noise(n, r), 12, sr);
  let m = 0;
  for (const v of stick) m = Math.max(m, Math.abs(v));
  let phase = 0;
  const base = 150 + r() * 60;
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const u = t / dur;
        const f = base * (1 + 0.5 * Math.sin(Math.PI * u)) * (1 + 8 * jitter[i]);
        phase += (TAU * f) / sr;
        let s = 0;
        for (let k = 1; k <= 7; k++) s += Math.sin(k * phase) / k;
        const am = 0.35 + 0.65 * Math.max(0, stick[i] / (m || 1) + 0.3);
        return s * am * Math.sin(Math.PI * u) ** 1.5;
      }),
      sr,
      20,
    ),
  );
}

/** Heavy door slammed in the back of the building: crack, thud, a long dull tail. */
export function doorSlam(sr: number, seed = 25): Float32Array {
  const r = mulberry32(seed);
  const dur = 1.8;
  const n = frames(dur, sr);
  const crack = lowpass(noise(n, r), 3500, sr);
  const tail = lowpass(noise(n, r), 420, sr);
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const thud = sin(62 - 20 * Math.min(1, t / 0.2), t) * expDecay(t, 0.16) * 1.3;
        return Math.min(1, t / 0.0015) * (thud + crack[i] * expDecay(t, 0.03) * 1.6 + tail[i] * expDecay(t, 0.35) * 1.4);
      }),
      sr,
    ),
  );
}

/** Soft sustained note with slow attack and release, for the ending pads. */
function pad(dur: number, sr: number, freqs: number[], att: number, rel: number): Float32Array {
  return render(dur, sr, (t) => {
    const env = Math.min(1, t / att) * Math.min(1, Math.max(0, (dur - t) / rel));
    let s = 0;
    freqs.forEach((f, k) => (s += sin(f, t, k) + 0.3 * sin(2 * f, t, k * 2)));
    return env * s;
  });
}

/** Ending stings: escape = calm major chord, alone = low dread with a sour minor second. */
export function ending(sr: number, id: "escape" | "alone"): Float32Array {
  if (id === "escape") return normalize(fadeEnds(pad(6, sr, [261.6, 329.6, 392, 523.3], 1.2, 3), sr, 20));
  const dur = 6;
  return normalize(
    fadeEnds(
      render(dur, sr, (t) => {
        const env = Math.min(1, t / 0.8) * Math.min(1, (dur - t) / 3);
        const f = 1 - 0.04 * (t / dur);
        return env * (0.6 + 0.4 * sin(6, t)) * (sin(55 * f, t) + sin(58.3 * f, t) + 0.6 * sin(82.4 * f, t) + 0.3 * sin(87.3 * f, t));
      }),
      sr,
      20,
    ),
  );
}

// ---------------------------------------------------------------- registry

export type SoundKind =
  // loops
  | "lightHum" | "freezerHum" | "rain" | "phoneRing" | "heartbeat" | "pant" | "clerkLoop" | "listenerLoop" | "mannequinLoop"
  // everyday one-shots
  | "footstep" | "door" | "paper" | "flicker" | "stinger1" | "stinger2" | "stinger3"
  | "metalThud" | "shelfCreak" | "doorSlam"
  // story
  | "ownerMumble" | "raviVoice" | "radioVoice" | "muffledHelp" | "lineDead" | "powerCut" | "shutterRoll" | "shutterClank"
  | "drawerSlide" | "keyJingle" | "doorCreak" | "knock" | "keypadBeep" | "rollerDoor"
  // body
  | "breathHold" | "gasp" | "raviScream"
  // kill scenes (played by the ghost system through `sfx`)
  | "grab" | "crunch" | "neckCrack" | "drag" | "bodyFall" | "screech"
  // the ghosts' kill lines (recorded creature sounds in public/audio/sfx; the synth screech is only the fallback)
  | "killClerk" | "killListener" | "killMannequin"
  // endings
  | "endEscape" | "endAlone";

export interface SoundDef {
  /** Seconds. Every buffer has exactly round(duration * sampleRate) samples. */
  duration: number;
  loop: boolean;
  make(sr: number, seed: number): Float32Array;
}

export const SOUNDS: Record<SoundKind, SoundDef> = {
  lightHum: { duration: 2, loop: true, make: (sr, s) => lightHum(sr, s) },
  freezerHum: { duration: 2, loop: true, make: (sr, s) => freezerHum(sr, s) },
  rain: { duration: 6, loop: true, make: (sr, s) => rain(sr, s) },
  phoneRing: { duration: 3, loop: true, make: (sr) => phoneRing(sr) },
  heartbeat: { duration: 0.75, loop: true, make: (sr) => heartbeat(sr) },
  pant: { duration: 2.4, loop: true, make: (sr, s) => pant(sr, s) },
  clerkLoop: { duration: 3.2, loop: true, make: (sr, s) => clerkLoop(sr, s) },
  listenerLoop: { duration: 2.5, loop: true, make: (sr, s) => listenerLoop(sr, s) },
  mannequinLoop: { duration: 2.4, loop: true, make: (sr, s) => mannequinLoop(sr, s) },
  footstep: { duration: 0.2, loop: false, make: (sr, s) => footstep(sr, s) },
  door: { duration: 1.1, loop: false, make: (sr, s) => doorOpen(sr, s) },
  paper: { duration: 0.7, loop: false, make: (sr, s) => paper(sr, s) },
  flicker: { duration: 0.7, loop: false, make: (sr, s) => flicker(sr, s) },
  stinger1: { duration: 1.4, loop: false, make: (sr, s) => stinger(sr, 1, s) },
  stinger2: { duration: 1.2, loop: false, make: (sr, s) => stinger(sr, 2, s) },
  stinger3: { duration: 2.2, loop: false, make: (sr, s) => stinger(sr, 3, s) },
  metalThud: { duration: 1.3, loop: false, make: (sr, s) => metalThud(sr, s) },
  shelfCreak: { duration: 1.8, loop: false, make: (sr, s) => shelfCreak(sr, s) },
  doorSlam: { duration: 1.8, loop: false, make: (sr, s) => doorSlam(sr, s) },
  ownerMumble: { duration: 1.6, loop: false, make: (sr, s) => ownerMumble(sr, s) },
  raviVoice: { duration: 1.4, loop: false, make: (sr, s) => raviVoice(sr, s) },
  radioVoice: { duration: 1.8, loop: false, make: (sr, s) => radioVoice(sr, s) },
  muffledHelp: { duration: 1.3, loop: false, make: (sr, s) => muffledHelp(sr, s) },
  lineDead: { duration: 0.9, loop: false, make: (sr, s) => lineDead(sr, s) },
  powerCut: { duration: 2.2, loop: false, make: (sr, s) => powerCut(sr, s) },
  shutterRoll: { duration: 3.2, loop: false, make: (sr, s) => shutterRoll(sr, s) },
  shutterClank: { duration: 1.6, loop: false, make: (sr, s) => shutterClank(sr, s) },
  drawerSlide: { duration: 0.8, loop: false, make: (sr, s) => drawerSlide(sr, s) },
  keyJingle: { duration: 1.1, loop: false, make: (sr, s) => keyJingle(sr, s) },
  doorCreak: { duration: 1.9, loop: false, make: (sr, s) => doorCreak(sr, s) },
  knock: { duration: 1.3, loop: false, make: (sr, s) => knock(sr, s) },
  keypadBeep: { duration: 0.14, loop: false, make: (sr) => keypadBeep(sr) },
  rollerDoor: { duration: 6.5, loop: false, make: (sr, s) => rollerDoor(sr, s) },
  breathHold: { duration: 1, loop: false, make: (sr, s) => breathHold(sr, s) },
  gasp: { duration: 0.9, loop: false, make: (sr, s) => gasp(sr, s) },
  raviScream: { duration: 1.7, loop: false, make: (sr, s) => raviScream(sr, s) },
  grab: { duration: 0.6, loop: false, make: (sr, s) => grab(sr, s) },
  crunch: { duration: 1.2, loop: false, make: (sr, s) => crunch(sr, s) },
  neckCrack: { duration: 0.6, loop: false, make: (sr, s) => neckCrack(sr, s) },
  drag: { duration: 2.4, loop: false, make: (sr, s) => drag(sr, s) },
  bodyFall: { duration: 1, loop: false, make: (sr, s) => bodyFall(sr, s) },
  screech: { duration: 1.5, loop: false, make: (sr, s) => screech(sr, s) },
  killClerk: { duration: 1.5, loop: false, make: (sr, s) => screech(sr, s) },
  killListener: { duration: 1.5, loop: false, make: (sr, s) => screech(sr, s + 1) },
  killMannequin: { duration: 1.5, loop: false, make: (sr, s) => screech(sr, s + 2) },
  endEscape: { duration: 6, loop: false, make: (sr) => ending(sr, "escape") },
  endAlone: { duration: 6, loop: false, make: (sr) => ending(sr, "alone") },
};
