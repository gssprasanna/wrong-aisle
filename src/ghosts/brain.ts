/**
 * Ghost state machines. Pure: the system feeds in what the ghost senses each frame and moves the
 * ghost toward `target` at `speed`. Nothing here knows about Three, paths or the DOM.
 */
import type { GhostKind } from "../mall/layout";
import type { P2 } from "./perception";

export const CATCH_DISTANCE = 0.9;
export const SPEEDS: Record<GhostKind, { patrol: number; chase: number }> = {
  clerk: { patrol: 1.1, chase: 2.7 },
  listener: { patrol: 1.0, chase: 3.2 },
  mannequin: { patrol: 0, chase: 3.8 },
};

export const GIVE_UP_AFTER = 1; // seconds outside the zone before a chase ends
const LOST_AFTER = 4; // seconds of chasing without seeing the player before it searches where it last knew
const SEARCH_SECONDS: Record<GhostKind, number> = { clerk: 3, listener: 4, mannequin: 0 };
const CHECK_SECONDS = 2; // time spent opening a hiding spot
const CHECK_CHANCE = 0.4; // chance a search also tries a hiding spot nearby
const CHECK_RANGE = 6;
const ARRIVE = 0.6;
const INVESTIGATE_BOOST = 1.5; // slow noises are walked toward a little faster than a patrol

export type BrainState = "stand" | "patrol" | "investigate" | "chase" | "search" | "check" | "return" | "pull" | "stalk" | "alert";

export interface HeardNoise extends P2 {
  /** Loud enough to run at (radius >= 6). */
  fast: boolean;
}

export interface SpotRef {
  id: string;
  enter: P2;
}

export interface BrainInput {
  dt: number;
  self: P2;
  player: P2;
  dist: number;
  playerInZone: boolean;
  playerHidden: boolean;
  playerHiddenIn: string | null;
  holdingBreath: boolean;
  /** The ghost sees the player right now (clerk cone and range, line of sight). */
  sees: boolean;
  /** Noises this ghost heard this frame, already filtered by kind, range and zone. */
  noises: readonly HeardNoise[];
  /** The player is on screen and in line of sight of this ghost (the mannequin freezes). */
  seenByPlayer: boolean;
  /** Spot id the ghost saw the player enter this frame, or null. */
  sawHideEnter: string | null;
  /** Could not path to the target (counts as arrived). */
  stuck: boolean;
  spotsNear(p: P2, range: number): SpotRef[];
  spot(id: string): SpotRef | null;
  rand(): number;
}

export interface BrainOut {
  state: BrainState;
  target: P2 | null;
  speed: number;
  /** Standing still on purpose (mannequin while watched). */
  frozen: boolean;
  /** Standing and looking around. */
  lookAround: boolean;
  chasing: boolean;
  catchPlayer: boolean;
  /** The mannequin should take a new pose (it was watched, now it is not). */
  newPose: boolean;
  /** Spot the ghost is opening (check or pull), for the hide system. */
  opening: string | null;
}

export class Brain {
  state: BrainState;
  private target: P2 | null = null;
  private lastKnown: P2 = { x: 0, z: 0 };
  private patrolIdx = 0;
  private timer = 0;
  private lostT = 0;
  private giveUpT = 0;
  private spot: SpotRef | null = null;
  private ignoreZone = false;
  private alertPoint: P2 | null = null;
  private wasSeen = false;

  constructor(
    readonly kind: GhostKind,
    private readonly patrol: readonly P2[],
    private readonly home: P2,
  ) {
    this.state = kind === "mannequin" ? "stand" : "patrol";
  }

  /** Every ghost comes to this point and ignores its zone from now on. */
  alert(p: P2): void {
    this.ignoreZone = true;
    this.alertPoint = p;
    this.state = "alert";
    this.target = p;
  }

  update(i: BrainInput): BrainOut {
    return this.kind === "mannequin" ? this.mannequin(i) : this.creature(i);
  }

