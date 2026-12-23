"""Bande-son de film (serie zombie comedie/suspense) generee sur le PC (0 token, numpy + scipy, ffmpeg pour lire les sfx/voix).
Usage : python -I tools/cine_score.py spec.json sortie.wav
Spec : { duration, seed, cues:[{t0,t1,mood,level,fade?}], hits:[{t,kind}], sfx:[{t,file,gain,pan}], voices:[{t,file,gain}] }
  mood : calm | melancholy | tension | dread | action | wonder | silence ; level 0-1.
  hit  : impact | boom | riser | stinger | whoosh | heartbeat | braam | reverse | knock (coup dans une porte) | woodcrash (porte qui cede).
  expect (facultatif) : [{t, what}] sons attendus ; ecrit <sortie>_check.json (niveau des bruitages et du reste a cet instant).
Tonalite : la mineur partout. Theme de la serie LAST BLOCK : motif de 4 notes la-do-si-mi (MOTIF), rejoue au piano (calm), aux cordes
graves (melancholy), a la cloche (wonder) et en ping grave (dread). Voix = ducking de -8 dB sur la musique (pas sur les sfx).
Sortie : WAV 48 kHz stereo 16 bits, crete <= -1 dBFS, reverberation stereo par convolution (reponse impulsionnelle generee)."""
import sys, os, json, shutil, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.ndimage import minimum_filter1d, uniform_filter1d, maximum_filter1d
from scipy.io import wavfile

SR = 48000
MOTIF = [69, 72, 71, 64]                      # A4 C5 B4 E4 : theme LAST BLOCK
PROG = [(45, (0, 3, 7)), (41, (0, 4, 7)), (38, (0, 3, 7)), (40, (0, 4, 7))]   # Am F Dm E
rng = np.random.default_rng(7)

# ---------------- outils de base ----------------
def hz(m): return 440.0 * 2 ** ((np.asarray(m, float) - 69) / 12)
def cents(c): return 2 ** (c / 1200.0)
def tarr(n): return np.arange(n) / SR
def saw_f(f, n, ph=0.0):
    f = np.broadcast_to(np.asarray(f, float), (n,)); return 2 * ((np.cumsum(f) / SR + ph) % 1) - 1
def pulse_f(f, n, w=0.35, ph=0.0):
    f = np.broadcast_to(np.asarray(f, float), (n,)); return np.where(((np.cumsum(f) / SR + ph) % 1) < w, 1.0, -1.0)
def sine_f(f, n, ph=0.0):
    f = np.broadcast_to(np.asarray(f, float), (n,)); return np.sin(2 * np.pi * (np.cumsum(f) / SR + ph))
def adsr(n, a, d, s, r):
    na = min(int(a * SR), n); nd = min(int(d * SR), n - na); e = np.full(n, float(s))
    if na: e[:na] = np.linspace(0, 1, na, endpoint=False) ** 1.5
    if nd: e[na:na + nd] = 1 + (s - 1) * np.linspace(0, 1, nd, endpoint=False)
    nr = min(int(r * SR), n)
    if nr: e[n - nr:] *= np.linspace(1, 0, nr)
    return e
def sat(x, d=1.5): return np.tanh(d * x) / np.tanh(d)
def lp(x, fc, order=2):
    return sosfilt(butter(order, min(fc, SR * .45), 'low', fs=SR, output='sos'), x, axis=0)
def hp(x, fc, order=2):
    return sosfilt(butter(order, min(fc, SR * .45), 'high', fs=SR, output='sos'), x, axis=0)
def bp(x, f1, f2, order=2):
    return sosfilt(butter(order, [f1, min(f2, SR * .45)], 'band', fs=SR, output='sos'), x, axis=0)
def lp_sweep(x, fc, blk=2048, order=2, kind='low'):
    """Passe-bas (ou passe-haut/bande si kind) a coupure variable : fc scalaire ou tableau (un point par echantillon)."""
    n = len(x); fc = np.broadcast_to(np.asarray(fc, float), (n,)); out = np.empty_like(x, dtype=float)
    zi = np.zeros((1,) + x.shape[1:] + (2,))
    for i in range(0, n, blk):
        f = min(max(fc[i], 25.0), SR * .45)
        sos = butter(order, f, kind, fs=SR, output='sos')
        out[i:i + blk], zi = sosfilt(sos, x[i:i + blk], axis=0, zi=zi)
    return out
def stereo(x, p=0.0):
    a = (p + 1) * np.pi / 4; return np.stack([x * np.cos(a), x * np.sin(a)], 1)
