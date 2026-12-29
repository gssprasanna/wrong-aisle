import type { DeathCause, EndingId, GameSettings } from "../game/contracts";
import type { HideKind } from "../mall/layout";
import type { EventBus } from "../game/events";

/** What the UI needs from the game. The integrator implements this on Game. */
export interface UiHost {
  isDebug: boolean;
  /** Request pointer lock / start playing. Called from a click. */
  lock(): void;
  setRunning(on: boolean): void;
  /** Called with true when pointer lock is gained, false when lost. */
  onLockChange(fn: (locked: boolean) => void): void;
  applySettings(s: GameSettings): void;
  bus: EventBus;
  /** Called inside the Start click, e.g. to unlock audio. */
  onStart?(): void | Promise<void>;
}

export interface GameUI {
  /** Interact prompt such as "[E] Open drawer"; null hides it. */
  setPrompt(text: string | null): void;
  /** Spoken line shown at the bottom for `seconds`. `who` is shown before it (e.g. "Ravi"). */
  caption(text: string, seconds: number, who?: string): void;
  /** Paper overlay (a note or a drawer's junk). */
  showNote(title: string, body: string): void;
  showEnding(id: EndingId): void;
  /** The game-over screen after a ghost caught the player. */
  showGameOver(cause: DeathCause): void;
  /** Ghost name at the top of the screen while it is seen (e.g. "THE LISTENER"); null hides it. */
  setGhostLabel(text: string | null): void;
  /** Screen frame while hidden (slats, curtain, dark edges); null when not hidden. */
  setHidden(kind: HideKind | null): void;
  /** Breath left while holding it, 1..0 (the view closes in as it runs out); null when breathing normally. */
  setBreath(left: number | null): void;
  /** Show the "Skip" button (Enter or a click runs `onSkip`); null hides it. */
  setSkip(onSkip: (() => void) | null): void;
  /** Fade the screen to black (true) or back to clear (false). */
  fade(toBlack: boolean, ms: number): Promise<void>;
}
