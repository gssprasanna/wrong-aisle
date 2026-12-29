/**
 * Sound effects for the world, the ghosts and the kill scenes. Pure functions, same seed -> same samples.
 */
import {
  TAU, bandpass, burst, expDecay, fadeEnds, frames, highpass, lowpass, mixIn, mulberry32, noise, normalize, ping, render, resonate, sin,
} from "./dsp";

// ---------------------------------------------------------------- world

/** Power cut: a relay clack, a deep thunk, then the hum of the building spinning down. */
export function powerCut(sr: number, seed = 1): Float32Array {
  const r = mulberry32(200 + seed);
  const dur = 2.2;
  const out = new Float32Array(frames(dur, sr));
  mixIn(out, burst(sr, r, 0.05, 0.006, 6000), 0, sr, 1.2);
  mixIn(out, render(1.2, sr, (t) => sin(78 - 40 * Math.min(1, t / 0.4), t) * expDecay(t, 0.22) * 1.6), 0.03, sr);
  mixIn(out, burst(sr, r, 0.5, 0.12, 400), 0.03, sr, 1.3);
  // Spin-down: a mains hum sliding down and fading.
  let ph = 0;
  mixIn(
    out,
    render(1.8, sr, (t) => {
      ph += (TAU * (110 * Math.exp(-1.6 * t) + 12)) / sr;
      return (Math.sin(ph) + 0.5 * Math.sin(2 * ph)) * expDecay(t, 0.7) * 0.5;
    }),
    0.2,
    sr,
  );
  return normalize(fadeEnds(out, sr, 15));
}

/** A metal shutter rolling down: ratcheting slats over a rumble. 3.2 s. */
export function shutterRoll(sr: number, seed = 1): Float32Array {
  const r = mulberry32(210 + seed);
  const dur = 3.2;
  const n = frames(dur, sr);
  const rumble = lowpass(noise(n, r), 300, sr);
  const scrape = bandpass(noise(n, r), 1200, 5000, sr);
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const slat = Math.max(0, Math.sin(TAU * 16 * t)) ** 6; // one clatter per slat
        const env = Math.min(1, t / 0.2) * Math.min(1, (dur - t) / 0.3);
        return env * (rumble[i] * 2.2 + scrape[i] * (0.15 + 0.7 * slat));
      }),
      sr,
      20,
    ),
  );
}

/** The shutter hits the floor and locks: a big metal clank with a ringing tail. */
export function shutterClank(sr: number, seed = 1): Float32Array {
  const r = mulberry32(220 + seed);
  const dur = 1.6;
  const out = new Float32Array(frames(dur, sr));
  mixIn(out, burst(sr, r, 0.3, 0.03, 5000), 0, sr, 1.5);
  for (const f of [180, 270, 420, 610, 940]) mixIn(out, ping(sr, f * (0.97 + r() * 0.06), 1.5, 0.35 + r() * 0.2), 0, sr, 0.5);
  mixIn(out, render(0.4, sr, (t) => sin(60, t) * expDecay(t, 0.1)), 0, sr, 1.3);
  mixIn(out, burst(sr, r, 0.1, 0.012, 3000), 0.25, sr, 0.9); // the lock
  return normalize(fadeEnds(out, sr, 8));
}

/** A wooden drawer sliding out, with a soft stop. */
export function drawerSlide(sr: number, seed = 1): Float32Array {
  const r = mulberry32(230 + seed);
  const dur = 0.8;
  const n = frames(dur, sr);
  const scrape = bandpass(noise(n, r), 250, 1800, sr);
  const out = render(dur, sr, (t, i) => scrape[i] * Math.sin((Math.PI * Math.min(1, t / 0.55))) * (t < 0.55 ? 1 : 0) * (0.6 + 0.4 * Math.sin(TAU * 23 * t)));
  mixIn(out, render(0.2, sr, (t) => sin(95, t) * expDecay(t, 0.05)), 0.55, sr, 0.9);
  return normalize(fadeEnds(out, sr, 8));
}

/** A ring of keys picked up: bright pings at random times. */
export function keyJingle(sr: number, seed = 1): Float32Array {
  const r = mulberry32(240 + seed);
  const out = new Float32Array(frames(1.1, sr));
  for (let k = 0; k < 9; k++) mixIn(out, ping(sr, 2600 + r() * 3200, 0.4, 0.05 + r() * 0.06), r() * 0.45, sr, 0.4 + r() * 0.6);
  return normalize(fadeEnds(out, sr, 6));
}

/** A door opening on dry hinges: a long stick-slip groan that rises and falls. */
export function doorCreak(sr: number, seed = 1): Float32Array {
  const r = mulberry32(250 + seed);
  const dur = 1.9;
  const n = frames(dur, sr);
  const jitter = lowpass(noise(n, r), 14, sr);
  const stick = lowpass(noise(n, r), 30, sr);
  let m = 1e-6;
  for (const v of stick) m = Math.max(m, Math.abs(v));
  let ph = 0;
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const u = t / dur;
        const f = (260 + 200 * Math.sin(Math.PI * u) ** 2) * (1 + 6 * jitter[i]);
        ph += (TAU * f) / sr;
        let s = 0;
        for (let k = 1; k <= 6; k++) s += Math.sin(k * ph) / k;
        const am = 0.3 + 0.7 * Math.max(0, stick[i] / m + 0.35);
        return s * am * Math.sin(Math.PI * u) ** 1.3;
      }),
      sr,
      25,
    ),
  );
}

