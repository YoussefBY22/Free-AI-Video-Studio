"""Voix clonee (Chatterbox, sur le PC, 0 token) : dit un texte avec le timbre de l'echantillon voice/moi.wav.

Usage : voice-env/Scripts/python clone.py jobs.json out.json [fils]
jobs.json : [{"i": 0, "text": "...", "out": "x.wav", "exaggeration": 0.5}]
out.json  : {"0": {"ok": true, "cached": false, "seconds": 41.2}}
Chaque replique reussie est gardee dans cache/clone : une replique inchangee n'est jamais recalculee.
A lancer avec le Python de voice-env (environnement separe du reste du studio).
"""
import hashlib
import json
import os
import shutil
import sys
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(ROOT, "voice", "moi.wav")
CACHE = os.path.join(ROOT, "cache", "clone")


def main():
    jobs = json.load(open(sys.argv[1], encoding="utf-8"))
    out_file = sys.argv[2]
    threads = int(sys.argv[3]) if len(sys.argv) > 3 else 6
    if not os.path.exists(REF):
        raise SystemExit("Echantillon de voix absent : voice/moi.wav")
    os.makedirs(CACHE, exist_ok=True)
    ref_tag = f"{os.path.getsize(REF)}-{int(os.path.getmtime(REF))}"
    results, todo = {}, []
    for job in jobs:
        key = hashlib.sha1("|".join([ref_tag, str(job.get("exaggeration", 0.5)), job["text"]]).encode("utf-8")).hexdigest()
        job["cache"] = os.path.join(CACHE, key + ".wav")
        if os.path.exists(job["cache"]):
            shutil.copyfile(job["cache"], job["out"])
            results[str(job["i"])] = {"ok": True, "cached": True, "seconds": 0}
        else:
            todo.append(job)
    if todo:
        import torch
        import torchaudio
        from chatterbox.tts import ChatterboxTTS
        torch.set_num_threads(threads)
        model = ChatterboxTTS.from_pretrained(device="cpu")
        for job in todo:
            t0 = time.time()
            try:
                wav = model.generate(job["text"], audio_prompt_path=REF, exaggeration=float(job.get("exaggeration", 0.5)), cfg_weight=0.5)
                tmp = job["cache"] + ".part.wav"
                torchaudio.save(tmp, wav, model.sr)
                os.replace(tmp, job["cache"])
                shutil.copyfile(job["cache"], job["out"])
                results[str(job["i"])] = {"ok": True, "cached": False, "seconds": round(time.time() - t0, 1)}
            except Exception as exc:
                results[str(job["i"])] = {"ok": False, "error": f"{type(exc).__name__}: {str(exc)[:160]}"}
            json.dump(results, open(out_file, "w", encoding="utf-8"))
    json.dump(results, open(out_file, "w", encoding="utf-8"))


main()
