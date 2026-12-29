import { describe, expect, it } from "vitest";
import { Brain, CATCH_DISTANCE, type BrainInput } from "../src/ghosts/brain";

const patrol = [{ x: 0, z: 0 }, { x: 10, z: 0 }];

function input(o: Partial<BrainInput> = {}): BrainInput {
  return {
    dt: 0.1, self: { x: 0, z: 0 }, player: { x: 30, z: 30 }, dist: 40, playerInZone: true, playerHidden: false,
    playerHiddenIn: null, holdingBreath: false, sees: false, noises: [], seenByPlayer: false, sawHideEnter: null,
    stuck: false, spotsNear: () => [], spot: () => null, rand: () => 0.99, ...o,
  };
}

const run = (b: Brain, secs: number, o: Partial<BrainInput> = {}) => {
  let out = b.update(input(o));
  for (let t = 0.1; t < secs; t += 0.1) out = b.update(input(o));
  return out;
};

describe("clerk and listener brains", () => {
  it("patrols toward its points and moves on when it arrives", () => {
    const b = new Brain("clerk", patrol, patrol[0]);
    const first = b.update(input());
    expect(first.state).toBe("patrol");
    expect(first.speed).toBeCloseTo(1.1);
    b.update(input({ self: { x: 0, z: 0 } })); // arrived at point 0
    const out = b.update(input());
    expect(out.target).toEqual(patrol[1]);
  });

  it("patrol -> investigate on a soft noise", () => {
    const b = new Brain("listener", patrol, patrol[0]);
    const out = b.update(input({ noises: [{ x: 5, z: 5, fast: false }] }));
    expect(out.state).toBe("investigate");
    expect(out.target).toEqual({ x: 5, z: 5 });
    expect(out.chasing).toBe(false);
  });

  it("a loud noise is run toward at chase speed", () => {
    const b = new Brain("listener", patrol, patrol[0]);
    const out = b.update(input({ noises: [{ x: 5, z: 5, fast: true }] }));
    expect(out.state).toBe("chase");
    expect(out.speed).toBeCloseTo(3.2);
  });

  it("the listener sniffs 4 s at the noise spot, then returns", () => {
    const b = new Brain("listener", patrol, patrol[0]);
    b.update(input({ noises: [{ x: 5, z: 5, fast: false }] }));
    let out = b.update(input({ self: { x: 5, z: 5 } }));
    expect(out.state).toBe("search");
    out = run(b, 3.5, { self: { x: 5, z: 5 } });
    expect(out.state).toBe("search");
    out = run(b, 1, { self: { x: 5, z: 5 } });
    expect(out.state).toBe("return");
  });

  it("the clerk chases what it sees, and searches where it lost you", () => {
    const b = new Brain("clerk", patrol, patrol[0]);
    let out = b.update(input({ sees: true, player: { x: 6, z: 0 }, dist: 6 }));
    expect(out.state).toBe("chase");
    expect(out.chasing).toBe(true);
    expect(out.speed).toBeCloseTo(2.7);
    out = b.update(input({ sees: false, self: { x: 6, z: 0 }, player: { x: 20, z: 0 }, dist: 14 }));
    expect(out.state).toBe("search");
  });

  it("chase -> return when the player leaves the zone (within about 1 s)", () => {
    const b = new Brain("clerk", patrol, patrol[0]);
    b.update(input({ sees: true, player: { x: 6, z: 0 }, dist: 6 }));
    let out = run(b, 0.5, { playerInZone: false, sees: true, player: { x: 6, z: 0 }, dist: 6 });
    expect(out.state).toBe("chase");
    out = run(b, 1, { playerInZone: false, sees: true, player: { x: 6, z: 0 }, dist: 6 });
    expect(out.state).toBe("return");
    expect(out.chasing).toBe(false);
  });

  it("does not see or chase a hidden player", () => {
    const b = new Brain("clerk", patrol, patrol[0]);
    const out = b.update(input({ playerHidden: true, playerHiddenIn: "HIDE_desk", sees: false, dist: 8 }));
    expect(out.state).toBe("patrol");
  });

  it("hears breathing within 4 m of a hidden player and comes to pull them out", () => {
    const spot = { id: "HIDE_desk", enter: { x: 1, z: 1 } };
    const b = new Brain("clerk", patrol, patrol[0]);
    const near = { playerHidden: true, playerHiddenIn: "HIDE_desk", dist: 3, spot: () => spot };
    let out = b.update(input({ ...near, holdingBreath: true }));
    expect(out.state).toBe("patrol"); // holding breath: not heard
    out = b.update(input({ ...near, holdingBreath: false }));
    expect(out.state).toBe("pull");
    out = b.update(input({ ...near, self: { x: 1.5, z: 1 } }));
    expect(out.catchPlayer).toBe(true);
  });

  it("a ghost that saw you go in pulls you out even if you hold your breath", () => {
    const spot = { id: "HIDE_desk", enter: { x: 1, z: 1 } };
    const b = new Brain("clerk", patrol, patrol[0]);
    const out = b.update(
      input({ playerHidden: true, playerHiddenIn: "HIDE_desk", holdingBreath: true, dist: 9, sawHideEnter: "HIDE_desk", spot: () => spot }),
    );
    expect(out.state).toBe("pull");
  });

  it("catches a visible player within 0.9 m, never a hidden one", () => {
    const b = new Brain("listener", patrol, patrol[0]);
    expect(b.update(input({ dist: CATCH_DISTANCE - 0.05 })).catchPlayer).toBe(true);
    expect(b.update(input({ dist: CATCH_DISTANCE + 0.1 })).catchPlayer).toBe(false);
    expect(b.update(input({ dist: 0.5, playerHidden: true, playerHiddenIn: "x", holdingBreath: true })).catchPlayer).toBe(false);
  });

  it("alert ignores the zone and walks to the point", () => {
    const b = new Brain("listener", patrol, patrol[0]);
    b.alert({ x: -19, z: -13 });
    const out = b.update(input({ playerInZone: false }));
    expect(out.state).toBe("alert");
    expect(out.target).toEqual({ x: -19, z: -13 });
  });
});

