"""Prepare une video pour le clipping : telechargement, transcription mot par mot, transcript compact.

Usage : python prep.py <lien YouTube | fichier video> [--model small] [--lang en] [--name nom] [--force]

Ecrit dans projects/<nom>/ :
  project.json    source, titre, duree
  words.json      [{"w": mot, "s": debut, "e": fin}]
  sentences.json  [{"id", "s", "e", "a", "b", "text"}]  (a..b = indices dans words.json)
  transcript.txt  une phrase par ligne : "<id> <mm:ss> <texte>"  -> c'est le seul fichier que Claude lit
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
PROJECTS = os.path.join(ROOT, "projects")


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:50] or "video"


def download(url, name):
    from yt_dlp import YoutubeDL
    with YoutubeDL({"quiet": True, "no_warnings": True}) as y:
        info = y.extract_info(url, download=False)
    title = info.get("title") or "video"
    pdir = os.path.join(PROJECTS, name or slug(title))
    os.makedirs(pdir, exist_ok=True)
    out = os.path.join(pdir, "source.mp4")
    if not os.path.exists(out):
        print("Telechargement...", flush=True)
        opts = {
            "format": "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b[height<=1080]/b",
            "outtmpl": os.path.join(pdir, "source.%(ext)s"), "merge_output_format": "mp4",
            "quiet": True, "no_warnings": True, "noprogress": True, "retries": 10, "fragment_retries": 10,
        }
        with YoutubeDL(opts) as y:
            y.download([url])
    return pdir, out, title, url


def decode_audio(src):
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype("float32") / 32768.0


def transcribe(audio, model_name, lang):
    from faster_whisper import WhisperModel
    last = None
    for device, ctype in (("cuda", "int8_float16"), ("cpu", "int8")):
        try:
            t0 = time.time()
            model = WhisperModel(model_name, device=device, compute_type=ctype)
            segments, info = model.transcribe(audio, language=lang, word_timestamps=True, vad_filter=True, beam_size=5)
            words = []
            for seg in segments:
                for w in seg.words or []:
                    txt = w.word.strip()
                    if txt and words and re.match(r"^[,.'’-]\S", txt):   # ",000", "'Allah" : suite du mot precedent
                        words[-1]["w"] += txt
                        words[-1]["e"] = round(float(w.end), 2)
                    elif txt:
                        words.append({"w": txt, "s": round(float(w.start), 2), "e": round(float(w.end), 2)})
            print(f"Transcription {device} ({model_name}) : {time.time() - t0:.0f} s, langue {info.language}", flush=True)
            return words, info.language
        except Exception as exc:  # pilotes CUDA absents, memoire insuffisante...
            last = exc
            print(f"  {device} indisponible ({type(exc).__name__}), essai suivant", flush=True)
    raise last


def to_sentences(words):
    out, a = [], 0
    for i, w in enumerate(words):
        n = i - a + 1
        gap = words[i + 1]["s"] - w["e"] if i + 1 < len(words) else 99
        end = re.search(r"[.!?][\"')\]]*$", w["w"]) is not None
        if (end and n >= 3) or gap > 0.9 or n >= 26 or (n >= 14 and re.search(r"[,;:]$", w["w"])):
            out.append({"id": len(out), "s": words[a]["s"], "e": w["e"], "a": a, "b": i,
                        "text": " ".join(x["w"] for x in words[a:i + 1])})
            a = i + 1
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("--model", default="small")
    ap.add_argument("--lang", default=None)
    ap.add_argument("--name", default=None)
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()

    if re.match(r"^https?://", a.src):
        pdir, video, title, origin = download(a.src, a.name)
    else:
        video = os.path.abspath(a.src)
        if not os.path.exists(video):
            sys.exit("Fichier introuvable : " + video)
        title = os.path.splitext(os.path.basename(video))[0]
        pdir = os.path.join(PROJECTS, a.name or slug(title))
        os.makedirs(pdir, exist_ok=True)
        origin = video

    wpath = os.path.join(pdir, "words.json")
    if os.path.exists(wpath) and not a.force:
        words = json.load(open(wpath, encoding="utf-8"))
        lang = "?"
    else:
        print("Extraction du son...", flush=True)
        audio = decode_audio(video)
        print("Transcription (Whisper)...", flush=True)
        words, lang = transcribe(audio, a.model, a.lang)
        json.dump(words, open(wpath, "w", encoding="utf-8"), ensure_ascii=False)

    sents = to_sentences(words)
    json.dump(sents, open(os.path.join(pdir, "sentences.json"), "w", encoding="utf-8"), ensure_ascii=False)
    lines = []
    for i, s in enumerate(sents):
        if i and s["s"] - sents[i - 1]["e"] >= 1.5:
            lines.append(f"~{s['s'] - sents[i - 1]['e']:.0f}s")
        lines.append(f"{s['id']} {int(s['s'] // 60):02d}:{int(s['s'] % 60):02d} {s['text']}")
    text = "\n".join(lines) + "\n"
    open(os.path.join(pdir, "transcript.txt"), "w", encoding="utf-8").write(text)

    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video],
                               capture_output=True, text=True).stdout.strip() or 0)
    json.dump({"title": title, "source": video, "origin": origin, "duration": dur, "language": lang},
              open(os.path.join(pdir, "project.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"Projet : {os.path.relpath(pdir, ROOT)}")
    print(f"Duree {dur / 60:.1f} min, {len(words)} mots, {len(sents)} phrases, transcript ~{len(text) // 4} tokens")


if __name__ == "__main__":
    main()