/** Three knocks on wood from the other side. */
export function knock(sr: number, seed = 1): Float32Array {
  const r = mulberry32(260 + seed);
  const out = new Float32Array(frames(1.3, sr));
  [0, 0.34, 0.62].forEach((at, k) => {
    mixIn(out, render(0.25, sr, (t) => sin(150 - 40 * Math.min(1, t / 0.05), t) * expDecay(t, 0.05)), at, sr, 1);
    mixIn(out, burst(sr, r, 0.05, 0.006, 2500), at, sr, 0.9 - k * 0.1);
  });
  return normalize(fadeEnds(out, sr, 4));
}

/** One keypad key: a short, flat electronic beep. */
export function keypadBeep(sr: number): Float32Array {
  return normalize(fadeEnds(render(0.14, sr, (t) => (sin(1800, t) + 0.3 * sin(3600, t)) * Math.min(1, (0.14 - t) / 0.02)), sr, 3));
}

/** Roller door rising: chain, motor whine, slat clatter, getting louder. Loud on purpose. 6.5 s. */
export function rollerDoor(sr: number, seed = 1): Float32Array {
  const r = mulberry32(270 + seed);
  const dur = 6.5;
  const n = frames(dur, sr);
  const rumble = lowpass(noise(n, r), 220, sr);
  const clatter = bandpass(noise(n, r), 900, 6000, sr);
  let ph = 0;
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const swell = Math.min(1, t / 1.2) * Math.min(1, (dur - t) / 0.8);
        const slat = Math.max(0, Math.sin(TAU * 9 * t)) ** 4;
        ph += (TAU * (140 + 70 * (t / dur))) / sr;
        const motor = Math.tanh(2 * Math.sin(ph)) * 0.35;
        return swell * (rumble[i] * 2.6 + clatter[i] * (0.2 + 0.8 * slat) + motor);
      }),
      sr,
      30,
    ),
  );
}

// ---------------------------------------------------------------- ghost loops

/** The Night Clerk: dragging shuffle and jangling keys. Loops (3.2 s), silent at the seam. */
export function clerkLoop(sr: number, seed = 1): Float32Array {
  const r = mulberry32(300 + seed);
  const out = new Float32Array(frames(3.2, sr));
  for (let k = 0; k < 4; k++) {
    // Each step is a scrape then a soft thump.
    const at = 0.1 + k * 0.8;
    mixIn(out, bandpass(burst(sr, r, 0.35, 0.09, 2500), 150, 2500, sr), at, sr, 1);
    mixIn(out, render(0.15, sr, (t) => sin(70, t) * expDecay(t, 0.04)), at + 0.28, sr, 0.8);
  }
  for (const at of [0.35, 1.15, 1.95, 2.75]) for (let j = 0; j < 4; j++) mixIn(out, ping(sr, 3000 + r() * 3000, 0.3, 0.05), at + j * 0.05 + r() * 0.04, sr, 0.35);
  return normalize(out);
}

/** The Listener: wet clicking, like a tongue in a throat. Loops (2.5 s). */
export function listenerLoop(sr: number, seed = 1): Float32Array {
  const r = mulberry32(310 + seed);
  const out = new Float32Array(frames(2.5, sr));
  let at = 0.1;
  while (at < 2.2) {
    const click = resonate(burst(sr, r, 0.03, 0.004, 5000), 700 + r() * 900, 7, sr);
    mixIn(out, click, at, sr, 3 + r() * 2);
    mixIn(out, burst(sr, r, 0.12, 0.03, 1800), at + 0.01, sr, 0.35); // wet smear
    at += 0.12 + r() * (r() < 0.3 ? 0.5 : 0.15);
  }
  return normalize(out);
}

/** The Mannequin: plastic joints creaking and a hollow knock. Loops (2.4 s). */
export function mannequinLoop(sr: number, seed = 1): Float32Array {
  const r = mulberry32(320 + seed);
  const dur = 2.4;
  const n = frames(dur, sr);
  const jitter = lowpass(noise(n, r), 40, sr);
  let ph = 0;
  const out = render(dur, sr, (t, i) => {
    // Two squeaks per loop, each a swell with a wobbling pitch.
    let env = 0;
    for (const c of [0.5, 1.5]) env = Math.max(env, Math.exp(-(((t - c) / 0.22) ** 2)));
    ph += (TAU * (1100 + 500 * Math.sin(TAU * 1.3 * t) + 1800 * jitter[i])) / sr;
    return env * (Math.sin(ph) + 0.4 * Math.sin(2.01 * ph)) * 0.6;
  });
  for (const at of [0.1, 1.05, 1.9]) {
    mixIn(out, render(0.2, sr, (t) => sin(220, t) * expDecay(t, 0.03)), at, sr, 0.8);
    mixIn(out, burst(sr, r, 0.04, 0.005, 3500), at, sr, 0.7);
  }
  return normalize(out);
}

