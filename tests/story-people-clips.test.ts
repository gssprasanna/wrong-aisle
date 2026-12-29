import { describe, expect, it } from "vitest";
import { ownerClip, raviClip } from "../src/story/npcs";

describe("people clips", () => {
  it("Mr. Anand talks when still and walks at his speed", () => {
    expect(ownerClip(false, 0).name).toBe("talk");
    const w = ownerClip(true, 1.15);
    expect(w.name).toBe("walk");
    expect(w.timeScale).toBeCloseTo(1.15 / 1.07, 2);
  });

  it("Ravi picks a clip from his state and speed", () => {
    expect(raviClip("taken", 4).once).toBe(true);
    expect(raviClip("hiding", 0).name).toBe("crouch_hide");
    expect(raviClip("stumble", 0.8).name).toBe("stumble");
    expect(raviClip("follow", 3.4).name).toBe("walk");
    expect(raviClip("follow", 3.4).timeScale).toBeLessThanOrEqual(2.4);
    expect(raviClip("follow", 0).name).toBe("idle_scared");
    expect(raviClip("follow", 0, true).name).toBe("type_keypad");
  });
});
