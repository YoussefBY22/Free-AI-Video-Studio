"""Telecharge le plus petit sous-ensemble utile d'echantillons pour la partition du style « Film muet 2 » (silent2).
Sources officielles uniquement, licences CC0 :
  - piano droit : VSCO 2 Community Edition (Versilian Studios), depot officiel https://github.com/sgossner/VSCO-2-CE  (Keys/Upright Nr1)
  (l'orgue a anches du moment tendre est synthetise dans tools/silent2_score.py : l'archive 7z de FreePats ne s'ouvre pas sans outil de plus)
Resultat : sounds/instruments/upright/*.flac (mono 44,1 kHz, une note par fichier, debut recale) et 
plus sounds/instruments/CREDITS.txt. Relancer ne retelecharge pas ce qui existe deja.
Usage : python tools/fetch_instruments.py   (depuis mascot-studio/)"""
import os, re, sys, json, subprocess, shutil, tempfile, urllib.request
import numpy as np, soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, '..', '..', 'sounds', 'instruments'))
API = 'https://api.github.com/repos/sgossner/VSCO-2-CE/contents/Keys/Upright%20Nr1'
RAW = 'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/Keys/Upright%20Nr1/'
SR = 44100

def get(url, dest):   # curl : le magasin de certificats de Python n'est pas fiable sur ce PC
    subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '300', '-o', dest, url], check=True)

def trim_save(src, dst, seconds=7.0, mono=True):
    x, sr = sf.read(src, always_2d=True)
    x = x.mean(1) if mono else x
    if sr != SR:
        from scipy.signal import resample_poly
        from math import gcd
        g = gcd(sr, SR); x = resample_poly(x, SR // g, sr // g, axis=0)
    pk = np.abs(x).max() + 1e-9
    on = int(np.argmax(np.abs(x) > pk * 0.02)); on = max(0, on - int(0.004 * SR))
    x = x[on:on + int(seconds * SR)]
    n = len(x); fade = int(min(1.2, seconds * .2) * SR)
    x[n - fade:] *= np.linspace(1, 0, fade) ** 2
    sf.write(dst, x.astype(np.float32), SR, format='FLAC', subtype='PCM_16')

def piano():
    d = os.path.join(OUT, 'upright'); os.makedirs(d, exist_ok=True)
    files = [x['name'] for x in json.loads(subprocess.run(['curl', '-fsSL', API], check=True, capture_output=True).stdout) if x['name'].endswith('.wav')]
    pick = {}
    for n in files:   # une note, une couche (pp / mf / f) : on garde la premiere prise (RR) disponible
        m = re.match(r'UR1_([A-G]#?\d)_(pp|mf|f)_RR(\d)\.wav', n)
        if m: pick.setdefault((m.group(1), m.group(2)), n)
    tmp = tempfile.mkdtemp(prefix='vsco_')
    for (note, lay), n in sorted(pick.items()):
        dst = os.path.join(d, f'{note}_{lay}.flac')
        if os.path.exists(dst): continue
        w = os.path.join(tmp, n); get(RAW + n.replace(' ', '%20'), w)
        trim_save(w, dst, 7.0 if int(note[-1]) <= 4 else 5.0); os.remove(w); print('piano', dst, flush=True)
    shutil.rmtree(tmp, ignore_errors=True)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    piano()
    open(os.path.join(OUT, 'CREDITS.txt'), 'w', encoding='utf-8').write(
        'Piano droit : VSCO 2 Community Edition (Versilian Studios), Keys/Upright Nr1, licence CC0 1.0\n'
        '  https://github.com/sgossner/VSCO-2-CE  (une prise par note et par couche pp/mf/f, convertie en FLAC mono 44,1 kHz, debut recale)\n'
        'Orgue a anches : synthetise en Python (additif), aucun echantillon.\n')
    tot = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(OUT) for f in fs)
    print('taille totale', round(tot / 1e6, 1), 'Mo')