  // ------------------------------------------------------------------ clerk and listener

  private creature(i: BrainInput): BrainOut {
    const sp = SPEEDS[this.kind];
    const zoneOk = i.playerInZone || this.ignoreZone;
    let catchPlayer = false;
    let opening: string | null = null;

    if (i.dist <= CATCH_DISTANCE && !i.playerHidden && zoneOk) catchPlayer = true;

    // Senses, strongest first. A pull already underway is not distracted.
    if (this.state !== "pull" && zoneOk) {
      if (i.playerHidden && i.playerHiddenIn && i.sawHideEnter === i.playerHiddenIn) {
        this.startPull(i.spot(i.playerHiddenIn));
      } else if (i.playerHidden && i.playerHiddenIn && !i.holdingBreath && i.dist <= 4) {
        this.startPull(i.spot(i.playerHiddenIn)); // heard breathing
      } else if (i.sees && !i.playerHidden) {
        this.state = "chase";
        this.lastKnown = { ...i.player };
        this.lostT = 0;
      } else if (i.noises.length && this.state !== "chase") {
        const n = i.noises.reduce((a, b) => (b.fast && !a.fast ? b : a), i.noises[i.noises.length - 1]);
        this.lastKnown = { x: n.x, z: n.z };
        this.state = n.fast ? "chase" : "investigate";
        this.lostT = 0;
      } else if (i.noises.length && this.state === "chase" && !i.sees) {
        const n = i.noises[i.noises.length - 1];
        this.lastKnown = { x: n.x, z: n.z }; // keep following the sound
        this.lostT = 0;
      }
    }

    // The player left this ghost's zone: it gives up after a second.
    if (!zoneOk && (this.state === "chase" || this.state === "pull" || this.state === "investigate" || this.state === "check")) {
      this.giveUpT += i.dt;
      if (this.giveUpT >= GIVE_UP_AFTER) this.toReturn();
    } else this.giveUpT = 0;

    const arrived = (p: P2) => i.stuck || Math.hypot(i.self.x - p.x, i.self.z - p.z) < ARRIVE;
    let speed = sp.patrol;
    let lookAround = false;

    switch (this.state) {
      case "chase": {
        const tgt = i.sees && !i.playerHidden ? i.player : this.lastKnown;
        this.target = tgt;
        speed = sp.chase;
        if (!i.sees) this.lostT += i.dt;
        if (!i.sees && (arrived(this.lastKnown) || this.lostT > LOST_AFTER)) this.toSearch(i);
        break;
      }
      case "investigate":
        this.target = this.lastKnown;
        speed = sp.patrol * INVESTIGATE_BOOST;
        if (arrived(this.lastKnown)) this.toSearch(i);
        break;
      case "pull": {
        const s = this.spot;
        if (!s || !i.playerHidden || i.playerHiddenIn !== s.id) {
          // The player came out or the spot is empty: look around where it was.
          this.lastKnown = s ? { ...s.enter } : { ...i.self };
          this.toSearch(i);
          break;
        }
        this.target = s.enter;
        speed = sp.chase;
        opening = s.id;
        if (Math.hypot(i.self.x - s.enter.x, i.self.z - s.enter.z) <= CATCH_DISTANCE) catchPlayer = true;
        break;
      }
      case "check": {
        const s = this.spot;
        if (!s) {
          this.toReturn();
          break;
        }
        this.target = s.enter;
        speed = sp.patrol * INVESTIGATE_BOOST;
        if (arrived(s.enter)) {
          this.timer += i.dt;
          this.target = null;
          lookAround = true;
          opening = s.id;
          if (this.timer >= CHECK_SECONDS) {
            // A held breath hides you from a plain check; it does not from a ghost that heard or saw you.
            if (i.playerHidden && i.playerHiddenIn === s.id && !i.holdingBreath) catchPlayer = true;
            this.lastKnown = { ...s.enter };
            this.spot = null;
            this.timer = SEARCH_SECONDS[this.kind] * 0.5;
            this.state = "search";
          }
        }
        break;
      }
      case "search":
        this.target = null;
        lookAround = true;
        this.timer -= i.dt;
        if (this.timer <= 0) this.toReturn();
        break;
      case "alert": {
        const p = this.alertPoint!;
        this.target = p;
        speed = sp.chase;
        if (arrived(p)) {
          this.lastKnown = { ...p };
          this.toSearch(i);
        }
        break;
      }
      case "return": {
        const p = this.patrol[this.patrolIdx] ?? this.home;
        this.target = p;
        speed = sp.patrol;
        if (arrived(p)) this.state = "patrol";
        break;
      }
      default: {
        // patrol
        const p = this.patrol[this.patrolIdx] ?? this.home;
        this.target = p;
        speed = sp.patrol;
        if (arrived(p)) {
          this.patrolIdx = (this.patrolIdx + 1) % Math.max(1, this.patrol.length);
          this.state = "patrol";
        }
      }
    }

    return {
      state: this.state,
      target: this.target,
      speed: this.target ? speed : 0,
      frozen: false,
      lookAround,
      chasing: this.state === "chase" || this.state === "pull" || (this.state === "alert" && this.ignoreZone && i.sees),
      catchPlayer,
      newPose: false,
      opening,
    };
  }

