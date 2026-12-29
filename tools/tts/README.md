# Voice lines

The spoken lines in `public/audio/voice/` are made with the open [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M)
text-to-speech model (Apache-2.0), run through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT).
The words come from `src/story/lines.ts`, so the audio always matches the captions.

## One-time setup (everything stays inside the repo, git-ignored)

| Step | Command |
|---|---|
| Python venv (needs Python 3.11 to 3.14) | `~/.pyenv/versions/3.14.7/bin/python3 -m venv tools/tts/.venv` |
| Packages | `tools/tts/.venv/bin/pip install kokoro-onnx soundfile` |
| Model files (~350 MB) | `curl -L -o tools/tts/models/kokoro-v1.0.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx` |
| Voices file | `curl -L -o tools/tts/models/voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin` |

`ffmpeg` must be on the PATH (it makes the MP3s).

## Make the lines

| Task | Command |
|---|---|
| Record all lines | `npm run voices` |
| Also write candidate voices to compare | `npm run voices -- --samples` (files in `tools/tts/samples/`) |

Change who speaks with which voice and speed in `CAST` / `SINGLES` in `make_voices.py`.
After editing a line in `lines.ts`, run `npm run voices` again; `tests/story-voice-files.test.ts` fails until you do.
