import { describe, expect, it } from "vitest";
import { SaveManager } from "../src/save/SaveManager";

function fakeStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}
const KEY = "wrong-aisle.save.v1";

describe("How to play flag", () => {
  it("old saves without the field load as not seen", () => {
    const old = JSON.stringify({ version: 1, settings: {}, endingsFound: ["escape"] });
    const s = new SaveManager(fakeStorage({ [KEY]: old }));
    expect(s.seenHowTo).toBe(false);
    expect(s.endingsFound).toEqual(["escape"]);
  });

  it("is remembered once marked and survives other writes", () => {
    const st = fakeStorage();
    const s = new SaveManager(st);
    s.markHowToSeen();
    s.addEnding("alone");
    expect(new SaveManager(st).seenHowTo).toBe(true);
  });
});
