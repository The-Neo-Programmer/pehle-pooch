"""Pehle Poocho speech bake-off.
Runs every clip in ./clips through Sarvam (two modes) and Groq Whisper and saves results.json.
Keys are read from environment variables only. Never paste them into chat or files.

Setup (once):   pip install sarvamai requests
Windows (PowerShell):  $env:SARVAM_API_KEY="..."; $env:GROQ_API_KEY="..."
Mac/Linux:             export SARVAM_API_KEY=...; export GROQ_API_KEY=...
Run:            python bakeoff.py
Clip names:     bn-01.m4a ... bn-10.m4a, en-01.m4a ... en-04.m4a, mix-01.m4a ... mix-04.m4a
                noisy takes: bn-01-noisy.m4a etc. Any of m4a, mp3, wav, ogg, flac, aac works.
Each clip must be 30 seconds or shorter.
"""
import json, os, sys, time, pathlib

CLIPS = pathlib.Path(__file__).parent / "clips"
if not CLIPS.exists():
    CLIPS = pathlib.Path("clips")
EXT = {".m4a", ".mp3", ".wav", ".ogg", ".flac", ".aac"}
files = sorted(p for p in CLIPS.iterdir() if p.suffix.lower() in EXT)
if not files:
    sys.exit(f"No audio files found in {CLIPS.resolve()}")

sarvam_key = os.environ.get("SARVAM_API_KEY")
groq_key = os.environ.get("GROQ_API_KEY")
providers = []
if sarvam_key:
    from sarvamai import SarvamAI
    client = SarvamAI(api_subscription_key=sarvam_key)
    def sarvam(mode):
        def run(path, lang):
            with open(path, "rb") as f:
                r = client.speech_to_text.transcribe(file=f, model="saaras:v4", mode=mode)
            return r.transcript
        return run
    providers += [("sarvam-transcribe", sarvam("transcribe")), ("sarvam-codemix", sarvam("codemix"))]
if groq_key:
    import requests
    def groq(path, lang):
        data = {"model": "whisper-large-v3", "response_format": "json"}
        data["language"] = "en" if lang == "en" else "bn"
        with open(path, "rb") as f:
            r = requests.post("https://api.groq.com/openai/v1/audio/transcriptions",
                              headers={"Authorization": f"Bearer {groq_key}"},
                              data=data, files={"file": (path.name, f)}, timeout=60)
        r.raise_for_status()
        time.sleep(3.5)  # stay under the free-tier request limit
        return r.json()["text"]
    providers.append(("groq-whisper-v3", groq))
if not providers:
    sys.exit("Set SARVAM_API_KEY and/or GROQ_API_KEY first.")

results = []
for p in files:
    clip_id = p.stem.replace("-noisy", "")
    lang = clip_id.split("-")[0]
    for name, fn in providers:
        t0 = time.time()
        try:
            text, err = fn(p, lang), None
        except Exception as e:  # keep going, record the failure
            text, err = "", f"{type(e).__name__}: {str(e)[:200]}"
        row = {"clip": p.name, "id": clip_id, "noisy": "-noisy" in p.stem, "provider": name,
               "seconds": round(time.time() - t0, 2), "transcript": text, "error": err}
        results.append(row)
        print(f"{p.name:18} {name:18} {row['seconds']:5.1f}s  {text[:70] or err}")

pathlib.Path("results.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"\nSaved results.json with {len(results)} rows. Send that file to whoever is helping you tune the app.")
