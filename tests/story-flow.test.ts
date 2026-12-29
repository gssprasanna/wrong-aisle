import { describe, expect, it } from "vitest";
import { PHASES } from "../src/game/contracts";
import { KEY_SPOTS, RAVI_ROOMS, ROOMS } from "../src/mall/layout";
import { captionSeconds, pickKeySpot, pickRaviRoom, pickTorchDrawer, startState } from "../src/story/flow";
import { TrailFollower, stepToward } from "../src/story/follower";
import { SCARE_IDS } from "../src/story/scares";
import { ScarePool } from "../src/story/scares/pool";
import { StoryClock } from "../src/story/timers";

/** A repeatable pseudo random source. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
}

describe("phase order and dev skips", () => {
  it("lists the phases in the design order", () => {
    expect(PHASES).toEqual(["intro", "waiting", "dark", "call", "hunt", "freed", "escaping", "over"]);
  });

  it("starts from nothing done at intro and everything before at later phases", () => {
    expect(startState(undefined)).toEqual({ ownerGone: false, dark: false, torchFound: false, callDone: false, keyTaken: false, raviFreed: false });
    expect(startState("dark")).toMatchObject({ ownerGone: true, dark: true, torchFound: false });
    expect(startState("call")).toMatchObject({ torchFound: true, callDone: false });
    expect(startState("hunt")).toMatchObject({ callDone: true, keyTaken: false, raviFreed: false });
    expect(startState("freed")).toMatchObject({ keyTaken: true, raviFreed: true });
    expect(startState("escaping")).toMatchObject({ keyTaken: true, raviFreed: true });
  });

  it("never un-does a step at a later phase", () => {
    const keys = Object.keys(startState("intro")) as (keyof ReturnType<typeof startState>)[];
    for (let i = 1; i < PHASES.length; i++) {
      const a = startState(PHASES[i - 1]);
      const b = startState(PHASES[i]);
      for (const k of keys) expect(Number(b[k])).toBeGreaterThanOrEqual(Number(a[k]));
    }
  });
});

describe("random picks", () => {
  it("never puts the key in Ravi's room, whatever the dice say", () => {
    for (const room of RAVI_ROOMS) {
      for (let n = 0; n < 200; n++) expect(pickKeySpot(room, seeded(n))).not.toMatchObject({ room });
    }
  });

  it("can reach every allowed key spot and every Ravi room", () => {
    const rng = seeded(7);
    const rooms = new Set(Array.from({ length: 300 }, () => pickRaviRoom(rng)));
    expect([...rooms].sort()).toEqual([...RAVI_ROOMS].sort());
    expect(rooms.has("loading")).toBe(false);
    const spots = new Set(Array.from({ length: 600 }, () => pickKeySpot("office", rng).id));
    expect(spots.size).toBe(KEY_SPOTS.filter((s) => s.room !== "office").length);
  });

  it("respects the dev overrides and ignores bad ones", () => {
    expect(pickRaviRoom(seeded(1), "cold")).toBe("cold");
    expect(RAVI_ROOMS).toContain(pickRaviRoom(seeded(1), "loading"));
    expect(RAVI_ROOMS).toContain(pickRaviRoom(seeded(1), "nonsense"));
    expect(pickKeySpot("cold", seeded(1), "toys-bin").id).toBe("toys-bin");
    expect(pickKeySpot("cold", seeded(1), "nope").room).not.toBe("cold");
  });

  it("picks a drawer 0..2", () => {
    for (let n = 0; n < 50; n++) expect([0, 1, 2]).toContain(pickTorchDrawer(seeded(n)));
    expect(pickTorchDrawer(() => 0.999999)).toBe(2);
  });

  it("gives captions at least 2.2 s and more for long lines", () => {
    expect(captionSeconds("Hi")).toBe(2.2);
    expect(captionSeconds("x".repeat(80))).toBeGreaterThan(5);
  });
});

describe("scare pool", () => {
  it("has at least 8 scares", () => {
    expect(SCARE_IDS.length).toBeGreaterThanOrEqual(8);
  });

  it("gives each wrong door one scare, never repeating one in a run, across many seeds", () => {
    const wrongRooms = ROOMS.filter((r) => r.id !== "staff"); // 6 wrong doors
    for (let n = 0; n < 100; n++) {
      const pool = new ScarePool(SCARE_IDS, seeded(n));
      const got = wrongRooms.map((r) => pool.next(r.door.id, r.id));
      expect(got.every((g) => g !== null)).toBe(true);
      expect(new Set(got).size).toBe(got.length);
    }
  });

  it("scares only on the first opening of a door", () => {
    const pool = new ScarePool(SCARE_IDS, seeded(3));
    expect(pool.next("DOOR_office", "office")).not.toBeNull();
    expect(pool.next("DOOR_office", "office")).toBeNull();
  });

  it("returns nothing from an empty pool", () => {
    expect(new ScarePool([]).next("DOOR_x", "office")).toBeNull();
  });
});

describe("follower trail", () => {
  it("has no target while the trail is shorter than the gap", () => {
    const f = new TrailFollower(1.5, 0.25);
    f.record(0, 0);
    f.record(0, -0.5);
    expect(f.target(0, -0.5)).toBeNull();
  });

  it("aims for the point `gap` metres of walking behind the player", () => {
    const f = new TrailFollower(1.5, 0.25);
    for (let z = 0; z >= -6; z -= 0.25) f.record(0, z);
    const t = f.target(0, -6)!;
    expect(t.x).toBeCloseTo(0);
    expect(t.z).toBeCloseTo(-4.5);
  });

  it("follows round a corner along the walked path, not in a straight line", () => {
    const f = new TrailFollower(2, 0.25);
    for (let z = 0; z >= -3; z -= 0.25) f.record(0, z); // north
    for (let x = 0.25; x <= 1; x += 0.25) f.record(x, -3); // then east
    const t = f.target(1, -3)!;
    // 1 m back along the east leg to x 0, then 1 m more back up the north leg.
    expect(t.x).toBeCloseTo(0);
    expect(t.z).toBeCloseTo(-2);
  });

  it("stops when the player stops: the target no longer changes", () => {
    const f = new TrailFollower(1.5, 0.25);
    for (let z = 0; z >= -5; z -= 0.25) f.record(0, z);
    const a = f.target(0, -5)!;
    for (let i = 0; i < 20; i++) f.record(0, -5.001); // standing still adds no crumbs
    expect(f.target(0, -5.001)!.z).toBeCloseTo(a.z, 2);
  });

  it("forgets crumbs older than its limit", () => {
    const f = new TrailFollower(1.5, 0.25, 10);
    for (let z = 0; z >= -100; z -= 0.25) f.record(0, z);
    expect(f.length).toBeLessThan(60);
  });

  it("steps toward a point without overshooting", () => {
    expect(stepToward({ x: 0, z: 0 }, { x: 3, z: 4 }, 2.5).p).toEqual({ x: 1.5, z: 2 });
    expect(stepToward({ x: 0, z: 0 }, { x: 1, z: 0 }, 5).p).toEqual({ x: 1, z: 0 });
    expect(stepToward({ x: 1, z: 1 }, { x: 1, z: 1 }, 5).moved).toBe(false);
  });
});

describe("story clock", () => {
  it("resolves waits only as time is ticked", async () => {
    const c = new StoryClock();
    let done = false;
    void c.wait(2).then(() => (done = true));
    c.tick(1.9);
    await Promise.resolve();
    expect(done).toBe(false);
    c.tick(0.2);
    await Promise.resolve();
    expect(done).toBe(true);
  });
});
