import { describe, expect, it } from "vitest";
import { pickVoices, scoreVoice, type VoiceInfo } from "../src/story/speech";

const v = (name: string, lang: string, localService = true): VoiceInfo => ({ name, lang, localService });

describe("speech voice picking", () => {
  it("skips non-English, novelty and female voices", () => {
    expect(scoreVoice(v("Thomas", "fr-FR"))).toBeLessThan(0);
    expect(scoreVoice(v("Bad News", "en-US"))).toBeLessThan(0);
    expect(scoreVoice(v("Samantha", "en-US"))).toBeLessThan(0);
    expect(scoreVoice(v("Google UK English Female", "en-GB", false))).toBeLessThan(0);
  });

  it("prefers an Indian English male voice, then British male", () => {
    const list = [v("Samantha", "en-US"), v("Alex", "en-US"), v("Daniel", "en-GB"), v("Rishi", "en-IN")];
    expect(pickVoices(list).owner?.name).toBe("Rishi");
    expect(pickVoices(list.slice(0, 3)).owner?.name).toBe("Daniel");
  });

  it("keeps Ravi Indian English: another en-IN voice, else the same one", () => {
    const two = pickVoices([v("Rishi", "en-IN"), v("Aman", "en-IN"), v("Daniel", "en-GB")]);
    expect(two.owner?.name).toBe("Rishi");
    expect(two.ravi?.name).toBe("Aman");
    const shared = pickVoices([v("Rishi", "en-IN"), v("Daniel", "en-GB")]);
    expect(shared.ravi?.name).toBe("Rishi");
    const british = pickVoices([v("Daniel", "en-GB"), v("Reed", "en-GB")]);
    expect(british.ravi?.name).toBe("Reed");
    const one = pickVoices([v("Daniel", "en-GB")]);
    expect(one.ravi?.name).toBe("Daniel");
    expect(pickVoices([v("Thomas", "fr-FR")]).owner).toBeNull();
  });

  it("accepts en_IN style language tags", () => {
    expect(scoreVoice(v("Rishi", "en_IN"))).toBeGreaterThan(scoreVoice(v("Rishi", "en-US")));
  });
});
