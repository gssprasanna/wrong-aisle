import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../src/game/contracts";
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

describe("SaveManager", () => {
  it("defaults when empty", () => {
    const s = new SaveManager(fakeStorage());
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(s.endingsFound).toEqual([]);
  });

  it("survives corrupt JSON and old versions", () => {
    expect(new SaveManager(fakeStorage({ [KEY]: "{nope" })).settings).toEqual(DEFAULT_SETTINGS);
    const old = JSON.stringify({ version: 0, settings: { fov: 80 }, endingsFound: ["escape"] });
    const s = new SaveManager(fakeStorage({ [KEY]: old }));
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(s.endingsFound).toEqual([]);
  });

  it("clamps and repairs fields", () => {
    const bad = { version: 1, settings: { masterVolume: 9, mouseSensitivity: -1, fov: "x", brightness: NaN, effects: 1 }, endingsFound: ["escape", "bogus", "escape"] };
    const s = new SaveManager(fakeStorage({ [KEY]: JSON.stringify(bad) }));
    expect(s.settings).toEqual({ ...DEFAULT_SETTINGS, masterVolume: 1, mouseSensitivity: 0.2 });
    expect(s.endingsFound).toEqual(["escape"]);
  });

  it("persists settings and endings", () => {
    const st = fakeStorage();
    const s = new SaveManager(st);
    s.updateSettings({ fov: 200, effects: false });
    s.addEnding("alone");
    s.addEnding("alone");
    const again = new SaveManager(st);
    expect(again.settings.fov).toBe(90);
    expect(again.settings.effects).toBe(false);
    expect(again.endingsFound).toEqual(["alone"]);
  });

  it("reset clears everything", () => {
    const st = fakeStorage();
    const s = new SaveManager(st);
    s.addEnding("escape");
    s.reset();
    expect(s.endingsFound).toEqual([]);
    expect(st.getItem(KEY)).toBeNull();
  });

  it("never throws when storage is blocked", () => {
    const boom = () => { throw new Error("blocked"); };
    const st = { getItem: boom, setItem: boom, removeItem: boom } as unknown as Storage;
    const s = new SaveManager(st);
    s.updateSettings({ fov: 75 });
    s.addEnding("escape");
    s.reset();
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(new SaveManager(null).settings).toEqual(DEFAULT_SETTINGS);
  });
});
