import { describe, expect, it } from "vitest";
import { Breath, Stamina, BREATH_RECOVER } from "../src/player/stamina";

const run = (s: Stamina, secs: number, running: boolean) => {
  for (let t = 0; t < secs; t += 0.05) s.update(0.05, running);
};

describe("stamina", () => {
  it("runs for about 6 s, then is exhausted", () => {
    const s = new Stamina();
    run(s, 5.8, true);
    expect(s.exhausted).toBe(false);
    run(s, 0.5, true);
    expect(s.exhausted).toBe(true);
  });
  it("stays exhausted until 50 % is back: 1 s per 1.5 s of rest, so 4.5 s", () => {
    const s = new Stamina();
    run(s, 6.1, true);
    run(s, 4.2, false);
    expect(s.exhausted).toBe(true);
    run(s, 0.6, false);
    expect(s.exhausted).toBe(false);
  });
  it("cannot run while exhausted", () => {
    const s = new Stamina();
    run(s, 7, true);
    expect(s.update(0.05, true).canRun).toBe(false);
  });
  it("refills fully when walking", () => {
    const s = new Stamina();
    run(s, 3, true);
    run(s, 5, false);
    expect(s.value).toBeCloseTo(1, 1);
  });
});

describe("breath", () => {
  const mk = () => new Breath(5, 4);
  const hold = (b: Breath, secs: number, hidden = true) => {
    let end: { gasp: boolean } | null = null;
    for (let t = 0; t < secs; t += 0.05) end = b.update(0.05, true, hidden).ended ?? end;
    return end;
  };
  it("only starts while hidden", () => {
    const b = mk();
    expect(b.update(0.05, true, false).started).toBe(false);
    expect(b.update(0.05, true, true).started).toBe(true);
  });
  it("letting go before 4 s is quiet, after 4 s is a gasp", () => {
    const quiet = mk();
    hold(quiet, 2);
    expect(quiet.update(0.05, false, true).ended).toEqual({ gasp: false });
    const loud = mk();
    hold(loud, 4.3);
    expect(loud.update(0.05, false, true).ended).toEqual({ gasp: true });
  });
  it("running out at 5 s gasps by itself", () => {
    const b = mk();
    expect(hold(b, 5.2)).toEqual({ gasp: true });
    expect(b.holding).toBe(false);
  });
  it("needs a let-go and a recovery before the next hold", () => {
    const b = mk();
    hold(b, 5.2);
    expect(b.update(0.05, true, true).started).toBe(false); // still holding Space
    b.update(0.05, false, true);
    expect(b.update(0.05, true, true).started).toBe(false); // recovering
    for (let t = 0; t < BREATH_RECOVER; t += 0.05) b.update(0.05, false, true);
    expect(b.update(0.05, true, true).started).toBe(true);
  });
  it("left goes 1 to 0", () => {
    const b = mk();
    expect(b.left).toBeNull();
    hold(b, 2.5);
    expect(b.left).toBeCloseTo(0.5, 1);
  });
});
