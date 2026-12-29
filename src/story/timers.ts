/**
 * Story time. It only moves when tick() is called, and Game calls the story's tick while the game runs,
 * so a pause, a note or a kill scene freezes every wait. Pure (no DOM), so it is testable in Node.
 */
export class StoryClock {
  private now = 0;
  private waits: { at: number; done: () => void }[] = [];

  get time(): number {
    return this.now;
  }

  tick(dt: number): void {
    this.now += dt;
    const due = this.waits.filter((w) => w.at <= this.now);
    if (due.length === 0) return;
    this.waits = this.waits.filter((w) => w.at > this.now);
    for (const w of due) w.done();
  }

  /** Resolves after `seconds` of story time. */
  wait(seconds: number): Promise<void> {
    return new Promise((done) => this.waits.push({ at: this.now + seconds, done }));
  }
}