def put(buf, x, i0, gain=1.0):
    i0 = int(i0)
    if i0 >= len(buf): return
    if i0 < 0: x = x[-i0:]; i0 = 0
    m = min(len(x), len(buf) - i0)
    if m <= 0: return
    if x.ndim == 1: buf[i0:i0 + m, 0] += x[:m] * gain; buf[i0:i0 + m, 1] += x[:m] * gain
    else: buf[i0:i0 + m] += x[:m] * gain
def noise(n): return rng.standard_normal(n)
def rms_db(x): return 20 * np.log10(np.sqrt(np.mean(np.square(x))) + 1e-12)

# ---------------- reverberation : reponse impulsionnelle generee ----------------
def make_ir(rt60=3.0, seed=11):
    r = np.random.default_rng(seed); n = int(rt60 * 1.15 * SR); t = tarr(n); ir = np.zeros((n, 2))
    for c in range(2):
        z = r.standard_normal(n) * np.exp(-6.9 * t / rt60)
        bright = sosfilt(butter(2, 7000, 'low', fs=SR, output='sos'), z); dark = sosfilt(butter(2, 1400, 'low', fs=SR, output='sos'), z)
        a = np.exp(-t / 0.7); ir[:, c] = a * bright + (1 - a) * dark
        for dly, amp in [(0.013, .5), (0.021, .4), (0.034, .35), (0.047, .3), (0.061, .25)]:    # premieres reflexions
            k = int((dly + (0.004 * c)) * SR); ir[k, c] += amp * (1 if r.random() > .4 else -1)
        pre = int(0.022 * SR); ir[:, c] = np.concatenate([np.zeros(pre), ir[:n - pre, c]])
    ir *= np.minimum(1, np.arange(n) / (0.004 * SR))[:, None]
    return ir / np.sqrt((ir ** 2).sum(0).mean())
def reverb(x, ir):
    return np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1)

# ---------------- instruments ----------------
def pad_note(m, dur, det=9, a=1.0, r=1.0, vib=0.0, gain=0.5):
    n = int(dur * SR); t = tarr(n); f = hz(m)
    fv = f * (2 ** (vib / 1200 * np.sin(2 * np.pi * 5.2 * t + rng.random() * 6))) if vib else f
    p = rng.random(4)
    L = saw_f(fv * cents(-det), n, p[0]) + saw_f(fv * cents(.4 * det), n, p[1])
    R = saw_f(fv * cents(det), n, p[2]) + saw_f(fv * cents(-.4 * det), n, p[3])
    return np.stack([L, R], 1) * adsr(n, a, .3, 1.0, r)[:, None] * gain
def piano_note(m, vel=.6, dur=5.0):
    n = int(dur * SR); t = tarr(n); f = hz(m); y = np.zeros(n)
    for h in range(1, 11):
        fh = f * h * (1 + .00035 * h * h)
        if fh > 9000: break
        y += (vel ** (.5 + .08 * h) / h ** 1.15) * np.sin(2 * np.pi * fh * t + rng.random() * 6.28) * np.exp(-t * (.9 + .5 * h) * (1.0 if m > 55 else .6))
    y *= np.minimum(1, t / .003)
    y += lp(noise(n), 2500) * np.exp(-t / .012) * .05 * vel
    y *= np.minimum(1, (dur - t) / .3)
    return y / (np.abs(y).max() + 1e-9)
def bell_note(m, dur=3.0):
    n = int(dur * SR); t = tarr(n); f = hz(m); y = np.zeros(n)
    for r_, a_, d_ in [(1, 1, 1.2), (2.76, .35, 2.2), (5.4, .15, 3.5), (1.5, .2, 1.8)]:
        y += a_ * np.sin(2 * np.pi * f * r_ * t) * np.exp(-t * d_)
    y *= np.minimum(1, t / .002) * np.minimum(1, (dur - t) / .3)
    return y / (np.abs(y).max() + 1e-9)
def thump(f0, f1, tau, dur, decay, click=.15):
    n = int(dur * SR); t = tarr(n); f = f1 + (f0 - f1) * np.exp(-t / tau)
    y = sine_f(f, n) * np.exp(-t / decay) + click * lp(noise(n), 4000) * np.exp(-t / .006)
    return y * np.minimum(1, t / .001)
