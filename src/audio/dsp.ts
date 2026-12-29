/**
 * Small pure DSP helpers shared by the synth files. Plain Float32Arrays, no AudioContext,
 * so every sound can be built and tested in Node. Same seed -> same samples.
 */

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TAU = Math.PI * 2;
export const PEAK = 0.9;

/** Scale so the loudest sample is exactly PEAK. */
export function normalize(buf: Float32Array, peak = PEAK): Float32Array {
  let m = 0;
  for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
  if (m > 0) {
    const g = peak / m;
    for (let i = 0; i < buf.length; i++) buf[i] *= g;
  }
  return buf;
}

export function frames(dur: number, sr: number): number {
  return Math.round(dur * sr);
}

/** Fill a buffer from f(t seconds, sample index). t spans [0, dur) so tones can loop exactly. */
export function render(dur: number, sr: number, f: (t: number, i: number) => number): Float32Array {
  const n = frames(dur, sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = f((i * dur) / n, i);
  return out;
}

export function noise(n: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1;
  return out;
}

export function lowpass(b: Float32Array, fc: number, sr: number): Float32Array {
  const a = 1 - Math.exp((-TAU * fc) / sr);
  let y = 0;
  for (let i = 0; i < b.length; i++) {
    y += a * (b[i] - y);
    b[i] = y;
  }
  return b;
}

export function highpass(b: Float32Array, fc: number, sr: number): Float32Array {
  const low = lowpass(Float32Array.from(b), fc, sr);
  for (let i = 0; i < b.length; i++) b[i] -= low[i];
  return b;
}

export function bandpass(b: Float32Array, lo: number, hi: number, sr: number): Float32Array {
  return lowpass(highpass(b, lo, sr), hi, sr);
}

/** Two-pole resonator (a formant): a narrow band around `fc`. Returns a new array. */
export function resonate(x: Float32Array, fc: number, q: number, sr: number): Float32Array {
  const w = (TAU * fc) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const out = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = b0 * (x[i] - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/** Short fade at both ends so one-shots never click. */
export function fadeEnds(b: Float32Array, sr: number, ms = 4): Float32Array {
  const k = Math.min(Math.floor((ms / 1000) * sr), b.length >> 1);
  for (let i = 0; i < k; i++) {
    const g = i / k;
    b[i] *= g;
    b[b.length - 1 - i] *= g;
  }
  return b;
}

/**
 * Make noise-like material loop: render `fade` extra samples and equal-power crossfade the
 * tail into the head. The sample after the last one is then the sample the render continued with.
 */
export function loopNoise(sr: number, dur: number, fadeSec: number, gen: (n: number) => Float32Array): Float32Array {
  const n = frames(dur, sr);
  const f = frames(fadeSec, sr);
  const x = gen(n + f);
  const out = x.slice(0, n);
  for (let i = 0; i < f; i++) {
    const p = (i / f) * (Math.PI / 2);
    out[i] = x[i] * Math.sin(p) + x[n + i] * Math.cos(p);
  }
  return out;
}

/** Add `src` into `dst` starting at `at` seconds. */
export function mixIn(dst: Float32Array, src: Float32Array, at: number, sr: number, gain = 1): void {
  const o = Math.round(at * sr);
  for (let i = 0; i < src.length && o + i < dst.length; i++) dst[o + i] += src[i] * gain;
}

export const expDecay = (t: number, tau: number) => Math.exp(-t / tau);
export const sin = (f: number, t: number, ph = 0) => Math.sin(TAU * f * t + ph);

/** A short decaying noise burst (a click, a tap, a scrape grain). `lp` is the lowpass cutoff in Hz. */
export function burst(sr: number, rng: Rng, dur: number, tau: number, lp = 4000): Float32Array {
  const x = lowpass(noise(frames(dur, sr), rng), lp, sr);
  for (let i = 0; i < x.length; i++) x[i] *= expDecay(i / sr, tau);
  return x;
}

/** A decaying sine ping with optional inharmonic partial, for metal and glass. */
export function ping(sr: number, f: number, dur: number, tau: number): Float32Array {
  return render(dur, sr, (t) => Math.min(1, t / 0.0015) * expDecay(t, tau) * (sin(f, t) + 0.5 * sin(f * 2.76, t) + 0.25 * sin(f * 5.4, t)));
}
