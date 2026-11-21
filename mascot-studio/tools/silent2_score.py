"""Partition de film muet (style silent2) : piano de cinema + orgue a anches + bruit du projecteur, genere sur le PC (0 token).
Entree : un JSON { duration, sections:[{t0,t1,name,bpm,organ}], hits:[{t,name,dur}], plans:[{type,t0,t1}], seed }.
Sortie : un .wav stereo 44,1 kHz ; la normalisation a -14 LUFS est faite ensuite par ffmpeg (lib/silent2.js).
Le piano joue les « coups » nommes pile sur l'action (trille, glissando, accord sforzando, plink-plonk, crash...), comme dans une salle de 1925.
Echantillons : sounds/instruments/upright (VSCO 2 CE, CC0) ; si absents, piano synthetise (additif + bruit de marteau).
Inspire de demo/music/score.py et demo/mix.py du depot Lemo-Opuscar (MIT, Copyright (c) 2026 Lemomo (LemoLab)) ; melodie, harmonies et code originaux.
Usage : python -I tools/silent2_score.py spec.json out.wav sounds/instruments"""
import sys, os, json, re
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.ndimage import map_coordinates, uniform_filter1d

SR = 44100
spec = json.load(open(sys.argv[1], encoding='utf-8'))
OUT = sys.argv[2]
IDIR = os.path.join(sys.argv[3], 'upright') if len(sys.argv) > 3 else ''
DUR = float(spec['duration'])
rng = np.random.default_rng(int(spec.get('seed', 7)))
N = int(round((DUR + 1.5) * SR))
BUF = np.zeros((N, 2), np.float32)

# ---------------- notes ----------------
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def midi(p):
    if isinstance(p, (int, float)): return int(p)
    m = re.match(r'([A-G])([#b]?)(-?\d)', p); n = NAMES[m.group(1)] + (1 if m.group(2) == '#' else -1 if m.group(2) == 'b' else 0)
    return (int(m.group(3)) + 1) * 12 + n
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)

# ---------------- instruments ----------------
SAMPLES = {}   # (layer) -> [(midi, path)]
if os.path.isdir(IDIR):
    for f in os.listdir(IDIR):
        m = re.match(r'([A-G]#?\d)_(pp|mf|f)\.flac', f)
        if m: SAMPLES.setdefault(m.group(2), []).append((midi(m.group(1)), os.path.join(IDIR, f)))
_cache, _raw = {}, {}
def raw(path):
    if path not in _raw:
        x, sr = sf.read(path, always_2d=True); x = x.mean(1).astype(np.float32)
        pk = np.abs(x[:int(.25 * SR)]).max() + 1e-9
        _raw[path] = x / pk
    return _raw[path]
def synth_piano(m, dur=4.0):
    t = np.arange(int(dur * SR)) / SR; f = hz(m); y = np.zeros_like(t)
    for h in range(1, 9):
        fh = f * h * (1 + .0004 * h * h); amp = 1 / h ** 1.1
        y += amp * np.sin(2 * np.pi * fh * t + rng.random() * 6.28) * np.exp(-t * (1.2 + .55 * h) * (1.0 if m > 50 else .6))
    y[:int(.004 * SR)] *= np.linspace(0, 1, int(.004 * SR))
    y += (rng.standard_normal(len(t)) * np.exp(-t / .006) * .08)
    return (y / (np.abs(y).max() + 1e-9)).astype(np.float32)
def piano_note(m, vel):
    layer = 'pp' if vel < .36 else 'mf' if vel < .72 else 'f'
    key = (m, layer)
    if key in _cache: return _cache[key]
    if not SAMPLES: y = synth_piano(m)
    else:
        lay = SAMPLES.get(layer) or next(iter(SAMPLES.values()))
        sm, path = min(lay, key=lambda a: abs(a[0] - m)); x = raw(path)
        ratio = 2 ** ((m - sm) / 12)
        y = x.copy() if abs(ratio - 1) < 1e-3 else map_coordinates(x, [np.arange(0, len(x) - 1, ratio)], order=3, mode='nearest').astype(np.float32)
    _cache[key] = y; return y
