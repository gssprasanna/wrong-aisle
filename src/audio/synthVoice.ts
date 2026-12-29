/**
 * Voices and body sounds: mumbled speech (no words, only the feel of them), radio voice,
 * breathing, heartbeat, gasp, scream. Pure functions, same seed -> same samples.
 */
import {
  TAU, bandpass, expDecay, fadeEnds, frames, highpass, lowpass, noise, normalize, render, resonate, sin, mulberry32,
} from "./dsp";

/** Formant pairs (Hz) for a few vowels: a, e, i, o, u-ish. */
const VOWELS: readonly (readonly [number, number, number])[] = [
  [730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410], [300, 870, 2240],
];

interface VoiceOpts {
  f0: number;
  dur: number;
  syllables: number;
  /** 0..1 how much of the source is breath noise (a scared voice is breathy). */
  breath?: number;
  /** Multiplies the formant frequencies (a smaller person has higher formants). */
  formantK?: number;
}

/** A sawtooth glottal source with vibrato, shaped into syllables by vowel formants. */
function voice(sr: number, seed: number, o: VoiceOpts): Float32Array {
  const r = mulberry32(seed);
  const n = frames(o.dur, sr);
  const out = new Float32Array(n);
  const segLen = Math.floor(n / o.syllables);
  let phase = 0;
  for (let s = 0; s < o.syllables; s++) {
    const start = s * segLen;
    const len = s === o.syllables - 1 ? n - start : segLen;
    const src = new Float32Array(len);
    // Pitch falls a little over the phrase and wanders per syllable, like speech.
    const pitch = o.f0 * (1.08 - 0.2 * (s / o.syllables) + (r() - 0.5) * 0.1);
    for (let i = 0; i < len; i++) {
      const t = (start + i) / sr;
      phase += (pitch * (1 + 0.012 * Math.sin(TAU * 5 * t))) / sr;
      const saw = (phase % 1) * 2 - 1;
      src[i] = saw * (1 - (o.breath ?? 0.15)) + (r() * 2 - 1) * (o.breath ?? 0.15) * 1.4;
    }
    const v = VOWELS[Math.floor(r() * VOWELS.length)];
    const k = o.formantK ?? 1;
    const f1 = resonate(src, v[0] * k, 6, sr);
    const f2 = resonate(src, v[1] * k, 8, sr);
    const f3 = resonate(src, v[2] * k, 10, sr);
    // Each syllable swells and ends before the next, with a small gap.
    const on = 0.78 + r() * 0.12;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = u < on ? Math.sin((Math.PI * u) / on) ** 1.2 : 0;
      out[start + i] += env * (f1[i] * 1.2 + f2[i] * 0.8 + f3[i] * 0.35);
    }
  }
  return out;
}

/** Mr. Anand: a calm, low, tired voice. */
export function ownerMumble(sr: number, seed = 1): Float32Array {
  return normalize(fadeEnds(voice(sr, 40 + seed, { f0: 100, dur: 1.6, syllables: 7, breath: 0.1 }), sr, 20));
}

/** Ravi in person: higher, shaky, breathy. */
export function raviVoice(sr: number, seed = 1): Float32Array {
  return normalize(fadeEnds(voice(sr, 50 + seed, { f0: 150, dur: 1.4, syllables: 6, breath: 0.4, formantK: 1.05 }), sr, 20));
}

/** Ravi on the phone: the same voice squeezed through a bad line, with crackle and dropouts. */
export function radioVoice(sr: number, seed = 1): Float32Array {
  const r = mulberry32(60 + seed);
  const v = voice(sr, 60 + seed, { f0: 135, dur: 1.8, syllables: 8, breath: 0.35, formantK: 1.02 });
  bandpass(v, 420, 2800, sr);
  const n = v.length;
  // Dropouts: a slow random gate, plus crackle pops.
  const gate = new Float32Array(n);
  let pos = 0;
  let on = 1;
  while (pos < n) {
    const len = Math.round((on ? 0.15 + r() * 0.4 : 0.02 + r() * 0.05) * sr);
    gate.fill(on, pos, Math.min(n, pos + len));
    pos += len;
    on = on ? (r() < 0.8 ? 0 : 1) : 1;
  }
  lowpass(gate, 300, sr);
  const hiss = highpass(noise(n, r), 2500, sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const pop = r() < 0.0015 ? (r() * 2 - 1) * 2.5 : 0;
    out[i] = Math.tanh(2.2 * v[i] * (0.4 + 0.6 * gate[i])) + hiss[i] * 0.07 + pop * 0.3;
  }
  return normalize(fadeEnds(out, sr, 20));
}

/** "Help..." from behind a closed door: two heavy syllables, low-passed. */
export function muffledHelp(sr: number, seed = 1): Float32Array {
  const v = voice(sr, 70 + seed, { f0: 130, dur: 1.3, syllables: 2, breath: 0.3 });
  lowpass(v, 520, sr);
  lowpass(v, 520, sr);
  return normalize(fadeEnds(v, sr, 30));
}

