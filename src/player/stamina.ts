/** Run stamina and held breath as pure state machines (no DOM, no Three), so they are testable in Node. */

export const RUN_SECONDS = 6; // seconds of running from full
export const RESUME_AT = 0.5; // exhausted until this fraction is back
export const REST_PER_RUN_SECOND = 1.5; // 1 s of running comes back per 1.5 s of not running

export class Stamina {
  /** 0..1 */
  value = 1;
  exhausted = false;

  /**
   * Advance by dt. `running` = Shift held and moving. Returns true when the player may run this frame
   * (never while exhausted). `changed` tells the caller when `exhausted` flipped.
   */
  update(dt: number, running: boolean): { canRun: boolean; changed: boolean } {
    const was = this.exhausted;
    if (running && !this.exhausted) this.value -= dt / RUN_SECONDS;
    else this.value += dt / (RUN_SECONDS * REST_PER_RUN_SECOND);
    this.value = Math.min(1, Math.max(0, this.value));
    if (this.value <= 0) this.exhausted = true;
    else if (this.exhausted && this.value >= RESUME_AT) this.exhausted = false;
    return { canRun: !this.exhausted, changed: was !== this.exhausted };
  }

  reset(): void {
    this.value = 1;
    this.exhausted = false;
  }
}

export const BREATH_RECOVER = 1.5; // seconds before breath can be held again

export interface BreathStep {
  started: boolean;
  /** Set on the frame the hold ended. */
  ended: { gasp: boolean } | null;
}

/** Hold Space while hidden: BREATH_MAX seconds at most, a gasp when held past GASP_AFTER or run out. */
export class Breath {
  holding = false;
  held = 0;
  private cooldown = 0;
  /** Space must be let go once after a hold before the next one starts. */
  private needRelease = false;

  constructor(
    private readonly max: number,
    private readonly gaspAfter: number,
  ) {}

  /** 1..0 while holding, null otherwise. */
  get left(): number | null {
    return this.holding ? Math.max(0, 1 - this.held / this.max) : null;
  }

  update(dt: number, wantHold: boolean, hidden: boolean): BreathStep {
    const step: BreathStep = { started: false, ended: null };
    if (!wantHold) this.needRelease = false;
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);

    if (this.holding) {
      this.held += dt;
      const ranOut = this.held >= this.max;
      if (!wantHold || !hidden || ranOut) {
        this.holding = false;
        this.cooldown = BREATH_RECOVER;
        this.needRelease = wantHold;
        step.ended = { gasp: hidden && (this.held > this.gaspAfter || ranOut) };
        this.held = 0;
      }
    } else if (wantHold && hidden && this.cooldown <= 0 && !this.needRelease) {
      this.holding = true;
      this.held = 0;
      step.started = true;
    }
    return step;
  }

  reset(): void {
    this.holding = false;
    this.held = 0;
    this.cooldown = 0;
    this.needRelease = false;
  }
}
