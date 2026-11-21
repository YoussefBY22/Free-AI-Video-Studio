"""Choix des moments SANS Claude (0 token) + paquet de publication par regles.

Usage :
  python pick.py <projet> [--count 7] [--min 20] [--max 60]     ecrit projects/<projet>/edits.json
  python pick.py <projet> --pub [--clip c1] [--force]            ecrit / complete projects/<projet>/publications.json

Methode : fenetres de phrases (20 a 60 s) qui commencent et finissent sur une phrase complete, notees sur
  - l'energie sonore (volume de la voix, mesure sur le son decode par ffmpeg),
  - le debit de parole (mots par seconde),
  - les mots forts (strong_words.json : chiffres, secret, never, mistake, questions...),
  - la duree (plus proche de 35 s = mieux), le depart (pas de "and", "but"...) et la chute (phrase conclue).
Les fenetres retenues ne se chevauchent pas. Le format de sortie est celui que Claude ecrit (voir le skill /clip).
"""
import argparse
import json
import os
import re
import subprocess
import time

import numpy as np

ROOT = os.path.dirname(os.path.abspath(__file__))
PROJECTS = os.path.join(ROOT, "projects")
CFG = json.load(open(os.path.join(ROOT, "strong_words.json"), encoding="utf-8"))
STRONG = set(CFG["words"])
PHRASES = CFG["phrases"]
FILLERS = set(CFG["fillers"])
CONNECT = {"and", "but", "so", "because", "which", "then", "also", "or", "plus", "cause", "yet", "although", "however", "anyway"}
SOFT_REF = {"it", "this", "that", "they", "he", "she", "those", "these"}
GREET = re.compile(r"assalam|welcome|hello|hi guys|subscribe|like and|sponsor|link in|bismillah|thanks for watching", re.I)
STOP = set("""the a an and or but if of to in on at for with from by as is are was were be been being it this that these those i you he she we they
me my your our their his her its not no yes do does did have has had will would can could should just so very really more most some any all
about into than then there here what when where who which how why also like get got going go one two out up down over only even still too much many
because know think want need make say said let them him us""".split())
END = re.compile(r"[.!?][\"')\]]*$")


def words_of(text):
    return re.findall(r"[\w$'’%-]+", text.lower())


def strong_hits(text):
    low = text.lower()
    hits = [w for w in (x.strip("'’-") for x in words_of(text)) if w in STRONG]
    hits += [p.strip() for p in PHRASES if p in low]
    return hits


def strong_score(text):
    n = len(strong_hits(text))
    if re.search(r"\d|\$|%", text):
        n += 1
    if text.rstrip().endswith("?"):
        n += 1
    return n


def default_hook(sents, clip):
    """Premiere phrase forte du clip, sans les mots de remplissage du debut, coupee a 6 mots."""
    rm = set(clip.get("remove", []))
    ids = [i for i in range(clip["from"], clip["to"] + 1) if i not in rm]
    if not ids:
        return ""
    pick_i = next((i for i in ids if strong_score(sents[i]["text"]) > 0), ids[0])
    toks = sents[pick_i]["text"].split()
    while len(toks) > 3 and re.sub(r"\W", "", toks[0]).lower() in FILLERS:
        toks.pop(0)
    h = " ".join(toks[:6]).rstrip(",;:- ")
    if len(toks) > 6:
        h = h.rstrip(".")
    return h


def energy_db(src, hop=0.25):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.int16).astype("float32") / 32768.0
    n = int(8000 * hop)
    k = len(a) // n
    if k == 0:
        return np.zeros(1), hop
    rms = np.sqrt((a[: k * n].reshape(k, n) ** 2).mean(axis=1) + 1e-10)
    return 20 * np.log10(rms), hop


