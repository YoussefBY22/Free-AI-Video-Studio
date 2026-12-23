"""Voix « Voicebox » = Chatterbox Turbo (modele MIT de Resemble AI), sur le PC, 0 token.
Dit des repliques anglaises avec balises expressives : [laugh] [chuckle] [sigh] [gasp] [cough] [groan] [sniff]
[shush] [clear throat] et d'emotion [angry] [fear] [happy] [surprised] [whispering] [crying] [dramatic]
[narration] [sarcastic] [advertisement].

Usage : voice-env/Scripts/python.exe voicebox_tts.py jobs.json out.json [fils]
jobs.json : [{"i": 0, "text": "...", "voice": "adam", "emotion": "angry", "out": "x.wav"}]
  voice   : nom d'un fichier voices/voicebox/<nom>.wav (echantillon de plus de 5 s) ou "default" (voix integree) ou "moi".
  emotion : facultatif (angry, scared, happy, surprised, whisper...) -> ajoute la balise d'emotion devant,
            sauf si le texte commence deja par une balise.
out.json  : {"0": {"ok": true, "cached": false, "seconds": 12.3, "audio": 4.1}}
Cache dans cache/voicebox : une replique inchangee n'est jamais recalculee.
Poids du modele : ../_outils/voicebox_models/chatterbox-turbo (aucun reseau pendant la generation).
"""
import hashlib
import json
import os
import re
import shutil
import sys
import time

os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")  # jamais de téléchargement ni de mise à jour automatique : le modèle est figé dans _outils/voicebox_models
os.environ.setdefault("DO_NOT_TRACK", "1")

ROOT = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR = os.environ.get("VOICEBOX_MODEL_DIR") or os.path.abspath(os.path.join(ROOT, "..", "_outils", "voicebox_models", "chatterbox-turbo"))
REFS = os.path.join(ROOT, "voices", "voicebox")
CACHE = os.path.join(ROOT, "cache", "voicebox")
EMO_FILE = os.path.join(REFS, "emotions.json")
LEAD_TAG = re.compile(r"^\s*\[(angry|fear|happy|surprised|whispering|crying|dramatic|narration|sarcastic|advertisement|laugh|chuckle|sigh|gasp|cough|groan|sniff|shush|clear throat)\]", re.I)


def emo_params(emotion):
    """Reglages de l'emotion (voices/voicebox/emotions.json, modifiable a la main)."""
    d = json.load(open(EMO_FILE, encoding="utf-8"))
    e = str(emotion or "neutral").lower()
    e = d.get("alias", {}).get(e, e)
    return d["emotions"].get(e) or d["emotions"]["neutral"]


def ref_path(voice, emotion=None):
    if voice in ("default", "", None):
        return None
    fam = emo_params(emotion).get("famille", "neutre")
    if voice == "moi":
        cand = os.path.join(REFS, "moi__%s.wav" % fam)
        return cand if os.path.exists(cand) else os.path.join(ROOT, "voice", "moi.wav")
    for p in (os.path.join(REFS, "%s__%s.wav" % (voice, fam)), os.path.join(REFS, voice + ".wav")):
        if os.path.exists(p):
            return p
    raise RuntimeError("echantillon de voix absent : voices/voicebox/%s.wav" % voice)


TONE = re.compile(r"^\s*\[(angry|fear|happy|surprised|whispering|crying|dramatic|narration|sarcastic|advertisement)\]", re.I)


def prepare_text(job):
    """[ton] [bruit] texte : le bruit automatique (rire, soupir, souffle) vient apres la balise de ton."""
    t = re.sub(r"\s+", " ", job["text"]).strip()
    P = emo_params(job.get("emotion"))
    if P.get("auto") and not re.search(r"\[(laugh|chuckle|sigh|gasp|cough|groan|sniff|shush|clear throat)\]", t) and len(t.split()) >= 4:
        h = int(hashlib.sha1(t.encode("utf-8")).hexdigest()[:6], 16) / 0xFFFFFF   # choix stable : meme replique, meme decision
        if h < float(P.get("rate", 0)):
            m = TONE.match(t)
            t = (t[:m.end()] + " " + P["auto"] + t[m.end():]) if m else P["auto"] + " " + t
    if P.get("tag") and not TONE.match(t):
        t = P["tag"] + " " + t
    return t


