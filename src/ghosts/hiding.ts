import type { Game } from "../game/Game";
import { HIDE_SPOTS, type HideSpotSpec } from "../mall/layout";
import type { GameUI } from "../ui/types";

const NEAR_ENTER = 1.4; // metres from the spot's `enter` point at which E works
const REACH = 1.6; // crosshair reach, metres

/** Hide spots: E near one moves the camera inside, E again leaves. Only from the hunt phase on. */
export class HideSystem {
  /** Set by the phase event (hunt and later), or by a dev flag. */
  allowed = false;
  private locked = false;

  constructor(
    private readonly game: Game,
    private readonly ui: GameUI,
    /** Called just before the player disappears, so a ghost that is looking can notice. */
    private readonly beforeEnter: (spot: HideSpotSpec) => void,
  ) {
    for (const spot of HIDE_SPOTS) {
      game.interactions.add({
        object: game.world.hideSpotObject(spot.id),
        prompt: () => (this.canHide(spot) ? "[E] Hide" : null),
        use: () => this.enter(spot),
        maxDist: REACH,
      });
    }
  }

  /** The kill scene takes over: no more hiding or leaving. */
  lock(): void {
    this.locked = true;
    this.game.interactions.setOverride(null);
  }

  private canHide(spot: HideSpotSpec): boolean {
    const p = this.game.player;
    if (!this.allowed || this.locked || p.hiddenIn || p.controlsLocked) return false;
    const f = p.feet;
    return Math.hypot(f.x - spot.enter.x, f.z - spot.enter.z) <= NEAR_ENTER;
  }

  private enter(spot: HideSpotSpec): void {
    if (!this.canHide(spot)) return;
    this.beforeEnter(spot);
    this.game.player.enterHide(spot);
    this.ui.setHidden(spot.kind);
    this.game.interactions.setOverride({ prompt: "[E] Leave   [Space] Hold breath", use: () => this.leave() });
    this.game.bus.emit("hide:enter", { id: spot.id });
  }

  leave(): void {
    if (this.locked) return;
    const id = this.game.player.exitHide();
    if (!id) return;
    this.ui.setHidden(null);
    this.ui.setBreath(null);
    this.game.interactions.setOverride(null);
    this.game.bus.emit("hide:exit", { id });
  }
}