def pick(proj, count, dmin, dmax):
    pdir = os.path.join(PROJECTS, proj)
    P = json.load(open(os.path.join(pdir, "project.json"), encoding="utf-8"))
    sents = json.load(open(os.path.join(pdir, "sentences.json"), encoding="utf-8"))
    t0 = time.time()
    db, hop = energy_db(P["source"])
    voiced = db[db > np.percentile(db, 30)]
    med = float(np.median(voiced)) if len(voiced) else float(np.median(db))
    N = len(sents)
    S = []
    for s in sents:
        a = int(s["s"] / hop)
        b = max(a + 1, int(s["e"] / hop))
        seg = db[a:b] if a < len(db) else np.array([med])
        S.append({"dur": s["e"] - s["s"], "n": s["b"] - s["a"] + 1, "strong": strong_score(s["text"]),
                  "db": float(seg.mean()) if len(seg) else med, "peak": float(seg.max()) if len(seg) else med})
    ok_start = [i == 0 or END.search(sents[i - 1]["text"].strip()) is not None for i in range(N)]
    cands = []
    for i in range(N):
        first = words_of(sents[i]["text"])[:1]
        if not ok_start[i] or (first and first[0] in CONNECT):
            continue
        for j in range(i, N):
            d = sents[j]["e"] - sents[i]["s"]
            if d > dmax:
                break
            if d < dmin or not END.search(sents[j]["text"].strip()):
                continue
            seg = S[i: j + 1]
            n = sum(x["n"] for x in seg)
            wdur = np.array([max(0.05, x["dur"]) for x in seg])
            e_mean = float((np.array([x["db"] for x in seg]) * wdur).sum() / wdur.sum()) - med
            e_peak = float(max(x["peak"] for x in seg)) - med
            rate = n / float(wdur.sum())
            hits = sum(x["strong"] for x in seg)
            text_all = " ".join(sents[k]["text"] for k in range(i, j + 1))
            pen = 0.0
            if GREET.search(text_all):
                pen += 0.25
            if first and first[0] in SOFT_REF:
                pen += 0.1
            if re.search(r"\b(next|in a moment|let's see|we will see|coming up)\b", sents[j]["text"], re.I):
                pen += 0.15
            q = 0.1 if (strong_score(sents[i]["text"]) > 0) else 0.0
            cands.append({"i": i, "j": j, "dur": d, "e": e_mean, "pk": e_peak, "rate": rate, "dens": hits / max(1.0, n / 100.0),
                          "pen": pen, "q": q})
    if not cands:
        raise SystemExit("Aucune fenetre ne convient (essaie une duree plus large).")

    def pct(vals):
        order = np.argsort(np.argsort(vals))
        return order / max(1, len(vals) - 1)
    pe = pct([c["e"] + 0.3 * c["pk"] for c in cands])
    pd_ = pct([c["dens"] for c in cands])
    for c, e, d in zip(cands, pe, pd_):
        rate_s = max(0.0, 1 - abs(c["rate"] - 3.0) / 3.0)
        dur_s = max(0.0, 1 - abs(c["dur"] - 35.0) / 35.0)
        c["score"] = 0.32 * e + 0.32 * d + 0.14 * rate_s + 0.12 * dur_s + c["q"] - c["pen"]
    cands.sort(key=lambda c: -c["score"])
    chosen, used = [], []
    for c in cands:
        if any(not (c["j"] < u[0] or c["i"] > u[1]) for u in used):
            continue
        chosen.append(c)
        used.append((c["i"], c["j"]))
        if len(chosen) >= count:
            break
    top = max(c["score"] for c in chosen)
    med_score = float(np.median([c["score"] for c in cands]))
    clips = []
    for n, c in enumerate(chosen, 1):
        clip = {"from": c["i"], "to": c["j"]}
        hook = default_hook(sents, clip)
        score = max(1, min(10, round(5 + 5 * (c["score"] - med_score) / max(1e-6, top - med_score))))
        hits = []
        for k in range(c["i"], c["j"] + 1):
            hits += strong_hits(sents[k]["text"])
        hits = list(dict.fromkeys(hits))[:4]
        why = ["voix plus forte que la moyenne" if c["e"] > 1.0 else "voix soutenue", f"débit {c['rate']:.1f} mots/s"]
        if hits:
            why.append("mots forts : " + ", ".join(hits))
        if sents[c["i"]]["text"].strip().endswith("?"):
            why.append("commence par une question")
        why.append("début et fin sur des phrases complètes")
        title = " ".join(hook.split()[:5]).strip(" ?.!,") or f"Clip {n}"
        clips.append({"title": title, "from": c["i"], "to": c["j"], "hook": hook, "captionStyle": "bold", "layout": "blur",
                      "score": score, "why": "Choisi par règles sur ton PC : " + " ; ".join(why) + f" ({c['dur']:.0f} s).",
                      "by": "PC (local)", "id": f"c{n}"})
    edits = {"by": "PC (local)", "picker": {"count": count, "min": dmin, "max": dmax, "seconds": round(time.time() - t0, 1)}, "clips": clips}
    f = os.path.join(pdir, "edits.json")
    if os.path.exists(f):
        open(os.path.join(pdir, "edits.backup.json"), "w", encoding="utf-8").write(open(f, encoding="utf-8").read())
    json.dump(edits, open(f, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"{len(clips)} clip(s) choisis en {time.time() - t0:.1f} s sur {len(cands)} fenetres (0 token)", flush=True)
    return edits


def keywords(text, k=5):
    freq = {}
    for w in words_of(text):
        w = w.strip("'’-$%")
        if len(w) >= 4 and w not in STOP and not w.isdigit() and "'" not in w and "’" not in w:
            freq[w] = freq.get(w, 0) + 1
    return [w for w, _ in sorted(freq.items(), key=lambda x: (-x[1], -len(x[0])))[:k]]


def trim(t, n):
    t = t.strip().rstrip(",;: ")
    if len(t) <= n:
        return t
    return t[:n].rsplit(" ", 1)[0].rstrip(",;:.- ") + "…"


def cap(t):
    return t[:1].upper() + t[1:] if t else t


def publication(proj, clip, sents):
    rm = set(clip.get("remove", []))
    ids = [i for i in range(clip["from"], clip["to"] + 1) if i not in rm]
    texts = [sents[i]["text"].strip() for i in ids]
    full = " ".join(texts)
    hook = clip.get("hook")
    if hook is None:
        hook = default_hook(sents, clip)
    kw = keywords(full)
    titles = []
    if hook:
        titles.append(cap(trim(hook.rstrip(".,"), 60)))
    titles.append(cap(f"The truth about {kw[0]} and {kw[1]}") if len(kw) >= 2 else cap(f"What nobody tells you about {kw[0]}") if kw else cap(clip.get("title") or "Clip"))
    other = next((t for t in texts if strong_score(t) > 0 and trim(t, 70) not in titles and t != hook), None) or clip.get("title")
    if other:
        titles.append(cap(trim(other, 70)))
    titles = list(dict.fromkeys(titles))
    base = titles[0] if titles else "Clip"
    while len(titles) < 3:
        titles.append(f"{base} ({len(titles) + 1})")
    desc = trim(" ".join(texts[:2]), 220)
    src = proj.get("origin") or ""
    description = desc + "\n\nSource : " + proj.get("title", "") + (" " + src if src else "")
    return {"titles": titles[:3], "description": description, "hashtags": " ".join(["#shorts"] + [f"#{w}" for w in kw[:4]]),
            "by": "règles (PC, 0 token)"}


def make_pub(proj_name, only=None, force=False):
    pdir = os.path.join(PROJECTS, proj_name)
    P = json.load(open(os.path.join(pdir, "project.json"), encoding="utf-8"))
    sents = json.load(open(os.path.join(pdir, "sentences.json"), encoding="utf-8"))
    clips = json.load(open(os.path.join(pdir, "edits.json"), encoding="utf-8"))["clips"]
    f = os.path.join(pdir, "publications.json")
    cur = json.load(open(f, encoding="utf-8")) if os.path.exists(f) else {}
    for c in clips:
        key = c.get("id")
        if not key or (only and key != only) or (key in cur and not force):
            continue
        if 0 <= c["from"] <= c["to"] < len(sents):
            cur[key] = publication(P, c, sents)
    json.dump(cur, open(f, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    return cur


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--count", type=int, default=7)
    ap.add_argument("--min", type=float, default=20)
    ap.add_argument("--max", type=float, default=60)
    ap.add_argument("--pub", action="store_true")
    ap.add_argument("--clip")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    if a.pub:
        make_pub(a.project, a.clip, a.force)
        print("publications.json a jour")
    else:
        pick(a.project, max(1, min(30, a.count)), max(8.0, a.min), max(a.min + 5, a.max))
