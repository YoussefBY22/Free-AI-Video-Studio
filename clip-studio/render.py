"""Rend les clips decrits dans projects/<nom>/edits.json.

Usage : python render.py <nom du projet> [--only 2] [--draft]

edits.json (ecrit par Claude ou par l'interface) :
{"clips": [{"title": "Pick one skill", "from": 41, "to": 47, "remove": [44], "hook": "STOP SWITCHING IDEAS",
            "layout": "blur", "score": 8, "why": "..."}]}
  from / to     numeros de phrases de transcript.txt (inclus)      remove : phrases retirees a l'interieur
  skip/skip_end nombre de mots retires au debut / a la fin
  drop_words    indices de mots (words.json) retires un par un
  trim_start_ms / trim_end_ms  reglage fin du debut / de la fin (positif = on garde plus, negatif = on coupe)
  text          {"<indice du mot>": "correction"} pour corriger un sous-titre
  captions      false pour ne pas incruster les sous-titres
  hook          accroche en haut pendant les 3 premieres secondes ; absente = premiere phrase forte du clip (6 mots) ; "" = aucune
  captionStyle  "bold" (mot par mot jaune, defaut), "clean" (blanc sobre, deux lignes) ou "karaoke" (mot courant en couleur)
  cover         false pour ne pas mettre la couverture sur les 5 premieres images (sinon : image du clip + accroche en gros)
  coverText     texte de la couverture (defaut : l'accroche, sinon le titre)
  layout        "blur" (image entiere sur fond flou, defaut) ou "crop" (recadrage central plein ecran)
  sounds        [{"file": "pop.mp3", "at": 3.2, "dur": 1.5, "volume": 0.8}]  (dossier sounds/, temps dans le clip ; dur = duree gardee)
  cuts          [[debut, fin]] passages rognes, en secondes de la video d'origine
  texts         [{"text": "WAIT FOR IT", "at": 2.0, "dur": 3.0, "pos": "top"}]  (pos : top, middle, bottom)
  intro / outro fichiers du dossier clip-studio/extras/ colles avant / apres

Les coupes sont calees sur les mots ; une coupe ne mord jamais sur le mot voisin ; les silences de plus de
0,7 s sont raccourcis. Le resultat de chaque rendu est note dans clips/render.json.
"""
import argparse
import json
import os
import re
import subprocess
import time

from pick import default_hook

ROOT = os.path.dirname(os.path.abspath(__file__))
SOUNDS = os.path.join(os.path.dirname(ROOT), "sounds")
EXTRAS = os.path.join(ROOT, "extras")
HOOK_SECONDS = 3.0
COVER_FRAMES = 5
PAD_IN, PAD_OUT = 0.10, 0.22       # marge voulue avant le premier mot / apres le dernier
GAP_MAX, GAP_KEEP = 0.7, 0.16      # silence a raccourcir / marge gardee de chaque cote
UPPER = True
YELLOW = "&H3DD8FF&"               # ASS = BGR
KARAOKE = "&H4A7DFF&"              # orange
STYLES = {"bold": (3, 18), "clean": (8, 40), "karaoke": (6, 30)}   # mots et lettres maximum par groupe


def kept_words(clip, sents):
    rm, drop = set(clip.get("remove", [])), set(clip.get("drop_words", []))
    kept = [k for i in range(clip["from"], clip["to"] + 1) if i not in rm for k in range(sents[i]["a"], sents[i]["b"] + 1)]
    kept = kept[clip.get("skip", 0): len(kept) - clip.get("skip_end", 0)]
    return [k for k in kept if k not in drop]