def snare(dur=.35):
    n = int(dur * SR); t = tarr(n)
    y = bp(noise(n), 1200, 9000) * np.exp(-t / .11) * .8 + sine_f(190 * (1 + .3 * np.exp(-t / .02)), n) * np.exp(-t / .07) * .6
    return y * np.minimum(1, t / .0008)
def hat(dur=.12, open_=False):
    n = int(dur * SR * (2.5 if open_ else 1)); t = tarr(n)
    return hp(noise(n), 7500) * np.exp(-t / (.07 if open_ else .025)) * .5
def braam(root, dur=1.8, bright=1.0):
    n = int(dur * SR); t = tarr(n); f = hz(root); glide = 2 ** (-.5 * np.exp(-t / .25) / 12 * 12 / 12)
    out = np.zeros((n, 2))
    for ratio, amp in [(1, 1), (1.5, .55), (2, .7), (3, .22)]:
        for c, ds in enumerate([(-15, 4, 13), (-12, -4, 15)]):
            for d in ds: out[:, c] += amp * saw_f(f * ratio * cents(d) * glide, n, rng.random())
    cut = 220 + 2600 * bright * np.exp(-t / .55) + 500 * bright
    out = lp_sweep(out, cut)
    out = sat(out * .35, 2.0) * adsr(n, .025, .5, .6, .6)[:, None]
    sub = sine_f(f, n) * adsr(n, .02, .3, .8, .6)
    return out * .55 + stereo(sub, 0) * .6

