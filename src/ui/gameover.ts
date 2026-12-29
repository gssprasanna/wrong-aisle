import type { DeathCause } from "../game/contracts";

export interface GameOverText {
  /** The cause, in the big line. */
  line: string;
  /** One sentence of advice for the next try, under it. */
  hint: string;
}

/** Text of the SHIFT OVER screen, one per ghost (design: docs/escape-design.md). */
export const GAMEOVER_TEXT: Record<DeathCause, GameOverText> = {
  clerk: {
    line: "The Night Clerk took you.",
    hint: "It sees a lit torch from far away and hears you run. Stay off its aisles when you can.",
  },
  listener: {
    line: "The Listener found you.",
    hint: "It cannot see. It follows noise. Walk, close fewer doors, hold your breath when it is near.",
  },
  mannequin: {
    line: "The Mannequin got you.",
    hint: "It only moves when you are not looking at it. Keep it in view and back away.",
  },
};