  private startPull(s: SpotRef | null): void {
    if (!s) return;
    this.spot = s;
    this.state = "pull";
    this.lostT = 0;
  }

  private toSearch(i: BrainInput): void {
    const spots = i.spotsNear(this.lastKnown, CHECK_RANGE);
    if (spots.length && i.rand() < CHECK_CHANCE) {
      this.spot = spots[Math.floor(i.rand() * spots.length) % spots.length];
      this.state = "check";
      this.timer = 0;
      return;
    }
    this.state = "search";
    this.timer = SEARCH_SECONDS[this.kind];
  }

  private toReturn(): void {
    this.state = "return";
    this.spot = null;
    this.giveUpT = 0;
    // Resume the patrol from the point nearest to where the ghost is.
    let best = this.patrolIdx;
    let bd = Infinity;
    const at = this.target ?? this.lastKnown;
    this.patrol.forEach((p, k) => {
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < bd) {
        bd = d;
        best = k;
      }
    });
    this.patrolIdx = best;
  }

  // ------------------------------------------------------------------ mannequin

  private mannequin(i: BrainInput): BrainOut {
    const seen = i.seenByPlayer;
    const newPose = this.wasSeen && !seen;
    this.wasSeen = seen;
    const hunts = (i.playerInZone || this.ignoreZone) && !i.playerHidden;
    let catchPlayer = false;

    if (this.state === "alert" && this.alertPoint) {
      if (Math.hypot(i.self.x - this.alertPoint.x, i.self.z - this.alertPoint.z) < 2 || i.stuck) this.state = "stalk";
    } else if (hunts) this.state = "stalk";
    else if (this.state === "stalk") this.state = "return";

    switch (this.state) {
      case "stalk":
        this.target = i.player;
        break;
      case "alert":
        this.target = this.alertPoint;
        break;
      case "return":
        this.target = this.home;
        if (Math.hypot(i.self.x - this.home.x, i.self.z - this.home.z) < ARRIVE || i.stuck) this.state = "stand";
        break;
      default:
        this.target = null;
    }

    // Watched: it cannot move. A hand on your neck needs a moment you are not looking.
    if (this.state === "stalk" && !seen && i.dist <= CATCH_DISTANCE && !i.playerHidden) catchPlayer = true;
    return {
      state: this.state,
      target: this.target,
      speed: this.target && !seen ? SPEEDS.mannequin.chase : 0,
      frozen: seen,
      lookAround: false,
      chasing: this.state === "stalk" && !seen,
      catchPlayer,
      newPose,
      opening: null,
    };
  }
}
