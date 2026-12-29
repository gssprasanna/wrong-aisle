"""
Record every spoken line of the story as a small MP3 with the open Kokoro TTS model (Apache-2.0).

    npm run voices                    # all lines, default voices
    npm run voices -- --samples       # also write a few candidate voices per character to tools/tts/samples/

Reads the lines straight from src/story/lines.ts, so the files always match the captions.
Writes public/audio/voice/<id>.mp3 and public/audio/voice/manifest.json ({ text: file }).
Setup (once, all inside the repo; see tools/tts/README.md): a venv in tools/tts/.venv and the model files
in tools/tts/models (both git-ignored).
"""

import hashlib
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parents[2]
LINES_TS = ROOT / "src/story/lines.ts"
OUT = ROOT / "public/audio/voice"
MODELS = Path(__file__).resolve().parent / "models"
SAMPLES = Path(__file__).resolve().parent / "samples"

# Who speaks which list, with what voice and speed. Speed 1.0 is a normal human pace.
CAST = {
    "OWNER_LINES": {"speaker": "owner", "voice": "am_michael", "speed": 1.12},
    "CALL_LINES": {"speaker": "ravi", "voice": "am_puck", "speed": 1.05},
    "FREED_LINES": {"speaker": "ravi", "voice": "am_puck", "speed": 0.95},
}
# Single lines: (constant name in lines.ts, cast).
SINGLES = [
    # Muffled cry from behind Ravi's locked door.
    ("HELP_LINE", {"speaker": "ravi", "voice": "am_puck", "speed": 0.9}),
]
# How a caption should be read aloud when the plain text would be read wrong.
SPOKEN = {"4-1-7-9": "four, one, seven, nine"}

CANDIDATES = {
    "owner": ["bm_george", "bm_fable", "am_michael", "am_fenrir", "hm_omega", "hm_psi"],
    "ravi": ["am_puck", "am_adam", "am_echo", "bm_lewis", "hm_omega", "hm_psi"],
}


def read_lines(name: str) -> list[str]:
    src = LINES_TS.read_text()
    m = re.search(rf"export const {name}: readonly string\[\] = \[(.*?)\];", src, re.S)
    if not m:
        sys.exit(f"{name} not found in {LINES_TS}")
    return [json.loads(s) for s in re.findall(r'"(?:[^"\\]|\\.)*"', m.group(1))]


def read_single(name: str) -> str:
    m = re.search(rf'export const {name} = ("(?:[^"\\]|\\.)*");', LINES_TS.read_text())
    if not m:
        sys.exit(f"{name} not found in {LINES_TS}")
    return json.loads(m.group(1))


def to_mp3(wav: Path, mp3: Path) -> None:
    # Mono 64 kbps is plenty for speech and keeps the itch.io zip small.
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-b:a", "64k", str(mp3)],
        check=True,
    )


def speak(kokoro: Kokoro, text: str, voice: str, speed: float, mp3: Path) -> None:
    # "..." reads better to the model as a real pause.
    for written, said in SPOKEN.items():
        text = text.replace(written, said)
    samples, rate = kokoro.create(text.replace("...", "…"), voice=voice, speed=speed, lang="en-us")
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "line.wav"
        sf.write(wav, samples, rate)
        to_mp3(wav, mp3)


def file_id(speaker: str, text: str) -> str:
    return f"{speaker}-{hashlib.sha1(text.encode()).hexdigest()[:8]}"


def main() -> None:
    kokoro = Kokoro(str(MODELS / "kokoro-v1.0.onnx"), str(MODELS / "voices-v1.0.bin"))
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [
        {**cast, "text": t} for name, cast in CAST.items() for t in read_lines(name)
    ] + [{**cast, "text": read_single(name)} for name, cast in SINGLES]
    manifest = {}
    for job in jobs:
        fid = file_id(job["speaker"], job["text"])
        speak(kokoro, job["text"], job["voice"], job["speed"], OUT / f"{fid}.mp3")
        manifest[job["text"]] = f"{fid}.mp3"
        print(f"{fid}.mp3  {job['voice']}  {job['text']}")
    # Drop files from lines that no longer exist.
    keep = set(manifest.values())
    for old in OUT.glob("*.mp3"):
        if old.name not in keep:
            old.unlink()
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")

    if "--samples" in sys.argv:
        SAMPLES.mkdir(exist_ok=True)
        owner_line = read_lines("OWNER_LINES")[0]
        ravi_line = read_lines("CALL_LINES")[1]
        for speaker, voices in CANDIDATES.items():
            line = owner_line if speaker == "owner" else ravi_line
            for v in voices:
                speak(kokoro, line, v, 1.0, SAMPLES / f"{speaker}-{v}.mp3")
                print(f"sample {speaker}-{v}.mp3")


if __name__ == "__main__":
    main()