def add(x, t, gain=1.0, pan=0.0):
    s = int(t * SR)
    if s >= N or s < -len(x): return
    a, b = max(0, -s), min(len(x), N - s)
    g = gain; l, r = g * np.cos((pan + 1) * np.pi / 4), g * np.sin((pan + 1) * np.pi / 4)
    BUF[s + a:s + b, 0] += x[a:b] * l; BUF[s + a:s + b, 1] += x[a:b] * r
def note(t, p, dur, vel=.6, pan=0.0, tend=None):
    if tend is not None: dur = min(dur, max(.05, tend - t))
    m = midi(p); y = piano_note(m, vel).copy(); n = int((dur + .18) * SR)
    if n < len(y):
        fade = int(.18 * SR); y = y[:n]; y[-fade:] *= np.linspace(1, 0, fade) ** 2
    lev = (vel ** 1.25) * (.55 if m < 40 else .75 if m < 55 else 1.0 if m < 84 else .8)
    add(y, t, lev * .55, pan)
def chord(t, ps, dur, vel=.6, pan=0.0, roll=0.0, tend=None):
    for i, p in enumerate(ps): note(t + i * roll, p, dur, vel * (1 - .04 * i), pan, tend)
def organ(t, p, dur, vel=.25, pan=0.0, attack=.22):
    m = midi(p); n = int((dur + .5) * SR); tt = np.arange(n) / SR; f = hz(m); y = np.zeros(n)
    for h, a in [(1, 1), (2, .55), (3, .42), (4, .22), (5, .16), (6, .09), (8, .05)]: y += a * np.sin(2 * np.pi * f * h * tt + h)
    y *= 1 + .03 * np.sin(2 * np.pi * 5.3 * tt)
    env = np.minimum(1, tt / attack) * np.where(tt < dur, 1, np.exp(-(tt - dur) / .12)); y = (y * env / 3.2).astype(np.float32)
    add(y, t, vel * 1.4, pan)
def gliss(t, p0, p1, d, v0=.55, v1=.75):
    a, b = midi(p0), midi(p1); st = 1 if b > a else -1
    ns = [m for m in range(a, b + st, st) if m % 12 in (0, 2, 4, 5, 7, 9, 11)]
    for i, m in enumerate(ns):
        u = i / max(1, len(ns) - 1); note(t + u * d, m, .25, v0 + (v1 - v0) * u, (u - .5) * .4)
def trem(t, halves, d, rate=14, v=.5, cres=0.0, tend=None):
    k, tt = 0, t
    while tt < t + d - 1e-6:
        u = (tt - t) / d
        for p in halves[k % 2]: note(tt, p, 1 / rate * 1.2, v + cres * u, 0, tend)
        tt += 1 / rate; k += 1

# ---------------- the cue sheet : a theme of ours (G major) + moods ----------------
THEME = [(0, 'D5', 1, .62), (1, 'B4', .5, .55), (1.5, 'G4', .5, .55), (2, 'B4', 1, .6), (3, 'D5', 1, .64), (4, 'E5', 1.5, .66), (5.5, 'D5', .5, .56), (6, 'C5', 1, .6), (7, 'B4', 1, .55),
         (8, 'A4', 1, .58), (9, 'C5', .5, .55), (9.5, 'E5', .5, .58), (10, 'D5', 2, .62), (12, 'B4', 1, .56), (13, 'G4', 1, .52), (14, 'A4', 1, .54), (15, 'G4', 1, .5)]
