"""Dictee vocale : transcrit un court enregistrement (webm, ogg, wav...) avec Whisper, sur le PC, 0 token.

Usage : python dictee.py enregistrement.webm sortie.json
sortie.json : {"text": "...", "language": "fr", "seconds": 3.2}
La langue est detectee toute seule (francais attendu).
"""
import json
import subprocess
import sys
import time

import numpy as np

from faster_whisper import WhisperModel

src, out = sys.argv[1], sys.argv[2]
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True, check=True).stdout
audio = np.frombuffer(raw, dtype=np.int16).astype("float32") / 32768.0
t0 = time.time()
model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4)
segments, info = model.transcribe(audio, vad_filter=True, beam_size=5, condition_on_previous_text=False)
text = " ".join(s.text.strip() for s in segments).strip()
json.dump({"text": text, "language": info.language, "seconds": round(time.time() - t0, 1)}, open(out, "w", encoding="utf-8"), ensure_ascii=False)
