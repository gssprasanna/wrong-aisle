# Audio

See `docs/audio.md` (files, ambience, events, every sound kind).

Quick wiring, as `src/main.ts` does it:

```ts
const audio = new AudioManager(game.camera, game.bus);
const sound = wireAudio(game, audio);   // src/story/audioSetup.ts: ambience, sfx routing
audio.unlock();                          // inside the Start click
audio.setMasterVolume(settings.masterVolume);
```

Play a sound from any part: `bus.emit("sfx", { kind: "grab", position: [x, y, z] })`.
