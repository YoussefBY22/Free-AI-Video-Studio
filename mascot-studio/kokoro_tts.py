"""Synthese vocale Kokoro (locale, CPU, ONNX) : un wav par replique.

Usage : python kokoro_tts.py jobs.json out.json
jobs.json : [{"i": 0, "text": "...", "voice": "af_heart", "speed": 1.0, "out": "l0.wav"}]
Cache dans cache/tts (comme edge). Les instants des mots ne sont pas calcules ici : le serveur les repartit.
"""
import hashlib
import json
import os
import shutil
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache", "tts")
MODEL = os.path.join(HERE, "voices", "kokoro", "kokoro-v1.0.onnx")
VOICES = os.path.join(HERE, "voices", "kokoro", "voices-v1.0.bin")
LANG = {"a": "en-us", "b": "en-gb", "e": "es", "f": "fr-fr", "h": "hi", "i": "it", "j": "ja", "p": "pt-br", "z": "cmn"}


def main():
    os.makedirs(CACHE, exist_ok=True)
    jobs = json.load(open(sys.argv[1], encoding="utf-8"))
    results, kok = {}, None
    for job in jobs:
        i = str(job["i"])
        speed = float(job.get("speed", 1.0))
        key = hashlib.sha1(("kokoro|%s|%s|%s" % (job["voice"], speed, job["text"])).encode("utf-8")).hexdigest()
        c = os.path.join(CACHE, key + ".wav")
        try:
            if os.path.exists(c):
                shutil.copyfile(c, job["out"])
                results[i] = {"ok": True, "cached": True}
                continue
            if kok is None:
                if not (os.path.exists(MODEL) and os.path.exists(VOICES)):
                    raise RuntimeError("modele Kokoro absent (dossier voices/kokoro) : relance l'installation de Kokoro")
                import onnxruntime  # noqa: F401
                from kokoro_onnx import Kokoro
                kok = Kokoro(MODEL, VOICES)
            import soundfile as sf
            t0 = time.time()
            samples, sr = kok.create(job["text"], voice=job["voice"], speed=speed, lang=LANG.get(job["voice"][0], "en-us"))
            sf.write(c + ".part.wav", samples, sr)
            os.replace(c + ".part.wav", c)
            shutil.copyfile(c, job["out"])
            results[i] = {"ok": True, "compute": round(time.time() - t0, 2), "audio": round(len(samples) / sr, 2)}
        except Exception as exc:
            results[i] = {"ok": False, "error": "%s: %s" % (type(exc).__name__, str(exc)[:200])}
    json.dump(results, open(sys.argv[2], "w", encoding="utf-8"))


main()
