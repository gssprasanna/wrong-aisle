import * as THREE from "three";

/**
 * Recorded voice lines (public/audio/voice, made by `npm run voices` with the Kokoro TTS model).
 * Looked up by the caption text, so a line plays only if its file matches the words on screen.
 * Plays through the game's AudioListener, so master volume and pause apply to it too.
 */

export type VoiceStyle = "near" | "phone" | "muffled";

/** Manifest keys are the caption texts; values are file names. Pure, for tests. */
export function voiceFile(manifest: Readonly<Record<string, string>>, text: string): string | null {
  return Object.prototype.hasOwnProperty.call(manifest, text) ? manifest[text] : null;
}

export class VoiceLines {
  private listener: THREE.AudioListener | null = null;
  private scene: THREE.Object3D | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly playing = new Set<THREE.Audio | THREE.PositionalAudio>();

  /** Called once by main.ts with the audio listener and the scene. Starts loading the files. */
  attach(listener: THREE.AudioListener, scene: THREE.Object3D): void {
    this.listener = listener;
    this.scene = scene;
    void this.load();
  }

  private async load(): Promise<void> {
    const base = `${import.meta.env.BASE_URL}audio/voice/`;
    try {
      const manifest = (await (await fetch(`${base}manifest.json`)).json()) as Record<string, string>;
      await Promise.all(
        Object.entries(manifest).map(async ([text, file]) => {
          const data = await (await fetch(base + file)).arrayBuffer();
          this.buffers.set(text, await this.listener!.context.decodeAudioData(data));
        }),
      );
    } catch {
      // No files (or a decode error): the story falls back to the browser voice or the mumble.
    }
  }

  /** Seconds of the recorded line, or null when there is none (or sound is not running yet). */
  duration(text: string): number | null {
    const buf = this.buffers.get(text);
    if (!buf || !this.listener || this.listener.context.state !== "running") return null;
    return buf.duration;
  }

  /** Play a line. `at` places it in the world (Mr. Anand, Ravi next to you, the voice behind a door). */
  play(text: string, style: VoiceStyle, at?: readonly [number, number, number]): Promise<void> {
    const buf = this.buffers.get(text);
    const listener = this.listener;
    if (!buf || !listener || !this.scene) return Promise.resolve();
    const ctx = listener.context;
    const a = at && style !== "phone" ? new THREE.PositionalAudio(listener) : new THREE.Audio(listener);
    if (a instanceof THREE.PositionalAudio) {
      a.setRefDistance(style === "muffled" ? 1.2 : 2.2);
      a.setRolloffFactor(1.2);
      a.position.set(at![0], at![1], at![2]);
    }
    a.setBuffer(buf);
    a.setVolume(style === "phone" ? 0.9 : style === "muffled" ? 0.8 : 1);
    if (style === "phone") {
      // A small phone speaker: no deep lows, no crisp highs, a bit of drive.
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 320;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3200;
      const peak = ctx.createBiquadFilter();
      peak.type = "peaking";
      peak.frequency.value = 1500;
      peak.gain.value = 6;
      a.setFilters([hp, peak, lp]);
    } else if (style === "muffled") {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 650; // through a closed door
      a.setFilters([lp]);
    }
    this.scene.add(a);
    this.playing.add(a);
    return new Promise((done) => {
      a.onEnded = () => {
        (a as { isPlaying: boolean }).isPlaying = false; // what three's own onEnded does
        this.playing.delete(a);
        a.removeFromParent();
        done();
      };
      a.play();
    });
  }

  /** Cut every line (caught, ending). */
  stop(): void {
    for (const a of [...this.playing]) {
      if (a.isPlaying) a.stop();
      this.playing.delete(a);
      a.removeFromParent();
    }
  }
}

/** The one instance, shared by the story and main.ts. */
export const voiceLines = new VoiceLines();