/** The phone line dying: a click, then a falling tone and static. */
export function lineDead(sr: number, seed = 1): Float32Array {
  const r = mulberry32(80 + seed);
  const dur = 0.9;
  const hiss = highpass(noise(frames(dur, sr), r), 1800, sr);
  let ph = 0;
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        ph += (TAU * (900 * Math.exp(-3.2 * t) + 60)) / sr;
        return Math.min(1, t / 0.002) * (Math.sin(ph) * expDecay(t, 0.25) * 0.8 + hiss[i] * expDecay(t, 0.18) * 0.8);
      }),
      sr,
      10,
    ),
  );
}

/** Ravi screams as something takes him: a high, cracked voice with a rough edge, cut off. */
export function raviScream(sr: number, seed = 1): Float32Array {
  const r = mulberry32(90 + seed);
  const dur = 1.7;
  const n = frames(dur, sr);
  const grit = noise(n, r);
  const src = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = (520 + 380 * Math.min(1, t / 0.25) - 120 * Math.max(0, (t - 1.1) / 0.6)) * (1 + 0.03 * Math.sin(TAU * 7 * t) + 0.04 * grit[i]);
    ph += f / sr;
    src[i] = (ph % 1) * 2 - 1;
  }
  const a = resonate(src, 900, 5, sr);
  const b = resonate(src, 1500, 6, sr);
  const c = resonate(src, 2800, 8, sr);
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const env = Math.min(1, t / 0.03) * (t < 1.1 ? 1 : expDecay(t - 1.1, 0.15));
        return Math.tanh(2.2 * env * (a[i] + b[i] * 0.8 + c[i] * 0.4 + grit[i] * 0.03));
      }),
      sr,
      15,
    ),
  );
}

/** A sharp breath in through the teeth after holding too long. */
export function gasp(sr: number, seed = 1): Float32Array {
  const r = mulberry32(100 + seed);
  const dur = 0.9;
  const air = bandpass(noise(frames(dur, sr), r), 700, 4200, sr);
  const voiced = new Float32Array(frames(dur, sr));
  let ph = 0;
  for (let i = 0; i < voiced.length; i++) {
    ph += (180 + 90 * (i / voiced.length)) / sr;
    voiced[i] = (ph % 1) * 2 - 1;
  }
  const v = resonate(voiced, 800, 6, sr);
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const env = Math.min(1, t / 0.04) * Math.min(1, (dur - t) / 0.4) * (0.5 + 0.5 * Math.min(1, t / 0.35));
        return env * (air[i] * 2 + v[i] * 0.5);
      }),
      sr,
      20,
    ),
  );
}

/** Starting to hold your breath: a short inhale, then a heavy muffled thump of pressure. */
export function breathHold(sr: number, seed = 1): Float32Array {
  const r = mulberry32(110 + seed);
  const dur = 1.0;
  const air = bandpass(noise(frames(dur, sr), r), 500, 2600, sr);
  return normalize(
    fadeEnds(
      render(dur, sr, (t, i) => {
        const inhale = Math.sin((Math.PI * Math.min(1, t / 0.5))) * (t < 0.5 ? 1 : 0);
        const thump = sin(48, t) * expDecay(Math.max(0, t - 0.5), 0.18) * (t > 0.5 ? 1 : 0);
        return air[i] * inhale * 1.5 + thump * 1.2;
      }),
      sr,
      15,
    ),
  );
}

/** Heavy breathing out of breath. Loops: two breaths, silent at the seam. 2.4 s. */
export function pant(sr: number, seed = 1): Float32Array {
  const r = mulberry32(120 + seed);
  const dur = 2.4;
  const air = bandpass(noise(frames(dur, sr), r), 600, 3800, sr);
  return normalize(
    render(dur, sr, (t, i) => {
      // Four puffs (in, out, in, out) per loop.
      let env = 0;
      for (const c of [0.3, 0.75, 1.5, 1.95]) env = Math.max(env, Math.exp(-(((t - c) / 0.17) ** 2)));
      return env * air[i] * (1 + 0.3 * Math.sin(TAU * 3 * t));
    }),
  );
}

/** Heartbeat, lub-dub. Loops (0.75 s, about 80 per minute); silent at the seam. */
export function heartbeat(sr: number): Float32Array {
  const dur = 0.75;
  return normalize(
    render(dur, sr, (t) => {
      const beat = (at: number, f: number, k: number) => {
        const u = t - at;
        return u < 0 ? 0 : Math.min(1, u / 0.004) * expDecay(u, 0.05) * sin(f, u) * k;
      };
      return beat(0.02, 52, 1) + beat(0.24, 44, 0.75);
    }),
  );
}
