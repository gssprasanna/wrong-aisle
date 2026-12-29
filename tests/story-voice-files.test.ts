import { describe, expect, it } from "vitest";
import { CALL_LINES, FREED_LINES, HELP_LINE, OWNER_LINES } from "../src/story/lines";
import { voiceFile } from "../src/story/voiceLines";

import manifestJson from "../public/audio/voice/manifest.json";

const manifest = manifestJson as Record<string, string>;
// Vite lists the files at test time, so no Node fs types are needed.
const files = new Set(Object.keys(import.meta.glob("../public/audio/voice/*.mp3")).map((p) => p.split("/").pop()!));

describe("recorded voice lines", () => {
  it("every spoken line has a recorded file (run `npm run voices` after changing lines.ts)", () => {
    for (const text of [...OWNER_LINES, ...CALL_LINES, ...FREED_LINES, HELP_LINE]) {
      const file = voiceFile(manifest, text);
      expect(file, text).not.toBeNull();
      expect(files.has(file!), file!).toBe(true);
    }
  });

  it("has no stale files", () => {
    const spoken = new Set([...OWNER_LINES, ...CALL_LINES, ...FREED_LINES, HELP_LINE]);
    for (const text of Object.keys(manifest)) expect(spoken.has(text), text).toBe(true);
  });

  it("does not match unknown text, even prototype names", () => {
    expect(voiceFile(manifest, "toString")).toBeNull();
    expect(voiceFile(manifest, "Hello")).toBeNull();
  });
});
