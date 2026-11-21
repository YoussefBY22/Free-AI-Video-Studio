"""Retrouve l'instant de chaque mot dans un enregistrement de voix (Whisper, sur le PC, 0 token).

Usage : python align.py enregistrement.wav sortie.json [fils] [texte attendu]
sortie.json : {"words": [{"w": "Hello", "s": 0.12, "e": 0.48}], "seconds": 7.1, "device": "cpu"}
Le texte attendu aide Whisper a reconnaitre les bons mots (noms propres, chiffres).
"""
import json
import os
import subprocess
import sys
import time

import numpy as np

from faster_whisper import WhisperModel


def batch():
    # plusieurs fichiers d'un coup (voix clonee) : python align.py --batch liste.json sortie.json [fils]
    jobs = json.load(open(sys.argv[2], encoding="utf-8"))
    threads = int(sys.argv[4]) if len(sys.argv) > 4 else 4
    model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=threads)
    res = {}
    for job in jobs:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", job["wav"], "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True, check=True).stdout
        audio = np.frombuffer(raw, dtype=np.int16).astype("float32") / 32768.0
        segments, _ = model.transcribe(audio, language="en", word_timestamps=True, beam_size=5, initial_prompt=job.get("text", "")[:900], condition_on_previous_text=False)
        res[str(job["i"])] = [{"w": w.word.strip(), "s": round(float(w.start), 3), "e": round(float(w.end), 3)} for seg in segments for w in (seg.words or []) if w.word.strip()]
    json.dump(res, open(sys.argv[3], "w", encoding="utf-8"))


def main():
    if sys.argv[1] == "--batch":
        return batch()
    src, out = sys.argv[1], sys.argv[2]
    threads = int(sys.argv[3]) if len(sys.argv) > 3 else 4
    prompt = sys.argv[4][:900] if len(sys.argv) > 4 else None
    # decodage par ffmpeg (le decodeur integre de faster-whisper ne marche pas avec la version de PyAV de ce PC)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True, check=True).stdout
    audio = np.frombuffer(raw, dtype=np.int16).astype("float32") / 32768.0
    last = None
    for device, ctype in (("cuda", "int8_float16"), ("cpu", "int8")):
        try:
            t0 = time.time()
            model = WhisperModel("small", device=device, compute_type=ctype, cpu_threads=threads)
            segments, _ = model.transcribe(audio, language=(os.environ.get("ALIGN_LANG") or "en"), word_timestamps=True, vad_filter=True, beam_size=5,
                                           initial_prompt=prompt, condition_on_previous_text=False)
            words = []
            for seg in segments:
                for w in seg.words or []:
                    txt = w.word.strip()
                    if txt:
                        words.append({"w": txt, "s": round(float(w.start), 3), "e": round(float(w.end), 3)})
            json.dump({"words": words, "seconds": round(time.time() - t0, 1), "device": device}, open(out, "w", encoding="utf-8"))
            return
        except Exception as exc:  # pilotes CUDA absents, memoire insuffisante...
            last = exc
    raise last


main()