def keep_ranges(clip, sents, words, total):
    kept = kept_words(clip, sents)
    if not kept:
        raise ValueError("clip vide")

    def lead(k):   # marge avant le mot k, sans mordre sur le mot d'avant
        prev_e = words[k - 1]["e"] if k > 0 else 0.0
        return min(PAD_IN, max(0.03, (words[k]["s"] - prev_e) * 0.6))

    def tail(k):   # marge apres le mot k, sans mordre sur le mot d'apres
        nxt_s = words[k + 1]["s"] if k + 1 < len(words) else total
        return min(PAD_OUT, max(0.06, (nxt_s - words[k]["e"]) * 0.6))

    ranges = []
    start = words[kept[0]]["s"] - lead(kept[0]) - clip.get("trim_start_ms", 0) / 1000.0
    for k, nxt in zip(kept, kept[1:]):
        gap = words[nxt]["s"] - words[k]["e"]
        if nxt != k + 1 or gap > GAP_MAX:
            jump = nxt != k + 1
            ranges.append((start, words[k]["e"] + (tail(k) if jump else GAP_KEEP)))
            start = words[nxt]["s"] - (lead(nxt) if jump else GAP_KEEP)
    ranges.append((start, words[kept[-1]]["e"] + tail(kept[-1]) + clip.get("trim_end_ms", 0) / 1000.0))
    ranges = [(max(0.0, s), min(total, e)) for s, e in ranges if e - s > 0.02]
    merged = [list(ranges[0])]
    for s, e in ranges[1:]:
        if s <= merged[-1][1] + 0.02:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    # passages rognes a la main (temps de la video d'origine)
    cuts = [c for c in clip.get("cuts", []) if c[1] > c[0]]
    if cuts:
        out = []
        for s, e in merged:
            segs = [[s, e]]
            for cs, ce in cuts:
                nxt = []
                for a, b in segs:
                    if ce <= a or cs >= b:
                        nxt.append([a, b]); continue
                    if cs - a > 0.03:
                        nxt.append([a, cs])
                    if b - ce > 0.03:
                        nxt.append([ce, b])
                segs = nxt
            out.extend(segs)
        merged = out
        kept = [k for k in kept if not any(cs <= (words[k]["s"] + words[k]["e"]) / 2 < ce for cs, ce in cuts)]
        if not merged:
            raise ValueError("clip vide apres les coupes")
    return merged, kept


def remap(t, ranges):
    out = 0.0
    for s, e in ranges:
        if t < s:
            return out
        if t <= e:
            return out + (t - s)
        out += e - s
    return out


def ts(t):
    t = max(0.0, t)
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def clean(w):
    w = w.replace("{", "(").replace("}", ")").replace("\\", "/")
    return w.upper() if UPPER else w