CH = [('G2', ['B3', 'D4', 'G4']), ('G2', ['B3', 'D4', 'G4']), ('C2', ['C4', 'E4', 'G4']), ('G2', ['B3', 'D4', 'G4']), ('A2', ['C4', 'E4', 'A4']), ('D2', ['C4', 'F#4', 'A4']), ('G2', ['B3', 'D4', 'G4']), ('D2', ['C4', 'F#4', 'A4'])]
MINOR_SCALE = ['A3', 'B3', 'C4', 'D4', 'E4', 'F4', 'G#4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G#5', 'A5']
def sec_theme(s, v=1.0, lh=True, slow=1.0):
    B = 60.0 / s['bpm'] * slow; t = s['t0']; i = 0
    while t < s['t1'] - .05:
        for b, p, l, vel in THEME: note(t + b * B, p, l * B * .95, vel * v, .15, s['t1'])
        if lh:
            for k in range(8):   # stride, two beats per chord
                bass, ch = CH[k]
                for j in range(2):
                    note(t + (k * 2 + j) * B, bass, B * .45, .42 * v, -.25, s['t1'])
                    chord(t + (k * 2 + j + .5) * B, ch, B * .35, .3 * v, -.1, tend=s['t1'])
        t += 16 * B; i += 1
def sec_maestoso(s):
    B = 60.0 / s['bpm']; t = s['t0']
    for i, (bass, ch) in enumerate([CH[0], CH[2], CH[5], CH[0]] * 4):
        tt = t + i * 2 * B
        if tt >= s['t1'] - .1: break
        chord(tt, [bass, bass.replace('2', '1')], 2 * B, .85, -.3, tend=s['t1']); chord(tt, [c.replace('4', '5') for c in ch] + ['G5'], 1.5 * B, .78, .2, roll=.012, tend=s['t1'])