describe("mannequin brain", () => {
  const home = { x: 16.5, z: 3.5 };
  const mk = () => new Brain("mannequin", [], home);

  it("stands still while nobody is in its zone", () => {
    const out = mk().update(input({ playerInZone: false, self: home }));
    expect(out.state).toBe("stand");
    expect(out.speed).toBe(0);
  });

  it("is frozen whenever it is seen, and closes in fast when it is not", () => {
    const b = mk();
    let out = b.update(input({ self: home, seenByPlayer: true, player: { x: 12, z: 0 }, dist: 5 }));
    expect(out.state).toBe("stalk");
    expect(out.frozen).toBe(true);
    expect(out.speed).toBe(0);
    out = b.update(input({ self: home, seenByPlayer: false, player: { x: 12, z: 0 }, dist: 5 }));
    expect(out.frozen).toBe(false);
    expect(out.speed).toBeCloseTo(3.8);
    expect(out.target).toEqual({ x: 12, z: 0 });
  });

  it("takes a new pose when it goes from seen to unseen", () => {
    const b = mk();
    b.update(input({ self: home, seenByPlayer: true, dist: 5 }));
    expect(b.update(input({ self: home, seenByPlayer: false, dist: 5 })).newPose).toBe(true);
    expect(b.update(input({ self: home, seenByPlayer: false, dist: 5 })).newPose).toBe(false);
  });

  it("cannot catch while watched, catches when you look away", () => {
    const b = mk();
    expect(b.update(input({ self: home, seenByPlayer: true, dist: 0.5 })).catchPlayer).toBe(false);
    expect(b.update(input({ self: home, seenByPlayer: false, dist: 0.5 })).catchPlayer).toBe(true);
  });

  it("goes back to its stand when the player leaves the zone, only while unseen", () => {
    const b = mk();
    b.update(input({ self: { x: 12, z: 0 }, dist: 5 }));
    let out = b.update(input({ self: { x: 12, z: 0 }, playerInZone: false, seenByPlayer: true }));
    expect(out.state).toBe("return");
    expect(out.speed).toBe(0);
    out = b.update(input({ self: { x: 12, z: 0 }, playerInZone: false, seenByPlayer: false }));
    expect(out.target).toEqual(home);
    expect(out.speed).toBeCloseTo(3.8);
    out = b.update(input({ self: home, playerInZone: false }));
    expect(out.state).toBe("stand");
  });

  it("cannot see a hidden player: it goes home instead of hunting", () => {
    const b = mk();
    b.update(input({ self: { x: 12, z: 0 }, dist: 5 }));
    const out = b.update(input({ self: { x: 12, z: 0 }, playerHidden: true, playerHiddenIn: "HIDE_fitting_1", dist: 5 }));
    expect(out.state).toBe("return");
  });
});
