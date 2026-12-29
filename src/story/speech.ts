/**
 * Spoken English lines with the browser's own text-to-speech voices (Web Speech API).
 * No audio files: each player's computer speaks with the voices it already has.
 * If speech is missing or blocked, speak() resolves at once and the story falls back to the mumble sound.
 */

/** The parts of a SpeechSynthesisVoice we need (so the picker is testable in Node). */
export interface VoiceInfo {
  name: string;
  lang: string;
  localService: boolean;
}

export type Speaker = "owner" | "ravi";

/** How each character sounds. Mr. Anand: older, slow, calm. Ravi: young, fast, scared. */
const STYLE: Record<Speaker, { rate: number; pitch: number; volume: number }> = {
  owner: { rate: 0.88, pitch: 0.82, volume: 0.95 },
  ravi: { rate: 1.06, pitch: 1.08, volume: 0.9 },
};

/** Known male voice names on macOS, Windows/Edge and Chrome. */
const MALE = [
  "rishi", "aman", "daniel", "alex", "aaron", "arthur", "evan", "nathan", "oliver", "tom", "reed", "fred", "gordon",
  "google uk english male", "ravi", "prabhat", "ryan", "guy", "george", "david", "mark", "james", "william",
  "christopher", "roger", "steffan", "brian", "liam", "thomas", "connor", "andrew",
];
/** Novelty or female voices to skip. */
const SKIP = [
  "bad news", "bahh", "bells", "boing", "bubbles", "cellos", "wobble", "zarvox", "trinoids", "whisper", "jester",
  "organ", "superstar", "albert", "hysterical", "good news", "deranged", "junior", "ralph", "kathy", "princess",
  "samantha", "karen", "moira", "tessa", "veena", "tara", "victoria", "allison", "ava", "susan", "zoe", "fiona", "female",
  "zira", "hazel", "heera", "neerja", "aria", "jenny", "sonia", "libby", "emma", "serena", "kate", "flo", "sandy",
  "shelley", "grandma", "grandpa", "eddy", "rocko", "google us english",
];

const has = (name: string, words: readonly string[]) => words.some((w) => name.includes(w));

/** Higher is better. Negative means do not use. Indian English first: both characters are from here. */
export function scoreVoice(v: VoiceInfo): number {
  const name = v.name.toLowerCase();
  const lang = v.lang.toLowerCase().replace("_", "-");
  if (!lang.startsWith("en")) return -1;
  if (has(name, SKIP)) return -1;
  let s = 1;
  if (lang === "en-in") s += 4;
  else if (lang === "en-gb") s += 2;
  if (has(name, MALE)) s += 3;
  if (name.includes("natural") || name.includes("enhanced") || name.includes("premium")) s += 2;
  if (v.localService) s += 1; // works offline and starts without a network delay
  return s;
}

/**
 * The best voice for each speaker. Ravi gets another Indian English voice when there is one; with only one,
 * both share it (pitch and speed tell them apart) rather than Ravi sounding British or American.
 */
export function pickVoices<T extends VoiceInfo>(voices: readonly T[]): Record<Speaker, T | null> {
  const ranked = voices
    .map((v) => ({ v, s: scoreVoice(v) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.v);
  const owner = ranked[0] ?? null;
  const indian = (v: T) => v.lang.toLowerCase().replace("_", "-") === "en-in";
  const ravi = ranked.find((v) => v !== owner && indian(v)) ?? (owner && indian(owner) ? owner : ranked.find((v) => v !== owner)) ?? owner;
  return { owner, ravi };
}

/** Speaks lines. One instance for the game. */
export class SpeechVoice {
  private readonly synth: SpeechSynthesis | null =
    typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
  private voices: Record<Speaker, SpeechSynthesisVoice | null> = { owner: null, ravi: null };
  private master = 0.8;

  constructor() {
    if (!this.synth) return;
    const load = () => (this.voices = pickVoices(this.synth!.getVoices()));
    load();
    // Chrome fills the list later.
    this.synth.addEventListener?.("voiceschanged", load);
  }

  /** True when this browser can speak English. */
  get available(): boolean {
    return this.synth !== null && this.voices.owner !== null;
  }

  setMasterVolume(v: number): void {
    this.master = Math.min(1, Math.max(0, v));
  }

  pause(on: boolean): void {
    if (!this.synth) return;
    if (on) this.synth.pause();
    else this.synth.resume();
  }

  stop(): void {
    this.synth?.cancel();
  }

  /**
   * Speak one line. Resolves when it ends, fails, or after `maxSeconds` (some browsers never fire "end"
   * when speech is blocked). `phone` makes it quieter and quicker, as if from a small speaker.
   */
  speak(text: string, who: Speaker, maxSeconds: number, phone = false): Promise<void> {
    const voice = this.voices[who];
    if (!this.synth || !voice || this.master <= 0) return Promise.resolve();
    const style = STYLE[who];
    const u = new SpeechSynthesisUtterance(text.replace(/\.\.\./g, "…"));
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = style.rate * (phone ? 1.04 : 1);
    u.pitch = style.pitch;
    u.volume = style.volume * this.master * (phone ? 0.75 : 1);
    return new Promise((done) => {
      let finished = false;
      const end = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        done();
      };
      const timer = window.setTimeout(end, maxSeconds * 1000);
      u.onend = end;
      u.onerror = end;
      this.synth!.speak(u);
    });
  }
}

/** The one voice, shared by the story and the settings (main.ts sets the volume). */
export const speech = new SpeechVoice();
