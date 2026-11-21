"""Synthese vocale edge-tts : un mp3 par replique + l'instant de chaque mot.

Usage : python tts.py jobs.json out.json
jobs.json : [{"i": 0, "text": "...", "voice": "en-US-AndrewNeural", "rate": "+0%", "pitch": "+0Hz", "out": "l0.mp3"}]

Chaque replique reussie est gardee dans cache/tts : une replique inchangee n'est jamais redemandee.
"""
import asyncio
import hashlib
import json
import os
import shutil
import sys

import edge_tts

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache", "tts")
ATTEMPTS = 4


async def synth(job, mp3):
    com = edge_tts.Communicate(
        job["text"], job["voice"], rate=job.get("rate", "+0%"), pitch=job.get("pitch", "+0Hz"),
        boundary="WordBoundary", connect_timeout=12, receive_timeout=25,
    )
    words = []
    with open(mp3, "wb") as f:
        async for chunk in com.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                s = chunk["offset"] / 1e7
                words.append({"w": chunk["text"], "s": round(s, 3), "e": round(s + chunk["duration"] / 1e7, 3)})
    if os.path.getsize(mp3) < 500:
        raise RuntimeError("audio vide")
    return words


async def one(job, sem, results):
    key = hashlib.sha1("|".join([job["voice"], job.get("rate", ""), job.get("pitch", ""), job["text"]]).encode("utf-8")).hexdigest()
    c_mp3, c_json = os.path.join(CACHE, key + ".mp3"), os.path.join(CACHE, key + ".json")
    if os.path.exists(c_mp3) and os.path.exists(c_json):
        try:   # un cache abime ou en cours d'ecriture ne doit jamais faire echouer toutes les repliques
            words = json.load(open(c_json, encoding="utf-8"))
            shutil.copyfile(c_mp3, job["out"])
            results[str(job["i"])] = {"ok": True, "cached": True, "words": words}
            return
        except Exception:
            pass
    async with sem:
        err = ""
        for attempt in range(ATTEMPTS):
            try:
                tmp = c_mp3 + ".part"
                words = await asyncio.wait_for(synth(job, tmp), 45)   # jamais bloque sans fin si le service ne repond plus
                os.replace(tmp, c_mp3)
                json.dump(words, open(c_json, "w", encoding="utf-8"))
                shutil.copyfile(c_mp3, job["out"])
                results[str(job["i"])] = {"ok": True, "words": words, "attempts": attempt + 1}
                return
            except Exception as exc:  # reseau instable, service sature...
                err = f"{type(exc).__name__}: {str(exc)[:160]}"
                await asyncio.sleep(1.5 * (attempt + 1))
        results[str(job["i"])] = {"ok": False, "error": err}


async def main():
    os.makedirs(CACHE, exist_ok=True)
    jobs = json.load(open(sys.argv[1], encoding="utf-8"))
    results = {}
    sem = asyncio.Semaphore(2)
    async def safe(j):
        try:
            await one(j, sem, results)
        except Exception as exc:
            results[str(j["i"])] = {"ok": False, "error": f"{type(exc).__name__}: {str(exc)[:160]}"}
    await asyncio.gather(*(safe(j) for j in jobs))
    json.dump(results, open(sys.argv[2], "w", encoding="utf-8"))


asyncio.run(main())