// ---------------------------------------------------------------- kill scenes (W-B plays these through `sfx`)

/** A hand grabbing: cloth rustle and a flat smack. */
export function grab(sr: number, seed = 1): Float32Array {
  const r = mulberry32(400 + seed);
  const out = new Float32Array(frames(0.6, sr));
  mixIn(out, bandpass(burst(sr, r, 0.3, 0.08, 4000), 300, 3500, sr), 0, sr, 1.1);
  mixIn(out, burst(sr, r, 0.08, 0.012, 1400), 0.02, sr, 1.4);
  mixIn(out, render(0.2, sr, (t) => sin(110, t) * expDecay(t, 0.04)), 0.02, sr, 0.8);
  return normalize(fadeEnds(out, sr, 6));
}

/** A jaw closing on bone: wet crunch bursts and a low pop. */
export function crunch(sr: number, seed = 1): Float32Array {
  const r = mulberry32(410 + seed);
  const out = new Float32Array(frames(1.2, sr));
  for (let k = 0; k < 7; k++) mixIn(out, burst(sr, r, 0.07, 0.01 + r() * 0.01, 1500 + r() * 2500), k * 0.07 + r() * 0.03, sr, 1.2 - k * 0.1);
  mixIn(out, render(0.4, sr, (t) => sin(65, t) * expDecay(t, 0.1)), 0, sr, 1.2);
  mixIn(out, lowpass(burst(sr, r, 0.7, 0.2, 500), 400, sr), 0.2, sr, 0.7); // squelch
  return normalize(fadeEnds(out, sr, 6));
}

/** A neck snapping: one sharp crack and a hollow pop. */
export function neckCrack(sr: number, seed = 1): Float32Array {
  const r = mulberry32(420 + seed);
  const out = new Float32Array(frames(0.6, sr));
  mixIn(out, burst(sr, r, 0.06, 0.004, 6500), 0, sr, 1.6);
  mixIn(out, resonate(burst(sr, r, 0.1, 0.01, 3000), 1100, 6, sr), 0.005, sr, 2);
  mixIn(out, render(0.3, sr, (t) => sin(95, t) * expDecay(t, 0.05)), 0.01, sr, 0.9);
  return normalize(fadeEnds(out, sr, 4));
}

/** Being dragged over a floor: cloth and skin scraping, a slow rumble, a thump now and then. 2.4 s. */
export function drag(sr: number, seed = 1): Float32Array {
  const r = mulberry32(430 + seed);
  const dur = 2.4;
  const n = frames(dur, sr);
  const scrape = bandpass(noise(n, r), 120, 2200, sr);
  const out = render(dur, sr, (t, i) => scrape[i] * (0.5 + 0.5 * Math.sin(TAU * 2.5 * t) ** 2) * Math.min(1, t / 0.15) * Math.min(1, (dur - t) / 0.5) * 1.6);
  for (const at of [0.3, 0.9, 1.5]) mixIn(out, render(0.15, sr, (t) => sin(60, t) * expDecay(t, 0.04)), at, sr, 0.6);
  return normalize(fadeEnds(out, sr, 10));
}

/** A body hitting the floor: heavy thump with a second, smaller bounce. */
export function bodyFall(sr: number, seed = 1): Float32Array {
  const r = mulberry32(440 + seed);
  const out = new Float32Array(frames(1, sr));
  mixIn(out, render(0.5, sr, (t) => sin(70 - 35 * Math.min(1, t / 0.15), t) * expDecay(t, 0.11) * 1.6), 0, sr);
  mixIn(out, burst(sr, r, 0.2, 0.03, 900), 0, sr, 1.1);
  mixIn(out, render(0.3, sr, (t) => sin(60, t) * expDecay(t, 0.07)), 0.28, sr, 0.5);
  return normalize(fadeEnds(out, sr, 5));
}

/** A shriek: harsh frequency-modulated scream, rising then breaking. */
export function screech(sr: number, seed = 1): Float32Array {
  const r = mulberry32(450 + seed);
  const dur = 1.5;
  const hiss = highpass(noise(frames(dur, sr), r), 2500, sr);
  let ph = 0;
  let mod = 0;
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        mod += (TAU * 83) / sr;
        ph += (TAU * (1400 + 1100 * Math.min(1, t / 0.4) - 500 * Math.max(0, (t - 1) / 0.5) + 350 * Math.sin(mod))) / sr;
        const env = Math.min(1, t / 0.02) * (t < 1 ? 1 : expDecay(t - 1, 0.15));
        return Math.tanh(2 * env * (Math.sin(ph) + 0.5 * Math.sin(2.02 * ph) + hiss[i] * 0.5));
      }),
      sr,
      12,
    ),
  );
}