def sec_hurry(s, v=.5):
    B = 60.0 / s['bpm']; t = s['t0']; i = 0
    run = ['A4', 'B4', 'C5', 'D5', 'E5', 'D5', 'C5', 'B4', 'C5', 'D5', 'E5', 'F5', 'E5', 'D5', 'C5', 'B4']; bass = ['A2', 'E2', 'A2', 'E2', 'F2', 'C3', 'E2', 'B2']; chs = [['A3', 'C4', 'E4'], ['A3', 'C4', 'E4'], ['A3', 'C4', 'F4'], ['G#3', 'B3', 'E4']]
    b = 0
    while t + b * B < s['t1'] - .05:
        bi = int(b); tt = t + b * B
        note(tt, bass[bi % 8], B * .4, v, -.3, s['t1']); chord(tt + .5 * B, chs[(bi // 2) % 4], B * .3, v * .7, -.1, tend=s['t1'])
        for q in range(4):
            p = run[(i + q) % 16]; note(tt + q * .25 * B, p, B * .24, v * (.85 + .15 * (q == 0)), .2, s['t1'])
            if (bi // 4) % 2: note(tt + q * .25 * B, midi(p) + 12, B * .22, v * .55, .25, s['t1'])
        i += 4; b += 1
def sec_misterioso(s):
    B = 60.0 / s['bpm']; steps = ['A2', 'C3', 'E3', 'C3', 'A2', 'Bb2', 'E3', 'Bb2']; k = 0
    while s['t0'] + k * B < s['t1'] - .05:
        note(s['t0'] + k * B, steps[k % 8], .2, .46, -.3, s['t1'])
        if k % 4 == 3: note(s['t0'] + k * B + .5 * B, 'F#5', .3, .26, .3, s['t1'])
        k += 1
def sec_agitato(s):
    B = 60.0 / s['bpm']; trem(s['t0'], [['D4', 'G#4', 'D5'], ['F4', 'B4', 'F5']], s['t1'] - s['t0'], 16, .5, .15, s['t1'])
    k = 0
    while s['t0'] + k * B < s['t1'] - .05: note(s['t0'] + k * B, 'A1' if k % 2 == 0 else 'A2', .2, .6, -.3, s['t1']); k += 1
def sec_tender(s, with_organ=True):
    B = 60.0 / s['bpm']; t = s['t0']; TB = B
    TEND = [(0, 'D5', 1, .42), (1, 'B4', .5, .38), (1.5, 'G4', .5, .36), (2, 'B4', 1, .4), (3, 'D5', 1, .43), (4, 'E5', 1.5, .44), (5.5, 'D5', .5, .4), (6, 'C5', 1, .4), (7, 'B4', 1, .38),
            (8, 'A4', 1, .4), (9, 'C5', .5, .38), (9.5, 'E5', .5, .4), (10, 'D5', 2, .44), (12, 'G5', 1, .46), (13, 'F#5', 1, .4), (14, 'E5', 1, .4), (15, 'D5', 1.5, .42)]
    while t < s['t1'] - .05:
        for b, p, l, v in TEND: note(t + b * TB, p, l * TB * .98, v, .12, s['t1'])
        for k in range(8):
            bass, ch = CH[k]; tt = t + k * 2 * TB
            if with_organ:
                for j, p in enumerate(ch): organ(tt, p.replace('4', '3'), 2 * TB + .1, .2, (j - 1) * .15)
            for j, p in enumerate([bass, ch[0].replace('4', '3'), ch[1].replace('4', '3'), ch[0].replace('4', '3')]): note(tt + j * .5 * TB, p, TB * .6, .28, -.2, s['t1'])
        t += 16 * TB

for s in spec['sections']:
    n = s['name']
    if n == 'silence': continue
    if n == 'maestoso': sec_maestoso(s)
    elif n in ('andante', 'allegro'): sec_theme(s, 1.0 if n == 'andante' else .85)
    elif n == 'hurry': sec_hurry(s)
    elif n == 'misterioso': sec_misterioso(s)
    elif n == 'agitato': sec_agitato(s)
    elif n == 'tenderly': sec_tender(s, True)
    if s.get('organ') and n != 'tenderly':
        for j, p in enumerate(['G3', 'B3', 'D4']): organ(s['t0'], p, s['t1'] - s['t0'], .18, (j - 1) * .15, 1.0)

# ---------------- named hits, exactly on the picture ----------------
for h in spec['hits']:
    t, n, d = float(h['t']), h['name'], float(h.get('dur', 1) or 1)
    if n == 'trill':
        tt, k = t, 0
        while tt < t + d: note(tt, 'G4' if k % 2 == 0 else 'Ab4', .12, .44 + .1 * (tt - t) / d, .1); k += 1; tt += .09 - .035 * (tt - t) / d
    elif n == 'gliss_down': gliss(t, 'C6', 'F3', max(.2, d * .5), .7, .5)
    elif n == 'gliss_up': gliss(t, 'C4', 'C7', max(.25, d * .6), .5, .75)
    elif n == 'sforzando': chord(t, ['B1', 'F2'], .9, .9, -.3); chord(t, ['Ab4', 'B4', 'D5', 'F5'], .15, .88, .2); trem(t + .2, [['Ab4', 'D5'], ['B4', 'F5']], .7, 16, .42)
    elif n == 'plink_plonk': note(t, 'E6', .2, .6, .2); note(t + .45, 'C#6', .35, .5, .2); chord(t, ['A1', 'E2'], .5, .5, -.3)
    elif n == 'crash': chord(t, ['C1', 'F#1', 'C2', 'F#2'], 1.2, .95, -.3); chord(t, ['C5', 'F#5', 'A5', 'C6', 'F#6'], .8, .9, .25)
    elif n == 'cluster': chord(t, ['C1', 'C#1', 'D1', 'D#1', 'E1', 'C2'], .6, .9, -.3)
    elif n == 'boing': chord(t, ['F1', 'C2'], .25, .75, -.3); note(t + .25, 'C3', .15, .45, -.2)
    elif n == 'stab': chord(t, ['E5', 'A5', 'C6'], .12, .8, .2)
    elif n == 'run_up':
        tt, m, dt = t, midi('E3'), .14
        while tt < t + d and m < midi('E5'): note(tt, m, .12, .4 + .3 * (tt - t) / d, .1); m += 1; tt += dt; dt = max(.045, dt * .86)
    elif n == 'grace': note(t - .06, 'C7', .15, .35, .3); note(t, 'E7', .5, .42, .3)
    elif n == 'tremolo': trem(t, [['C#4', 'G4'], ['E4', 'A#4']], d, 12, .22, .25)
    elif n == 'thump': chord(t, ['G1', 'C2'], .3, .8, -.3)
    elif n == 'tick': note(t, 'E6', .1, .3, .3)

# ---------------- room : a small picture house ----------------
def room(x, size=.25, mix=.14):
    n = int(size * 2.6 * SR); tt = np.arange(n) / SR; ir = rng.standard_normal((n, 2)) * np.exp(-tt / (size * .55))[:, None]; ir[0] = 0
    ir = sosfilt(butter(2, 5000, 'low', fs=SR, output='sos'), ir, axis=0); ir /= np.abs(ir).sum(0) * .12 + 1e-9
    wet = np.stack([fftconvolve(x[:, c], ir[:, c], mode='full')[:len(x)] for c in (0, 1)], 1)
    return x * (1 - mix) + wet * mix
piano = room(BUF)
# tame the hammer transients a little, like an old recording
pk = np.abs(piano).max(1); gk = np.where(pk > .25, (.25 + (pk - .25) / 3) / np.maximum(pk, 1e-9), 1.0)
piano = (piano * uniform_filter1d(gk, 64)[:, None]).astype(np.float32)

# ---------------- projector : lamp click, claw, motor, tail of film flapping at the end ----------------
def bp(x, lo, hi): return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)
proj = np.zeros(N); tt_all = np.arange(N) / SR
end_t = DUR - 1.5
def fps_at(t):
    if t < .15: return 0
    if t < 1.2: return 18 * min(1, (t - .15) / 1.0) ** .7
    if t < end_t + 1.0: return 18
    return max(0, 18 * (1 - (t - end_t - 1.0) / 1.0))
t = .15
while t < DUR - .05:
    f = fps_at(t)
    if f < 1: t += .02; continue
    d = int(.05 * SR); u = np.arange(d) / SR
    c = (bp(rng.standard_normal(d), 1200, 5200) * np.exp(-u / .004) * .9 + np.sin(2 * np.pi * 190 * u) * np.exp(-u / .012) * .5) * (.8 + .2 * rng.random())
    s0 = int(t * SR); proj[s0:s0 + d] += c[:max(0, min(d, N - s0))]
    t += 1 / f * (1 + (rng.random() - .5) * .04)
sp = np.interp(tt_all, tt_all[::480], np.array([fps_at(x) for x in tt_all[::480]])) / 18
hum = (np.sin(2 * np.pi * 60 * tt_all) * .5 + np.sin(2 * np.pi * 120 * tt_all) * .3 + np.sin(2 * np.pi * 180 * tt_all) * .12) * sp
fan = bp(rng.standard_normal(N), 300, 1800) * .25 * sp
proj = proj * .5 + hum * .05 + fan * .35
t = end_t + 1.0
while t < DUR - .1:   # the tail of the film flaps on the take-up reel
    d = int(.03 * SR); x = bp(rng.standard_normal(d), 600, 4000) * np.exp(-np.arange(d) / SR / .006) * 1.2; s0 = int(t * SR); proj[s0:s0 + d] += x[:max(0, min(d, N - s0))]; t += 1 / max(4, 14 - (t - end_t) * 5)
k0 = int(.08 * SR); d = int(.03 * SR); proj[k0:k0 + d] += bp(rng.standard_normal(d), 900, 6000) * np.exp(-np.arange(d) / SR / .004) * 2
# level : low under the piano, in front when nothing plays (leader, silences, run-out)
active = np.zeros(N)
for s in spec['sections']:
    if s['name'] != 'silence': active[int(s['t0'] * SR):int(min(s['t1'], DUR) * SR)] = 1
active = uniform_filter1d(active, int(.4 * SR))
lev = .9 - .6 * active
proj = proj * lev * .13
mix = piano.astype(np.float64) * 1.35 + np.stack([proj * .9, proj], 1)
mix = np.tanh(mix * 1.1) / 1.1
sf.write(OUT, mix[:int(round(DUR * SR))].astype(np.float32), SR, subtype='PCM_24')
print(f'score ok : {DUR:.1f} s, {len(spec["sections"])} sections, {len(spec["hits"])} coups, {"piano echantillonne" if SAMPLES else "piano synthetise"}')
