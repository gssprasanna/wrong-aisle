import { describe, expect, it } from "vitest";
import { PEAK, SOUNDS, type SoundKind } from "../src/audio/synth";

const SR = 22050; // low rate keeps the test fast; the maths does not depend on it
const kinds = Object.keys(SOUNDS) as SoundKind[];

/** Root mean square of the step between neighbouring samples. */
function rmsStep(b: Float32Array): number {
  let s = 0;
  for (let i = 1; i < b.length; i++) s += (b[i] - b[i - 1]) ** 2;
  return Math.sqrt(s / (b.length - 1));
}

describe("synth buffers", () => {
  for (const kind of kinds) {
    const def = SOUNDS[kind];
    it(`${kind}: length, finite, peak <= ${PEAK}, not silent`, () => {
      const b = def.make(SR, 1);
      expect(b.length).toBe(Math.round(def.duration * SR));
      let peak = 0;
      for (const v of b) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak).toBeLessThanOrEqual(PEAK + 1e-6);
      expect(peak).toBeGreaterThan(0.5);
    });

    it(`${kind}: same seed gives the same samples`, () => {
      expect(Array.from(def.make(SR, 7))).toEqual(Array.from(def.make(SR, 7)));
    });

    if (def.loop) {
      it(`${kind}: loop seam has no click`, () => {
        const b = def.make(SR, 1);
        const seam = Math.abs(b[0] - b[b.length - 1]);
        expect(seam).toBeLessThanOrEqual(4 * rmsStep(b) + 1e-4);
      });
    } else {
      it(`${kind}: starts and ends near silence`, () => {
        const b = def.make(SR, 1);
        expect(Math.abs(b[0])).toBeLessThan(0.05);
        expect(Math.abs(b[b.length - 1])).toBeLessThan(0.05);
      });
    }
  }

  it("different seeds give different footsteps", () => {
    const a = SOUNDS.footstep.make(SR, 0);
    const b = SOUNDS.footstep.make(SR, 1);
    expect(Array.from(a)).not.toEqual(Array.from(b));
  });
});
