// Essai de voix pour un personnage : fabrique SES repliques avec plusieurs voix, une piste a ecouter par voix.
// Rien n'est colle a la video : on ecoute, on choisit, puis on met « voice=... » sur la ligne « # cast: ».
//
// Usage : node tools/voix_essai.js scripts/episode.txt DEX [am_adam,am_echo,...] [--expressif]
//   --expressif : la voix Kokoro choisie sert de modele a Chatterbox, qui rejoue chaque replique AVEC EMOTION
//                 (reglage « exaggeration » selon l'emotion entre parentheses). Lent : environ 10 a 15 min pour 12 repliques.
//   sans liste de voix : voix d'homme Kokoro favorites (data/voix-favoris.json).
// Sortie : output/voix-essai/<script>-<PERSO>/<voix>.mp3 (+ liste.txt avec les repliques)
// Tout se fait sur le PC (Kokoro, local), 0 token.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPR = process.argv.includes('--expressif');
const [script, who, list] = process.argv.slice(2).filter((a) => a !== '--expressif');
if (!script || !who) { console.log('Usage : node tools/voix_essai.js scripts/episode.txt PERSONNAGE [voix1,voix2]'); process.exit(1); }

// vitesse par emotion (comme la fabrication des videos)
const RATE = { neutral: 0, happy: 6, tired: -12, surprised: 8, angry: 4, thinking: -6, sad: -10 };
const NAME = who.toUpperCase();
const re = new RegExp(`^(?:@[\\d.]+\\s+)?${NAME}\\s*(?:\\(([^)]*)\\))?\\s*:\\s*(.+)$`);
const lines = fs.readFileSync(script, 'utf8').split(/\r?\n/).map((l) => l.trim().match(re)).filter(Boolean)
  .map((m) => ({ emo: (m[1] || 'neutral').toLowerCase(), text: m[2].replace(/\s*(\.{2,}|…)\s*/g, ', ') }));
if (!lines.length) { console.log(`Aucune replique de ${NAME} dans ${script}.`); process.exit(1); }

let voices = list ? list.split(',') : JSON.parse(fs.readFileSync(path.join(ROOT, 'data/voix-favoris.json'), 'utf8'))
  .filter((k) => /^kokoro-[ab]m_/.test(k)).map((k) => k.replace('kokoro-', ''));
voices = voices.map((v) => v.replace(/^kokoro-/, ''));

const out = path.join(ROOT, 'output', 'voix-essai', `${path.basename(script, '.txt')}-${NAME}`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'liste.txt'), lines.map((l, i) => `${i + 1}. (${l.emo}) ${l.text}`).join('\n') + '\n');
const t0 = Date.now();

// emotion -> intensite pour Chatterbox (0,5 = normal ; au-dessus = plus joue)
const EXAG = { neutral: 0.55, tired: 0.45, thinking: 0.6, happy: 0.85, surprised: 1.0, sad: 0.95, angry: 1.0, scared: 1.0 };
// la ponctuation aide la voix a jouer : une question qui tombe, un temps avant le mot qui fait mal
const jouer = (t, emo) => emo === 'sad' ? t.replace(/^Who is /, 'Who... is ').replace(/\?$/, '?..') : emo === 'surprised' ? t.replace(/\.$/, '!') : t;
const PY = path.join(ROOT, 'voice-env', 'Scripts', 'python.exe');

if (EXPR) {
  for (const v of voices) {
    const tmp = path.join(out, `_${v}`); fs.mkdirSync(tmp, { recursive: true });
    // 1. modele de voix : Kokoro lit un court passage vivant (~10 s)
    const ref = path.join(out, `modele-${v}.wav`);
    if (!fs.existsSync(ref)) {
      fs.writeFileSync(path.join(tmp, 'ref.json'), JSON.stringify([{ i: 0, voice: v, speed: 1, out: ref, text: "Wait, are you serious right now? No way. That is the craziest thing I have ever heard! Okay, okay, let me think about this for a second." }]));
      spawnSync('python', [path.join(ROOT, 'kokoro_tts.py'), path.join(tmp, 'ref.json'), path.join(tmp, 'refres.json')]);
    }
    // 2. Chatterbox rejoue chaque replique avec cette voix et l'emotion
    const jobs = lines.map((l, i) => ({ i, text: jouer(l.text, l.emo), ref, exaggeration: EXAG[l.emo] ?? 0.6, cfg: 0.3, out: path.join(tmp, `l${i}.wav`) }));
    fs.writeFileSync(path.join(tmp, 'jobs.json'), JSON.stringify(jobs));
    const threads = String(process.env.FILS || 6);   // 6 fils : le PC reste utilisable
    const r = spawnSync(PY, [path.join(ROOT, 'clone.py'), path.join(tmp, 'jobs.json'), path.join(tmp, 'res.json'), threads], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const ok = jobs.filter((j) => fs.existsSync(j.out));
    if (!ok.length) { console.log(`${v} expressif : echec ${(r.stderr || '').slice(-300)}`); continue; }
    const args = ['-y', '-loglevel', 'error'];
    ok.forEach((j) => args.push('-i', j.out));
    const parts = ok.map((_, k) => `[${k}:a]aresample=24000,apad=pad_dur=0.8[a${k}]`).join(';');
    args.push('-filter_complex', `${parts};${ok.map((_, k) => `[a${k}]`).join('')}concat=n=${ok.length}:v=0:a=1[o]`, '-map', '[o]', '-b:a', '128k', path.join(out, `${v}-expressif.mp3`));
    spawnSync('ffmpeg', args);
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`${v}-expressif.mp3 (${ok.length} repliques)`);
  }
  console.log(`
Dossier : ${out}
Duree : ${((Date.now() - t0) / 60000).toFixed(1)} min, sur le PC, 0 token.`);
  process.exit(0);
}

for (const v of voices) {
  const tmp = path.join(out, `_${v}`);
  fs.mkdirSync(tmp, { recursive: true });
  const jobs = lines.map((l, i) => ({ i, text: l.text, voice: v, speed: +(1 + (RATE[l.emo] ?? 0) / 100).toFixed(2), out: path.join(tmp, `l${i}.wav`) }));
  fs.writeFileSync(path.join(tmp, 'jobs.json'), JSON.stringify(jobs));
  const r = spawnSync('python', [path.join(ROOT, 'kokoro_tts.py'), path.join(tmp, 'jobs.json'), path.join(tmp, 'res.json')], { encoding: 'utf8' });
  const ok = jobs.filter((j) => fs.existsSync(j.out));
  if (!ok.length) { console.log(`${v} : echec ${(r.stderr || '').slice(-200)}`); continue; }
  // une piste : les repliques a la suite, 0,8 s de silence entre chacune
  const args = ['-y', '-loglevel', 'error'];
  ok.forEach((j) => args.push('-i', j.out));
  const parts = ok.map((_, k) => `[${k}:a]aresample=24000,apad=pad_dur=0.8[a${k}]`).join(';');
  args.push('-filter_complex', `${parts};${ok.map((_, k) => `[a${k}]`).join('')}concat=n=${ok.length}:v=0:a=1[o]`, '-map', '[o]', '-b:a', '128k', path.join(out, `${v}.mp3`));
  spawnSync('ffmpeg', args);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${v}.mp3 (${ok.length} repliques)`);
}
console.log(`\nDossier : ${out}\nDuree : ${((Date.now() - t0) / 1000).toFixed(0)} s, sur le PC, 0 token.`);