def make_ass(path, clip, ranges, kept, words, layout, duration, hook=""):
    margin_cap = 400 if layout == "blur" else 470
    fixes = clip.get("text", {})
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Arial Black,88,&H00FFFFFF,&H00FFFFFF,&H00100A0A,&H80000000,-1,0,0,0,100,100,0,0,1,7,3,2,70,70,{margin_cap},1
Style: Clean,Arial,66,&H00FFFFFF,&H00FFFFFF,&H00000000,&H90000000,-1,0,0,0,100,100,0,0,1,4,2,2,90,90,{margin_cap},1
Style: Hook,Arial Black,60,&H00101010,&H00101010,&H003DD8FF,&H003DD8FF,-1,0,0,0,100,100,0,0,3,14,0,8,90,90,400,1
Style: Free,Arial Black,72,&H00FFFFFF,&H00FFFFFF,&H00100A0A,&H80000000,-1,0,0,0,100,100,0,0,1,7,3,5,60,60,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    if hook:
        ev.append(f"Dialogue: 1,{ts(0)},{ts(min(HOOK_SECONDS, duration))},Hook,,0,0,0,,{clean(hook)}")
    for tx in clip.get("texts", []):   # textes libres places a la main
        if not str(tx.get("text", "")).strip():
            continue
        a = max(0.0, float(tx.get("at", 0)))
        b = min(duration, a + max(0.2, float(tx.get("dur", 2))))
        y = {"top": 330, "middle": 960, "bottom": 1650}.get(tx.get("pos", "top"), 330)
        ev.append(f"Dialogue: 2,{ts(a)},{ts(b)},Free,,0,0,0,,{{\\an5\\pos(540,{y})}}{clean(str(tx['text']))}")
    style = clip.get("captionStyle", "bold")
    if style not in STYLES:
        style = "bold"
    max_w, max_c = STYLES[style]
    chunks, cur = [], []
    if clip.get("captions", True):
        for n, k in enumerate(kept):
            w = words[k]
            raw = fixes.get(str(k), w["w"])
            if not raw.strip():
                continue
            s, e = remap(w["s"], ranges), remap(w["e"], ranges)
            if n and re.match(r"^[,.'’-]\S", raw):   # ",000" ou "'Allah" : suite du mot precedent
                tgt = cur if cur else (chunks[-1] if chunks else None)
                if tgt:
                    tgt[-1] = (tgt[-1][0] + clean(raw), tgt[-1][1], max(e, tgt[-1][2]))
                    continue
            gap = s - cur[-1][2] if cur else 0
            if cur and (len(cur) >= max_w or sum(len(x[0]) + 1 for x in cur) + len(raw) > max_c or gap > 0.5):
                chunks.append(cur); cur = []
            cur.append((clean(raw), s, max(e, s + 0.05)))
            if re.search(r"[.!?,;:]$", raw):
                chunks.append(cur); cur = []
        if cur:
            chunks.append(cur)
    for ci, ch in enumerate(chunks):
        nxt = chunks[ci + 1][0][1] if ci + 1 < len(chunks) else duration
        end_chunk = min(ch[-1][2] + 0.35, nxt)
        for wi, (txt, s, e) in enumerate(ch):
            stop = ch[wi + 1][1] if wi + 1 < len(ch) else end_chunk
            if stop <= s:
                continue
            if style == "clean":   # tout le groupe en blanc, sur deux lignes, pendant la duree du groupe
                if wi:
                    continue
                half = max(1, (len(ch) + 1) // 2) if sum(len(x[0]) + 1 for x in ch) > 22 else len(ch)
                text = " ".join(t for t, _, _ in ch[:half]) + ("\\N" + " ".join(t for t, _, _ in ch[half:]) if half < len(ch) else "")
                ev.append(f"Dialogue: 0,{ts(s)},{ts(end_chunk)},Clean,,0,0,0,,{text}")
                continue
            if style == "karaoke":   # tout le groupe visible, le mot courant en couleur
                half = max(1, (len(ch) + 1) // 2) if sum(len(x[0]) + 1 for x in ch) > 18 else len(ch)
                parts = [("{\\c" + KARAOKE + "\\fscx112\\fscy112}" + t + "{\\c&HFFFFFF&\\fscx100\\fscy100}") if j == wi else t for j, (t, _, _) in enumerate(ch)]
                text = " ".join(parts[:half]) + ("\\N" + " ".join(parts[half:]) if half < len(ch) else "")
                ev.append(f"Dialogue: 0,{ts(s)},{ts(stop)},Cap,,0,0,0,,{text}")
                continue
            parts = [("{\\c" + YELLOW + "}" + t + "{\\c&HFFFFFF&}") if j == wi else t for j, (t, _, _) in enumerate(ch)]
            pop = "{\\fscx108\\fscy108\\t(0,90,\\fscx100\\fscy100)}" if wi == 0 else ""
            ev.append(f"Dialogue: 0,{ts(s)},{ts(stop)},Cap,,0,0,0,,{pop}{' '.join(parts)}")
    open(path, "w", encoding="utf-8-sig").write(head + "\n".join(ev) + "\n")


def has_audio(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    return bool(r.stdout.strip())


def normalize_extra(src, dst, W, H):
    """Met une intro / outro au meme format que les clips."""
    args = ["ffmpeg", "-y", "-v", "error", "-i", src]
    if not has_audio(src):
        args += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-shortest"]
    args += ["-vf", f"fps=30,scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,setsar=1",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", dst]
    subprocess.run(args, check=True, capture_output=True)


def find_font(*names):
    from PIL import ImageFont
    for n in names:
        for d in (r"C:\Windows\Fonts", "/usr/share/fonts/truetype/dejavu"):
            f = os.path.join(d, n)
            if os.path.exists(f):
                return f
    return None


def make_cover(clip, proj, ranges, out_path, text):
    """Couverture 1080x1920 : une image du clip (floue en fond + nette au centre) et l'accroche en tres gros, dernier mot en couleur."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance
    tmp = out_path + ".src.jpg"
    t = ranges[0][0] + 0.6
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.2f}", "-i", proj["source"], "-frames:v", "1", "-q:v", "2", tmp], capture_output=True)
    if r.returncode != 0 or not os.path.exists(tmp):
        raise RuntimeError("image de la source introuvable pour la couverture")
    W, H = 1080, 1920
    src = Image.open(tmp).convert("RGB")
    sc = max(W / src.width, H / src.height)
    bg = src.resize((int(src.width * sc) + 1, int(src.height * sc) + 1))
    bg = bg.crop(((bg.width - W) // 2, (bg.height - H) // 2, (bg.width - W) // 2 + W, (bg.height - H) // 2 + H))
    bg = ImageEnhance.Brightness(bg.filter(ImageFilter.GaussianBlur(14))).enhance(0.62)
    if clip.get("layout", "blur") != "crop":
        fg = src.resize((W, int(src.height * W / src.width)))
        bg.paste(fg, (0, (H - fg.height) // 2))
    d = ImageDraw.Draw(bg)
    fontfile = find_font("impact.ttf", "ariblk.ttf", "DejaVuSans-Bold.ttf")
    words = [w for w in text.upper().split() if w]
    size, lines = 210, []
    while size > 60:
        font = ImageFont.truetype(fontfile, size) if fontfile else ImageFont.load_default()
        lines, cur = [], []
        for w in words:
            trial = " ".join(cur + [w])
            if cur and d.textlength(trial, font=font) + 28 > 940:
                lines.append(cur); cur = [w]
            else:
                cur.append(w)
        if cur:
            lines.append(cur)
        if len(lines) * size * 1.05 <= 900 and all(d.textlength(" ".join(l), font=font) + 28 <= 940 for l in lines):
            break
        size -= 8
    lh = size * 1.05
    y = 560 - len(lines) * lh / 2
    for li, line in enumerate(lines):
        x = (W - d.textlength(" ".join(line), font=font)) / 2
        for wi, w in enumerate(line):
            last = li == len(lines) - 1 and wi == len(line) - 1
            d.text((x, y), w, font=font, fill=(255, 216, 61) if last else (255, 255, 255), stroke_width=14, stroke_fill=(0, 0, 0))
            x += d.textlength(w + " ", font=font)
        y += lh
    d.rounded_rectangle((290, y + 30, 790, y + 46), 8, fill=(255, 216, 61))
    bg.save(out_path, quality=92)
    os.remove(tmp)


def render_clip(n, clip, proj, words, sents, out_dir, W, H):
    ranges, kept = keep_ranges(clip, sents, words, proj["duration"])
    duration = sum(e - s for s, e in ranges)
    layout = clip.get("layout", "blur")
    base = f"{n:02d}_{re.sub(r'[^a-z0-9]+', '_', clip.get('title', 'clip').lower()).strip('_')[:40] or 'clip'}"
    ass = f"{base}.ass"
    hook = clip["hook"] if "hook" in clip else default_hook(sents, clip)
    make_ass(os.path.join(out_dir, ass), clip, ranges, kept, words, layout, duration, hook)
    cover_file = f"{base}_cover.jpg"
    cover_on = clip.get("cover", True)
    if cover_on:
        make_cover(clip, proj, ranges, os.path.join(out_dir, cover_file), clip.get("coverText") or hook or clip.get("title", "").strip() or "CLIP")

    t0 = max(0.0, ranges[0][0] - 1.0)   # recherche rapide, puis temps relatifs
    sel = "+".join(f"between(t,{s - t0:.3f},{e - t0:.3f})" for s, e in ranges)
    if layout == "crop":
        frame = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
    else:
        frame = (f"split[m][b];[b]scale={W // 4}:{H // 4}:force_original_aspect_ratio=increase,crop={W // 4}:{H // 4},"
                 f"boxblur=10:2,eq=brightness=-0.12:saturation=1.15,scale={W}:{H}[bg];[m]scale={W}:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2")
    vf = f"[0:v]fps=30,select='{sel}',setpts=N/FRAME_RATE/TB,{frame},ass={ass},setsar=1[v]"
    af = (f"[0:a]aselect='{sel}',asetpts=N/SR/TB,afade=t=in:d=0.04,afade=t=out:st={max(0, duration - 0.12):.2f}:d=0.12,"
          f"loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo[a0]")
    inputs = ["-ss", f"{t0:.3f}", "-to", f"{ranges[-1][1] + 1.0:.3f}", "-i", proj["source"]]
    mix = ["[a0]"]
    for j, snd in enumerate([s for s in clip.get("sounds", []) if os.path.exists(os.path.join(SOUNDS, s.get("file", "")))], 1):
        inputs += ["-i", os.path.join(SOUNDS, snd["file"])]
        cut = f"atrim=0:{float(snd['dur']):.2f}," if snd.get("dur") else ""
        af += (f";[{j}:a]{cut}aresample=48000,aformat=channel_layouts=stereo,volume={float(snd.get('volume', 1)):.2f},"
               f"adelay={int(max(0, float(snd.get('at', 0))) * 1000)}:all=1[s{j}]")
        mix.append(f"[s{j}]")
    af += f";{''.join(mix)}amix=inputs={len(mix)}:normalize=0:duration=first[a]"
    main = f"{base}.mp4"
    extras = [(k, os.path.join(EXTRAS, clip[k])) for k in ("intro", "outro") if clip.get(k) and os.path.exists(os.path.join(EXTRAS, clip[k]))]
    target = f"_{base}_main.mp4" if (extras or cover_on) else main
    cmd = ["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", f"{vf};{af}", "-map", "[v]", "-map", "[a]",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", target]
    r = subprocess.run(cmd, cwd=out_dir, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr[-400:])
    if extras or cover_on:
        parts, tmp = [], []
        if cover_on:   # la couverture sur les 5 premieres images (miniature automatique des reseaux), sans son
            seg = os.path.join(out_dir, f"_{base}_cover.mp4")
            r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-framerate", "30", "-i", cover_file, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
                                "-frames:v", str(COVER_FRAMES), "-t", f"{COVER_FRAMES / 30:.4f}", "-vf", f"scale={W}:{H},setsar=1", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                                "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", seg], cwd=out_dir, capture_output=True, text=True)
            if r.returncode != 0:
                raise RuntimeError(r.stderr[-400:])
            parts.append(seg); tmp.append(seg)
        for k, src in extras:
            dst = os.path.join(out_dir, f"_{base}_{k}.mp4")
            normalize_extra(src, dst, W, H)
            tmp.append(dst)
            if k == "intro":
                parts.insert(1 if cover_on else 0, dst)
        parts.append(os.path.join(out_dir, target))
        for k, src in extras:
            if k == "outro":
                parts.append(os.path.join(out_dir, f"_{base}_{k}.mp4"))
        lst = os.path.join(out_dir, f"_{base}.txt")
        open(lst, "w", encoding="utf-8").write("".join(f"file '{os.path.basename(p)}'\n" for p in parts))
        r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", os.path.basename(lst),
                            "-c", "copy", "-movflags", "+faststart", main], cwd=out_dir, capture_output=True, text=True)
        for p in tmp + [os.path.join(out_dir, target), lst]:
            if os.path.exists(p):
                os.remove(p)
        if r.returncode != 0:
            raise RuntimeError(r.stderr[-400:])
        duration = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", main],
                                        cwd=out_dir, capture_output=True, text=True).stdout.strip() or duration)
    return {"file": main, "cover": cover_file if cover_on else "", "hook": hook, "captionStyle": clip.get("captionStyle", "bold"), "duration": round(duration, 2), "ranges": [[round(s, 2), round(e, 2)] for s, e in ranges],
            "cuts": len(ranges) - 1, "words": len(kept)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--only", type=int, default=0)
    ap.add_argument("--cover-only", action="store_true", help="refait seulement la couverture (cover.jpg) du clip --only")
    ap.add_argument("--draft", action="store_true", help="540x960, plus rapide")
    a = ap.parse_args()
    pdir = a.project if os.path.isdir(a.project) else os.path.join(ROOT, "projects", a.project)
    proj = json.load(open(os.path.join(pdir, "project.json"), encoding="utf-8"))
    words = json.load(open(os.path.join(pdir, "words.json"), encoding="utf-8"))
    sents = json.load(open(os.path.join(pdir, "sentences.json"), encoding="utf-8"))
    clips = json.load(open(os.path.join(pdir, "edits.json"), encoding="utf-8"))["clips"]
    out_dir = os.path.join(pdir, "clips")
    os.makedirs(out_dir, exist_ok=True)
    W, H = (540, 960) if a.draft else (1080, 1920)
    log_path = os.path.join(out_dir, "render.json")
    log = json.load(open(log_path, encoding="utf-8")) if os.path.exists(log_path) else {}

    for n, clip in enumerate(clips, 1):
        if a.only and n != a.only:
            continue
        key = clip.get("id") or str(n)
        if not (0 <= clip["from"] <= clip["to"] < len(sents)):
            print(f"{n:02d} IGNORE : phrases {clip['from']}-{clip['to']} hors du transcript", flush=True); continue
        t0 = time.time()
        if a.cover_only:   # couverture seule (quelques secondes) : le prochain rendu la mettra sur les 5 premieres images
            try:
                ranges, _ = keep_ranges(clip, sents, words, proj["duration"])
                hook = clip["hook"] if "hook" in clip else default_hook(sents, clip)
                prev = log.get(key, {}).get("cover") or f"{n:02d}_{re.sub(r'[^a-z0-9]+', '_', clip.get('title', 'clip').lower()).strip('_')[:40] or 'clip'}_cover.jpg"
                make_cover(clip, proj, ranges, os.path.join(out_dir, prev), clip.get("coverText") or hook or clip.get("title", "").strip() or "CLIP")
                log.setdefault(key, {})["cover"] = prev
                json.dump(log, open(log_path, "w", encoding="utf-8"), indent=1)
                print(f"{n:02d} couverture refaite  clips/{prev}", flush=True)
            except Exception as exc:
                print(f"{n:02d} ECHEC : {exc}", flush=True)
            continue
        try:
            old = log.get(key, {}).get("file")
            info = render_clip(n, clip, proj, words, sents, out_dir, W, H)
            if old and old != info["file"]:
                for f in (old, old[:-4] + ".ass", old[:-4] + "_cover.jpg"):
                    if os.path.exists(os.path.join(out_dir, f)):
                        os.remove(os.path.join(out_dir, f))
        except Exception as exc:
            print(f"{n:02d} ECHEC : {exc}", flush=True)
            log[key] = {"error": str(exc)[:300]}
            json.dump(log, open(log_path, "w", encoding="utf-8"), indent=1)
            continue
        info.update({"seconds": round(time.time() - t0, 1), "at": time.strftime("%Y-%m-%d %H:%M"), "by": "ffmpeg (local)"})
        log[key] = info
        json.dump(log, open(log_path, "w", encoding="utf-8"), indent=1)
        note = "" if 15 <= info["duration"] <= 60 else "  (hors de la cible 15-60 s)"
        print(f"{n:02d} {info['duration']:5.1f} s  {info['cuts']} coupe(s)  rendu en {info['seconds']:.0f} s  clips/{info['file']}{note}", flush=True)


if __name__ == "__main__":
    main()
