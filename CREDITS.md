# Credits

**Wrong Aisle** by gssprasanna.

| Part | Source | License |
|---|---|---|
| Code | This repo | Owned by the author |
| 3D models (`public/models/*.glb`) | Built by `tools/blender/build_all.py` in Blender | Owned by the author |
| Textures (floor, signs, posters, notes) | Drawn with canvas in code | Owned by the author |
| Sounds (no music) | Made with Web Audio in `src/audio/synth*.ts` | Owned by the author |
| Spoken lines (`public/audio/voice/*.mp3`) | Made with the [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) TTS model via `tools/tts/make_voices.py` | Model Apache-2.0; the recordings are owned by the author |
| Fallback voice | The player's own browser text-to-speech (Web Speech API), nothing shipped | — |
| 3D engine | [Three.js](https://threejs.org) | MIT |
| Post effects | [postprocessing](https://github.com/pmndrs/postprocessing) | Zlib |
| Build tool | [Vite](https://vite.dev) | MIT (not shipped in the game) |

No third-party art or sound files are used. The voice lines are generated locally with the open model above.
