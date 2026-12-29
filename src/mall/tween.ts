/** Tiny timed animations driven by update(dt). Each resolves its promise when it ends. */
interface Job {
  t: number;
  dur: number;
  fn: (k: number) => void;
  done: () => void;
}

export const easeInOut = (k: number) => k * k * (3 - 2 * k);
export const easeIn = (k: number) => k * k;

export class Tweens {
  private jobs: Job[] = [];

  /** Call fn(k) with k going 0..1 over `dur` seconds. */
  run(dur: number, fn: (k: number) => void): Promise<void> {
    return new Promise((resolve) => {
      fn(0);
      this.jobs.push({ t: 0, dur, fn, done: resolve });
    });
  }

  update(dt: number): void {
    for (const j of [...this.jobs]) {
      j.t += dt;
      const k = Math.min(1, j.t / j.dur);
      j.fn(k);
      if (k >= 1) {
        this.jobs.splice(this.jobs.indexOf(j), 1);
        j.done();
      }
    }
  }
}