def _verrou():
    # 09/12 : un seul Voicebox à la fois sur tout le PC (serveur ou ligne de commande), sinon la mémoire sature
    import msvcrt
    f = open(os.path.join(ROOT, "cache", "voicebox.lock"), "a+")
    while True:
        try:
            f.seek(0); msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1); return f
        except OSError:
            time.sleep(2)

def main():
    _lk = _verrou()
    jobs = json.load(open(sys.argv[1], encoding="utf-8"))
    out_file = sys.argv[2]
    threads = int(sys.argv[3]) if len(sys.argv) > 3 else 6
    os.makedirs(CACHE, exist_ok=True)
    results, todo = {}, []
    for job in jobs:
        try:
            ref = ref_path(job.get("voice"), job.get("emotion"))
            job["_ref"] = ref
            job["_text"] = prepare_text(job)
            tag = "default" if not ref else "%s-%d-%d" % (os.path.basename(ref), os.path.getsize(ref), int(os.path.getmtime(ref)))
            key = hashlib.sha1(("turbo|%s|%s|%s|%s|%s" % (tag, job.get("seed", 0), job["_text"], json.dumps(emo_params(job.get("emotion")), sort_keys=True), job.get("temperature") or "")).encode("utf-8")).hexdigest()
            job["_cache"] = os.path.join(CACHE, key + ".wav")
            if os.path.exists(job["_cache"]):
                shutil.copyfile(job["_cache"], job["out"])
                results[str(job["i"])] = {"ok": True, "cached": True, "seconds": 0}
            else:
                todo.append(job)
        except Exception as exc:
            results[str(job["i"])] = {"ok": False, "error": "%s: %s" % (type(exc).__name__, str(exc)[:200])}
    if todo:
        try:
            import torch
            import soundfile as sf
            from chatterbox.tts_turbo import ChatterboxTurboTTS
            torch.set_num_threads(threads)
            if not os.path.exists(os.path.join(MODEL_DIR, "t3_turbo_v1.safetensors")):
                raise RuntimeError("modele Chatterbox Turbo absent : %s" % MODEL_DIR)
            _orig = torch.load
            torch.load = lambda *a, **k: _orig(*a, **{**k, "map_location": "cpu"})
            try:
                model = ChatterboxTurboTTS.from_local(MODEL_DIR, "cpu")
            finally:
                torch.load = _orig
        except Exception as exc:
            for job in todo:
                results[str(job["i"])] = {"ok": False, "error": "moteur Voicebox indisponible : %s: %s" % (type(exc).__name__, str(exc)[:160])}
            json.dump(results, open(out_file, "w", encoding="utf-8"))
            return
        todo.sort(key=lambda j: str(j["_ref"]))   # une seule preparation de voix par echantillon
        current = object()
        for job in todo:
            t0 = time.time()
            try:
                if job["_ref"] != current:
                    if job["_ref"]:
                        model.prepare_conditionals(job["_ref"])
                    else:
                        model.conds = _builtin(model)
                    current = job["_ref"]
                torch.manual_seed(int(job.get("seed", 0)))
                with torch.inference_mode():
                    P = emo_params(job.get("emotion"))
                    wav = model.generate(job["_text"], temperature=float(job.get("temperature") or P["temperature"]), top_p=float(P["top_p"]), repetition_penalty=float(P["repetition_penalty"]))
                audio = wav.squeeze().cpu().numpy()
                tmp = job["_cache"] + ".part.wav"
                sf.write(tmp, audio, model.sr, subtype="PCM_16")
                os.replace(tmp, job["_cache"])
                shutil.copyfile(job["_cache"], job["out"])
                results[str(job["i"])] = {"ok": True, "cached": False, "seconds": round(time.time() - t0, 1), "said": job["_text"], "audio": round(len(audio) / model.sr, 2)}
            except Exception as exc:
                results[str(job["i"])] = {"ok": False, "error": "%s: %s" % (type(exc).__name__, str(exc)[:160])}
            json.dump(results, open(out_file, "w", encoding="utf-8"))
    json.dump(results, open(out_file, "w", encoding="utf-8"))


_BUILTIN = None


def _builtin(model):
    global _BUILTIN
    if _BUILTIN is None:
        from chatterbox.tts_turbo import Conditionals
        _BUILTIN = Conditionals.load(os.path.join(MODEL_DIR, "conds.pt"), map_location="cpu").to("cpu")
    return _BUILTIN


main()
