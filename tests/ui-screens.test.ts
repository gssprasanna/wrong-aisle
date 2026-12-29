import { describe, expect, it } from "vitest";
import { GHOST_NAMES } from "../src/mall/layout";
import { GAMEOVER_TEXT } from "../src/ui/gameover";
import { breathRadius } from "../src/ui/frames";
import { ENDING_ORDER } from "../src/ui/endings";

describe("game over text", () => {
  it("has a line and advice for every ghost, and the line names the ghost", () => {
    for (const kind of Object.keys(GHOST_NAMES) as (keyof typeof GHOST_NAMES)[]) {
      const t = GAMEOVER_TEXT[kind];
      expect(t.line.length).toBeGreaterThan(5);
      expect(t.hint.length).toBeGreaterThan(20);
      // "THE NIGHT CLERK" -> "Night Clerk"
      const name = GHOST_NAMES[kind].replace(/^THE /, "").toLowerCase();
      expect(t.line.toLowerCase()).toContain(name);
    }
  });

  it("has exactly the new endings in the list", () => {
    expect([...ENDING_ORDER]).toEqual(["escape", "alone"]);
  });
});

describe("breath tunnel", () => {
  it("closes in as the breath runs out and stays within the screen", () => {
    expect(breathRadius(1)).toBeGreaterThan(breathRadius(0.5));
    expect(breathRadius(0.5)).toBeGreaterThan(breathRadius(0));
    expect(breathRadius(0)).toBeGreaterThan(0);
    expect(breathRadius(-3)).toBe(breathRadius(0));
    expect(breathRadius(7)).toBe(breathRadius(1));
  });
});
