import { AudioManager } from "./audio/AudioManager";
import { readDebug, readDev } from "./debug/debug";
import { Game } from "./game/Game";
import { GhostSystem } from "./ghosts/GhostSystem";
import { wireAudio } from "./story/audioSetup";
import { EscapeStory } from "./story/EscapeStory";
import { speech } from "./story/speech";
import { voiceLines } from "./story/voiceLines";
import { setupUI } from "./ui";
import { preloadModels } from "./world/modelSwap";

preloadModels();

const canvas = document.getElementById("game") as HTMLCanvasElement;
const game = new Game({ canvas, debug: readDebug(), dev: readDev() });
const audio = new AudioManager(game.camera, game.bus);

const ui = setupUI({
  isDebug: game.isDebug,
  lock: () => game.lock(),
  setRunning: (on) => game.setRunning(on),
  onLockChange: (fn) => void game.onLockChange(fn),
  applySettings: (s) => {
    game.applySettings(s);
    audio.setMasterVolume(s.masterVolume);
    speech.setMasterVolume(s.masterVolume);
  },
  bus: game.bus,
  onStart: () => audio.unlock(), // inside the Start click, as browsers require
});
game.setPromptSink((t) => ui.setPrompt(t));

// Unlock on the first click or key too: debug mode and a reload both skip the Start button,
// and without an unlock the whole soundtrack stays silent.
for (const ev of ["pointerdown", "keydown"] as const) {
  window.addEventListener(ev, () => void audio.unlock(), { once: true, capture: true });
}

const sound = wireAudio(game, audio);
voiceLines.attach(audio.listener, game.scene);
game.bus.on("lights:level", ({ level }) => sound.setLights(level));
const ghosts = new GhostSystem(game, ui);
new EscapeStory(game, ui, ghosts);

// Dev only: lets dev scripts read the audio graph and the parts (never present in normal play).
if (new URLSearchParams(window.location.search).get("dev") === "1") {
  Object.assign(window as unknown as Record<string, unknown>, { __wrongAisleAudio: audio, __game: game, __ghosts: ghosts });
}
