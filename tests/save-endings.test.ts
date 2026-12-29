import { describe, expect, it } from "vitest";
import { ENDING_IDS } from "../src/game/contracts";
import { SaveManager, sanitizeSave } from "../src/save/SaveManager";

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

describe("save endings from the old loop version", () => {
  it("knows exactly the two new endings", () => {
    expect([...ENDING_IDS]).toEqual(["escape", "alone"]);
  });

  it("loads an old save with stuck and secret, drops them, and keeps escape", () => {
    const old = JSON.stringify({ version: 1, settings: { fov: 80 }, endingsFound: ["stuck", "escape", "secret"], seenHowTo: true });
    const s = new SaveManager(fakeStorage({ [KEY]: old }));
    expect(s.endingsFound).toEqual(["escape"]);
    expect(s.settings.fov).toBe(80);
    expect(s.seenHowTo).toBe(true);
  });

  it("drops unknown ids, repeats and non-strings; orders by the ending list", () => {
    const save = sanitizeSave({ version: 1, settings: {}, endingsFound: ["alone", 7, null, "alone", "escape", {}, "bogus"] });
    expect(save.endingsFound).toEqual(["escape", "alone"]);
  });

  it("does not throw on an endingsFound that is not a list", () => {
    expect(sanitizeSave({ version: 1, settings: {}, endingsFound: "escape" }).endingsFound).toEqual([]);
    expect(sanitizeSave({ version: 1, settings: {}, endingsFound: null }).endingsFound).toEqual([]);
  });

  it("an old save with only dead endings loads clean and can then add a new one", () => {
    const old = JSON.stringify({ version: 1, settings: {}, endingsFound: ["stuck", "secret"] });
    const st = fakeStorage({ [KEY]: old });
    const s = new SaveManager(st);
    expect(s.endingsFound).toEqual([]);
    s.addEnding("alone");
    expect(new SaveManager(st).endingsFound).toEqual(["alone"]);
  });
});
