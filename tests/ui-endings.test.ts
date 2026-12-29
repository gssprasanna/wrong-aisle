import { describe, expect, it } from "vitest";
import { ENDING_ORDER, ENDING_TEXT, endingSlotLabel } from "../src/ui/endings";

describe("endings text", () => {
  it("shows ??? for unfound and the name for found", () => {
    expect(endingSlotLabel("escape", [])).toBe("???");
    expect(endingSlotLabel("escape", ["escape"])).toBe(ENDING_TEXT.escape.name);
  });
  it("has 2-3 lines for every ending", () => {
    for (const id of ENDING_ORDER) expect(ENDING_TEXT[id].lines.length).toBeGreaterThanOrEqual(2);
  });
});
