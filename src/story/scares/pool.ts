/**
 * Which scare plays behind which wrong door. Pure: no repeats in a run, and each door scares once.
 */
import type { RoomId } from "../../mall/layout";

export type Rng = () => number;

/** Scares that fit a room better are preferred when still unused (the toilets have mirrors and stalls). */
export const ROOM_FAVOURITES: Partial<Record<RoomId, readonly string[]>> = {
  toilets: ["mirrorHands", "stallBurst"],
  storage: ["bodyFall", "hangingBody"],
  cold: ["bodyFall"],
  security: ["cornerFigure", "redWriting"],
  office: ["redWriting", "cornerFigure"],
  staff: ["ceilingCrawler", "eyesInDark"],
  loading: ["hangingBody", "faceLunge"],
};

export class ScarePool {
  private readonly used = new Set<string>();
  private readonly doorsDone = new Set<string>();

  constructor(
    private readonly ids: readonly string[],
    private readonly rng: Rng = Math.random,
  ) {}

  /**
   * The scare for the first opening of `doorId` in `room`, or null when that door already scared.
   * An id is never returned twice until every id has been used.
   */
  next(doorId: string, room: RoomId): string | null {
    if (this.doorsDone.has(doorId) || this.ids.length === 0) return null;
    this.doorsDone.add(doorId);
    let free = this.ids.filter((id) => !this.used.has(id));
    if (free.length === 0) {
      this.used.clear();
      free = [...this.ids];
    }
    const fav = free.filter((id) => ROOM_FAVOURITES[room]?.includes(id));
    // Often use a room favourite when one is free, so it feels placed, not only random.
    const from = fav.length > 0 && this.rng() < 0.6 ? fav : free;
    const id = from[Math.min(from.length - 1, Math.floor(this.rng() * from.length))];
    this.used.add(id);
    return id;
  }
}