# ---------------- humeurs : chaque g_* rend un tableau stereo de D secondes ----------------
def chords_at(T0, D, clen):
    s = (T0 // clen) * clen
    while s < T0 + D:
        yield s, PROG[int(round(s / clen)) % 4]; s += clen
def g_calm(T0, D, lv):
    n = int(D * SR); tr = np.zeros((n, 2)); clen = 8.0
    for s, (root, iv) in chords_at(T0, D, clen):
        for m in [root + 12, root + 12 + 7, root + 24 + iv[1]]:
            put(tr, pad_note(m, clen + 3, a=2.5, r=2.5, gain=.45), (s - T0) * SR)
    tr = lp_sweep(tr, 600 + 700 * lv)
    pn = np.zeros((n, 2)); pent = [57, 60, 62, 64, 67, 69, 72, 74, 76]
    if D > 8:
        for k, m in enumerate(MOTIF): put(pn, stereo(piano_note(m, .38 + .05 * k), -.15), (1.4 + 1.7 * k) * SR)
    t = 8.5 if D > 8 else 1.0
    while t < D - 1:
        put(pn, stereo(piano_note(int(rng.choice(pent)), rng.uniform(.3, .6)), rng.uniform(-.4, .4)), t * SR)
        t += rng.uniform(2.4, 5.5) * (1.4 - .5 * lv)
    return tr + pn * 1.1
def g_melancholy(T0, D, lv):
    n = int(D * SR); tr = np.zeros((n, 2)); clen = 6.0
    for s, (root, iv) in chords_at(T0, D, clen):
        for m in [root + 12, root + 12 + iv[2], root + 24, root + 24 + iv[1], root + 36 if lv > .5 else root + 24 + iv[2]]:
            put(tr, pad_note(m, clen + 3, det=10, a=1.8, r=2.0, vib=7, gain=.36), (s - T0) * SR)
    tr = lp_sweep(tr, 1700 + 1500 * lv)
    ce = np.zeros((n, 2))
    for rep in range(int(D // 10) + 1):
        for k, m in enumerate(MOTIF):
            tt = 1.5 + rep * 10 + k * 2.2
            if tt < D - 2: put(ce, pad_note(m - 12, 2.6, det=5, a=.35, r=1.2, vib=9, gain=.55), tt * SR)
    return tr + lp_sweep(ce, 1400)
def g_tension(T0, D, lv):
    n = int(D * SR); t = tarr(n); bpm = 66 + 16 * lv; beat = 60 / bpm
    tr = np.zeros((n, 2))
    for m, g in [(45, .6), (46, .35), (51, .3), (52, .3)]:      # la, sib, mib, mi : cluster dissonant
        put(tr, pad_note(m + 12, D + 1, det=14, a=min(3.0, D / 2), r=1.0, gain=g * .5), 0)
    ramp = np.geomspace(260, 260 + 3800 * (.4 + .6 * lv), n)
    tr = lp_sweep(tr, ramp) * (.55 + .45 * (t / D))[:, None] * (1 + .25 * np.sin(2 * np.pi * .13 * t))[:, None]
    pl = np.zeros((n, 2)); k = 0; tt = 0.0
    pn = int(.4 * SR); tn = tarr(pn); basef = hz(33)
    note = (sine_f(basef, pn) * .8 + lp(saw_f(basef, pn), 300) * .7) * np.exp(-tn / .22) * np.minimum(1, tn / .004)
    while tt < D - .1:
        put(pl, stereo(sat(note * (1.0 if k % 4 == 0 else .7), 1.4), 0), tt * SR, gain=(.65 + .35 * tt / D)); tt += beat / 2 * (1 if k % 8 else 1); k += 1
    ns = lp_sweep(stereo(noise(n)) if False else np.stack([noise(n), noise(n)], 1), np.geomspace(300, 5000, n)) * (t / D)[:, None] ** 2 * .05
    hi = stereo(saw_f(hz(93) * (1 + .003 * np.sin(2 * np.pi * .3 * t)), n), .3) * 0.03
    hi = lp(hi, 2200) * (t / D)[:, None] ** 1.5
    return tr + pl + ns + hi
def g_dread(T0, D, lv):
    n = int(D * SR); t = tarr(n)
    dr = sat(sine_f(55, n) * .8 + sine_f(55.37, n) * .6, 1.8) * adsr(n, 2.0, .1, 1.0, 1.0)
    dr += sine_f(27.5, n) * .4 + sine_f(hz(46) , n) * .1 * (1 + np.sin(2 * np.pi * .07 * t)) / 2
    tr = stereo(dr, 0) * .9
    rum = lp_sweep(np.stack([saw_f(hz(34) * cents(-6), n), saw_f(hz(34) * cents(6), n)], 1), 110 + 60 * np.sin(2 * np.pi * .05 * t)) * .25
    wind = bp(np.stack([noise(n), noise(n)], 1), 250, 900) * ((np.sin(2 * np.pi * .11 * t + 1) * .5 + .5) * .16)[:, None]
    tx = np.zeros((n, 2)); tt = 2.0
    while tt < D - 2:                                           # petits metaux lointains + motif tres grave
        m = int(rng.choice([69, 70, 75, 76, 81])); pn = int(3.5 * SR); tp = tarr(pn)
        ping = sum(a_ * np.sin(2 * np.pi * hz(m) * r_ * tp) for r_, a_ in [(1, 1), (2.41, .4), (3.97, .25)]) * np.exp(-tp / 1.1) * .22 * np.minimum(1, tp / .01)
        put(tx, stereo(ping, rng.uniform(-.8, .8)), tt * SR); tt += rng.uniform(3, 7)
    for k, m in enumerate(MOTIF):
        if D > 14: put(tx, stereo(bell_note(m - 12, 3.0) * .06, .5), (D * .35 + 2.5 * k) * SR)
    hb = np.zeros((n, 2)); beat = 1.12 - .3 * lv; tt = .5
    th = thump(70, 42, .05, .35, .12, .05)
    while tt < D - .6:
        put(hb, stereo(th, 0), tt * SR, gain=.8); put(hb, stereo(th, 0), (tt + .3) * SR, gain=.5); tt += beat
    mid = lp_sweep(np.stack([saw_f(hz(45) * cents(-8), n), saw_f(hz(45) * cents(8), n)], 1) + np.stack([saw_f(hz(46) * cents(5), n)] * 2, 1) * .6, 420 + 250 * lv) * .12 * (.5 + .5 * np.sin(2 * np.pi * .06 * t))[:, None]
    return tr + rum + wind + tx + mid + hb * (.4 + .5 * lv)
ACT_ROOTS = [33, 29, 26, 28]
def g_action(T0, D, lv):
    n = int(D * SR); bpm = 136; beat = 60 / bpm; s16 = beat / 4; bar = 4 * beat
    dr = np.zeros((n, 2)); bs = np.zeros((n, 2)); br = np.zeros((n, 2)); cache = {}
    plen = int(s16 * 1.1 * SR); tp = tarr(plen)
    def bnote(m):
        if m not in cache:
            f = hz(m); y = (saw_f(f, plen) + .6 * pulse_f(f * cents(5), plen, .3)) * adsr(plen, .002, .07, .5, .03) + .5 * sine_f(f, plen) * np.exp(-tp / .12)
            cache[m] = y
        return cache[m]
    pat = [1, .45, .5, .8, .5, .45, .85, .5, 1, .45, .5, .8, .5, .85, .5, .6]
    octp = [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 12, 0, 12]
    tom = [thump(150 - 10 * i, 95 - 8 * i, .05, .35, .2, .1) for i in range(3)]
    kick = thump(125, 46, .035, .6, .28, .2); taiko = thump(95, 52, .06, 1.0, .45, .25) + .3 * thump(190, 100, .05, 1.0, .25, 0)
    sn = snare(); sn_big = lp(sn, 9000)
    for b in range(int(D / bar) + 1):
        tb = b * bar; root = ACT_ROOTS[((int(T0 // bar) + b) // 2) % 4] if False else ACT_ROOTS[(b // 2) % 4]; build = min(1.0, tb / max(D, 1)); gb = .5 + .5 * build
        for k in range(16):
            ti = tb + k * s16
            if ti >= D: break
            put(bs, stereo(bnote(root + 12 + octp[k]), 0), ti * SR, gain=pat[k] * (.8 + .2 * gb))
        for beatno in range(4):
            ti = tb + beatno * beat
            if ti >= D: break
            if beatno in (0, 2): put(dr, stereo(taiko + .5 * np.pad(kick, (0, len(taiko) - len(kick))), 0), ti * SR, gain=.9 + .1 * (beatno == 0))
            if beatno in (1, 3): put(dr, stereo(sn * 1.0, 0), ti * SR, gain=.8); put(dr, stereo(sn_big, 0), ti * SR, gain=.2)
            if lv > .6 and beatno == 2: put(dr, stereo(kick, 0), (ti + beat / 2) * SR, gain=.6)
            if build > .15 or lv > .5:
                for h in range(2): put(dr, stereo(hat(), .3 if h else -.3), (ti + h * beat / 2) * SR, gain=.45 * gb)
            if lv > .8 or build > .7:
                for h in (.25, .75): put(dr, stereo(hat(), .3), (ti + h * beat) * SR, gain=.25)
        if b % 4 == 3:                                          # petit break de toms avant la 4e mesure
            for i in range(4): put(dr, stereo(tom[i % 3], -.5 + i * .33), (tb + 3 * beat + i * beat / 4) * SR, gain=.8)
        if b % 2 == 0 and tb < D - .5:                          # braam sur le temps fort
            put(br, braam(root + 12, min(1.8, D - tb), bright=.6 + .6 * build), tb * SR, gain=.7 + .2 * lv)
    t = tarr(n); bs = lp_sweep(bs, np.geomspace(380, 600 + 2500 * lv + 800, n)); bs = sat(bs * .6, 1.6)
    if lv > .5:
        pad = np.zeros((n, 2))
        for s, (root, iv) in chords_at(T0, D, bar * 2):
            for m in [root + 24, root + 31]: put(pad, pad_note(m, bar * 2 + .5, a=.1, r=.3, gain=.2), (s - T0) * SR)
        bs += lp_sweep(pad, 1200 + 2000 * lv)
    return dr * .9 + bs * 1.0 + br * .8
WON = [[45, 57, 64, 67, 71, 72], [41, 53, 60, 64, 69, 71], [48, 55, 59, 62, 64, 67], [43, 55, 62, 64, 69, 74]]
def g_wonder(T0, D, lv):
    n = int(D * SR); tr = np.zeros((n, 2)); clen = 6.0; bell = np.zeros((n, 2))
    for s, _ in chords_at(T0, D, clen):
        ch = WON[int(round(s / clen)) % 4]
        for m in ch: put(tr, pad_note(m, clen + 3, det=8, a=1.6, r=2.0, vib=4, gain=.28), (s - T0) * SR)
        for k in range(8):
            put(bell, stereo(bell_note(ch[1 + k % 5] + 12, 3.0) * .5, -.6 + .25 * k % 1.2), ((s - T0) + 1.0 + k * .75) * SR)
    for k, m in enumerate(MOTIF):
        if D > 6: put(bell, stereo(bell_note(m + 12, 3.2) * .55, .2), (2.0 + 1.5 * k) * SR)
    return lp_sweep(tr, 2500 + 2500 * lv) + bell * .8
MOODS = {  # (generateur, envoi reverb, RMS cible dBFS)
    'calm': (g_calm, .9, -27), 'melancholy': (g_melancholy, .8, -25), 'tension': (g_tension, .45, -24),
    'dread': (g_dread, .5, -23), 'action': (g_action, .3, -18), 'wonder': (g_wonder, 1.0, -24)}

# ---------------- coups (hits) : (signal stereo, envoi reverb) ----------------
def h_impact():
    n = int(4.5 * SR); t = tarr(n)
    sub = sine_f(40 + 40 * np.exp(-t / .1), n) * np.exp(-t / .7) * .6
    body = thump(120, 50, .05, 2.0, .3, .3)
    crack = lp(noise(n), 5000) * np.exp(-t / .12) * .5 + lp(noise(n), 700) * np.exp(-t / .5) * .6
    y = sat(sub * 1.0 + np.pad(body, (0, n - len(body))) * .8 + crack, 1.5)
    return stereo(y, 0) * 1.0 + np.stack([lp(noise(n), 1200) * np.exp(-t / .8), lp(noise(n), 1200) * np.exp(-t / .8)], 1) * .15, 1.4
def h_boom():
    n = int(5.0 * SR); t = tarr(n)
    y = lp(noise(n), 380) * np.minimum(1, t / .12) * np.exp(-t / 1.3) + sine_f(48 * np.exp(-t / 3) + 28, n) * np.exp(-t / 1.6) * .8
    return stereo(sat(y * 1.1, 1.3), .3), 1.2
def h_riser(dur=2.0):
    n = int(dur * SR); t = tarr(n); u = t / dur
    ns = lp_sweep(np.stack([noise(n), noise(n)], 1), 300 * (28 ** u), kind='low') * (u ** 2.2)[:, None] * 1.0
    pt = (saw_f(110 * (6 ** u), n) + saw_f(110.8 * (6 ** u), n)) * .2; pt = lp(pt, 5000) * (u ** 2)
    y = ns + stereo(pt, 0) * 1.0 + stereo(sine_f(55 * (2 ** u), n), 0) * .25 * u[:, None]
    return y * np.minimum(1, (dur - t) / .04)[:, None], .35
def h_stinger():
    n = int(1.6 * SR); t = tarr(n); y = np.zeros((n, 2))
    for m, a in [(81, 1), (82, .8), (88, .7), (87, .6), (57, .7)]:
        for c, d in enumerate((-9, 9)): y[:, c] += a * saw_f(hz(m) * cents(d) * (1 - .02 * np.exp(-t / .05)), n, rng.random())
    y = lp(y, 5200) * (np.exp(-t / .35))[:, None] * np.minimum(1, t / .004)[:, None]
    y = sat(y * .5, 2.0) + stereo(thump(90, 45, .04, 1.6, .3, .15), 0) * .9
    return y, 1.0
def h_whoosh(dur=.9):
    n = int(dur * SR); t = tarr(n); u = t / dur; env = np.sin(np.pi * u) ** 2
    base = np.stack([noise(n), noise(n)], 1)
    y = lp_sweep(base, 600 + 5500 * np.sin(np.pi * u) ** 1.2) * env[:, None]
    y = y * np.stack([.4 + .6 * u, 1 - .6 * u], 1)
    return y * 1.2, .5
def h_heartbeat():
    n = int(1.2 * SR); y = np.zeros((n, 2)); th = thump(75, 40, .05, .5, .15, .05)
    put(y, stereo(th, 0), 0); put(y, stereo(th, 0), int(.33 * SR), gain=.65); return y * 1.2, .6
def h_braam(): return braam(33, 2.6, 1.1) * 1.1, .9
def h_reverse():
    dur = 2.2; n = int(dur * SR); t = tarr(n); y = hp(np.stack([noise(n), noise(n)], 1), 4500)
    for f in 205 * np.array([2, 3, 4.16, 5.43, 6.79, 8.21]): y += stereo(pulse_f(f, n, .5), 0) * .06
    y = hp(y, 3500) * np.exp(-t / .7)[:, None] * np.minimum(1, t / .003)[:, None]
    y = y[::-1].copy(); y = np.concatenate([y, np.zeros((int(.05 * SR), 2))]); y[-int(.05 * SR):] = 0
    return y * 1.0, .5
def h_knock():
    """coup de poing / d'epaule dans une porte en bois : resonance grave du panneau + claquement + vibration du cadre."""
    n = int(.9 * SR); t = tarr(n)
    body = sine_f(95 + 60 * np.exp(-t / .015), n) * np.exp(-t / .11) + sine_f(180, n) * np.exp(-t / .05) * .4
    knock = bp(noise(n), 300, 2200) * np.exp(-t / .03) * .9
    rattle = bp(noise(n), 1800, 5000) * np.exp(-t / .12) * (.5 + .5 * np.sign(np.sin(2 * np.pi * 31 * t))) * .12
    y = sat(body * 1.1 + knock + rattle, 1.8)
    return stereo(y, .15), .35
def h_woodcrash():
    """porte qui cede : craquement sec, eclats de bois en rafale, choc grave, chute de planches."""
    n = int(2.4 * SR); t = tarr(n); y = np.zeros(n)
    y += sine_f(70 * np.exp(-t / .4) + 35, n) * np.exp(-t / .35) * 1.1                      # choc grave
    y += lp(noise(n), 1800) * np.exp(-t / .18) * 1.2                                         # craquement
    y += bp(noise(n), 2500, 9000) * np.exp(-t / .05) * .8                                    # attaque seche
    for k in range(38):                                                                      # eclats (splinters)
        a = .01 + .55 * rng.random() ** 1.7; L = int((.008 + .03 * rng.random()) * SR); i0 = int(a * SR)
        g = (1 - a / .6) * (.4 + .6 * rng.random()); f1 = 900 + 3500 * rng.random()
        y[i0:i0 + L] += bp(noise(L), f1, f1 * 2.2) * np.exp(-np.arange(L) / (L / 4)) * g * 1.4
    for k in range(6):                                                                       # planches qui tombent
        a = .35 + 1.2 * rng.random(); L = int(.25 * SR); i0 = int(a * SR); tt = np.arange(L) / SR
        y[i0:i0 + L] += (sine_f(140 + 120 * rng.random(), L) * np.exp(-tt / .06) + bp(noise(L), 400, 2500) * np.exp(-tt / .03)) * (.35 + .25 * rng.random())
    y = sat(y, 1.6) * np.minimum(1, t / .002)
    L = stereo(y, -.2); R = stereo(np.roll(y, int(.006 * SR)), .2)
    return (L + R) * .6, .5
HITS = {'impact': h_impact, 'boom': h_boom, 'riser': h_riser, 'stinger': h_stinger, 'whoosh': h_whoosh,
        'heartbeat': h_heartbeat, 'braam': h_braam, 'reverse': h_reverse, 'knock': h_knock, 'woodcrash': h_woodcrash}
HIT_PEAK = {'impact': .92, 'boom': .7, 'riser': .5, 'stinger': .6, 'whoosh': .4, 'heartbeat': .55, 'braam': .75, 'reverse': .45, 'knock': .9, 'woodcrash': .95}
HIT_PRE = {'riser': 2.0, 'reverse': 2.25}     # ces coups FINISSENT a l'instant t

# ---------------- fichiers audio externes ----------------
def load_audio(path):
    ff = shutil.which('ffmpeg') or 'ffmpeg'
    r = subprocess.run([ff, '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True)
    if r.returncode != 0 or not r.stdout: raise RuntimeError('lecture impossible : ' + path + ' ' + r.stderr.decode('utf-8', 'replace')[:200])
    return np.frombuffer(r.stdout, np.float32).reshape(-1, 2).astype(np.float64)

def fade_curves(n, a, b):
    """gain d'entree sur a echantillons, de sortie sur b echantillons (en fin de n), puissance constante."""
    g = np.ones(n)
    if a: g[:min(a, n)] = np.sin(np.linspace(0, np.pi / 2, min(a, n)))
    if b: g[n - min(b, n):] *= np.cos(np.linspace(0, np.pi / 2, min(b, n)))
    return g

def main():
    global rng
    spec = json.load(open(sys.argv[1], encoding='utf-8')); out = sys.argv[2]
    DUR = float(spec['duration']); seed = int(spec.get('seed', 7)); N = int(round(DUR * SR)); PAD = 6 * SR
    M = np.zeros((N + PAD, 2)); MS = np.zeros_like(M); H = np.zeros_like(M); HS = np.zeros_like(M)
    cues = sorted(spec.get('cues', []), key=lambda c: c['t0'])
    for i, c in enumerate(cues):
        mood = c['mood']
        if mood == 'silence': continue
        if mood not in MOODS: raise SystemExit('humeur inconnue : ' + mood)
        gen, send, target = MOODS[mood]; lv = float(c.get('level', .5)); t0, t1 = float(c['t0']), min(float(c['t1']), DUR)
        xin = float(c.get('fade', 1.0)) if i > 0 or t0 > 0 else float(c.get('fade', 1.2))
        nxt = cues[i + 1] if i + 1 < len(cues) else None
        if nxt is None or nxt['mood'] == 'silence' or nxt['t0'] > t1 + .05: xout = 0.03 if (nxt is not None and nxt['mood'] == 'silence') else 1.2
        else: xout = float(nxt.get('fade', 1.0))
        if nxt is not None and nxt['t0'] > t1 + .05 and nxt['mood'] != 'silence': xout = 1.2
        rng = np.random.default_rng(seed * 131 + i)
        D = t1 - t0 + xout; seg = gen(t0, D, lv)[:int(D * SR)]
        seg = np.nan_to_num(seg); seg = seg * 10 ** ((target - rms_db(seg[int(min(xin, D / 2) * SR):])) / 20) * (.4 + .6 * lv)
        seg *= fade_curves(len(seg), int(xin * SR), int(xout * SR))[:, None]
        put(M, seg, t0 * SR); put(MS, seg, t0 * SR, gain=send)
    # coups
    for j, h in enumerate(spec.get('hits', [])):
        k = h['kind']
        if k not in HITS: raise SystemExit('coup inconnu : ' + k)
        rng = np.random.default_rng(seed * 977 + j); y, send = HITS[k](); y = np.nan_to_num(y)
        y = y / (np.abs(y).max() + 1e-9) * HIT_PEAK[k] * float(h.get('gain', 1.0))
        i0 = int((float(h['t']) - (len(y) / SR if k in ('riser', 'reverse') else 0)) * SR)
        put(H, y, i0); put(HS, y, i0, gain=send)
    # reverberation (musique + coups), ensuite ducking sous les voix
    ir = make_ir(3.0); ir_h = make_ir(3.6, 23)
    wet = reverb(MS, ir) * .38; hwet = reverb(HS, ir_h) * .45
    mus = M + wet
    # voix
    V = np.zeros_like(M); S = np.zeros_like(M)
    for v in spec.get('voices', []):
        put(V, load_audio(v['file']), float(v['t']) * SR, float(v.get('gain', 1.0)))
    for s in spec.get('sfx', []):
        x = load_audio(s['file']); p = float(s.get('pan', 0.0)); x = x * np.array([min(1, 1 - p), min(1, 1 + p)])
        put(S, x, float(s['t']) * SR, float(s.get('gain', 1.0)))
    env = np.abs(V).max(1); blk = int(.01 * SR); m = len(env) // blk
    act = (env[:m * blk].reshape(m, blk).max(1) > 10 ** (-45 / 20)).astype(float)
    act = maximum_filter1d(act, 25)                                # garde 250 ms apres la voix
    g_blk = 1 - (1 - 10 ** (-8 / 20)) * act
    g = np.interp(np.arange(len(env)) / blk, np.arange(m) + .5, g_blk) if m else np.ones(len(env))
    g = uniform_filter1d(g, int(.3 * SR)) if m else g             # lissage : attaque / relache
    mix = mus * g[:, None] + H + hwet + S + V
    FX = (H + hwet + S)[:N]; REST = (mus * g[:, None] + V)[:N]     # pour le controle des sons attendus
    mix = mix[:N]
    # fondu final tres court (pas de clic), limiteur doux a lissage, crete <= -1 dBFS
    f = min(int(.15 * SR), N); mix[-f:] *= np.linspace(1, 0, f)[:, None]
    ceil = 10 ** (-1.3 / 20); pk = np.abs(mix).max(1); gl = np.minimum(1.0, ceil / (pk + 1e-9))
    w = int(.03 * SR); gl = uniform_filter1d(minimum_filter1d(gl, w), w); mix *= gl[:, None]
    mix = np.clip(mix, -10 ** (-1.05 / 20), 10 ** (-1.05 / 20))
    wavfile.write(out, SR, np.round(mix * 32767).astype(np.int16))
    # controle des sons attendus (0 token) : chaque evenement visible doit s'entendre au-dessus de ce qui precede
    rep = []
    for e in spec.get('expect', []):
        t = float(e['t']); i0 = int(t * SR)
        if i0 >= N: continue
        a, b = max(0, i0 - int(.03 * SR)), min(N, i0 + int(.4 * SR)); g2 = gl[a:b, None]
        fx = 20 * np.log10(np.abs(FX[a:b] * g2).max() + 1e-9); rest = 20 * np.log10(np.abs(REST[a:b] * g2).max() + 1e-9)
        rep.append({'t': round(t, 2), 'what': e['what'], 'fx_db': round(fx, 1), 'rest_db': round(rest, 1)})
    json.dump(rep, open(os.path.splitext(out)[0] + '_check.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

if __name__ == '__main__':
    main()
