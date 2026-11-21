#!/usr/bin/env node
// Analyse d'une video de reference, 0 token : plans, rythme, son, transcription, une planche.
// Usage : node tools/reference.js <fichier ou lien> [--name nom]
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process'; import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const ni = args.indexOf('--name');
const name0 = ni >= 0 ? args.splice(ni, 2)[1] : null;
const src = args[0];
if (!src) { console.log('Usage : node tools/reference.js <fichier ou lien> [--name nom]'); process.exit(1); }
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'reference';
const t0 = Date.now();
const run = (cmd, a, o = {}) => spawnSync(cmd, a, { encoding: 'utf8', maxBuffer: 1 << 28, ...o });

let dir, video;
if (/^https?:\/\//.test(src)) {
  const name = name0 || slug(run('yt-dlp', ['--get-title', '--no-warnings', src]).stdout || 'reference');
  dir = path.join(ROOT, 'references', name); fs.mkdirSync(dir, { recursive: true });
  video = path.join(dir, 'source.mp4');
  if (!fs.existsSync(video)) {
    console.log('Telechargement...');
    const r = run('yt-dlp', ['-f', 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]/b', '--merge-output-format', 'mp4',
      '--no-warnings', '--no-progress', '-o', path.join(dir, 'source.%(ext)s'), src]);
    if (r.status) { console.log(r.stderr); process.exit(1); }
  }
} else {
  const f = path.resolve(src);
  if (!fs.existsSync(f)) { console.log('Fichier introuvable : ' + f); process.exit(1); }
  const name = name0 || slug(path.basename(f, path.extname(f)));
  dir = path.join(ROOT, 'references', name); fs.mkdirSync(dir, { recursive: true });
  video = path.join(dir, 'source' + path.extname(f));
  if (!fs.existsSync(video)) fs.copyFileSync(f, video);
}

const dur = parseFloat(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video]).stdout) || 0;
const vs = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', video]).stdout.trim();

// plans
console.log('Detection des plans...');
const detect = th => [...run('ffmpeg', ['-hide_banner', '-i', video, '-vf', `select='gt(scene,${th})',showinfo`, '-an', '-f', 'null', '-']).stderr
  .matchAll(/pts_time:([\d.]+)/g)].map(m => parseFloat(m[1])).filter(t => t > 0.3 && t < dur - 0.3);
let seuil = 0.3, cuts = detect(seuil);
if (cuts.length + 1 < dur / 8) { seuil = 0.12; cuts = detect(seuil); }  // peu de plans : video animee, on baisse le seuil
const bounds = [0, ...cuts, dur];
let plans = [];
for (let i = 0; i < bounds.length - 1; i++) {
  const s = bounds[i], e = bounds[i + 1];
  if (e - s < 0.25 && plans.length) plans[plans.length - 1].fin = e; else plans.push({ debut: s, fin: e });
}
plans = plans.map((p, i) => ({ n: i + 1, debut: +p.debut.toFixed(2), fin: +p.fin.toFixed(2), duree: +(p.fin - p.debut).toFixed(2) }));

// son
const au = run('ffmpeg', ['-hide_banner', '-i', video, '-vn', '-af', 'volumedetect,silencedetect=n=-35dB:d=0.4', '-f', 'null', '-']).stderr;
const g = re => { const m = au.match(re); return m ? parseFloat(m[1]) : null; };
const sil = [...au.matchAll(/silence_duration: ([\d.]+)/g)].reduce((a, m) => a + parseFloat(m[1]), 0);
const son = au.includes('mean_volume')
  ? { niveau_moyen_dB: g(/mean_volume: (-?[\d.]+)/), pic_dB: g(/max_volume: (-?[\d.]+)/), silence_pct: dur ? Math.round(100 * sil / dur) : null }
  : { niveau_moyen_dB: null, pic_dB: null, silence_pct: null, note: 'pas de piste audio' };

// transcription
console.log('Transcription (Whisper small, processeur)...');
const tr = run('python', ['-I', path.join(__dirname, 'reference_whisper.py'), video, path.join(dir, 'transcript.txt')]);
const trLine = (tr.stdout || '').trim().split('\n').pop() || ('echec : ' + (tr.stderr || '').slice(-200));

// planche : une image au milieu de chaque plan, 24 max
console.log('Planche...');
let pick = plans;
if (plans.length > 24) pick = Array.from({ length: 24 }, (_, i) => plans[Math.round(i * (plans.length - 1) / 23)]);
const tmp = path.join(dir, '_vign'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
const font = 'C\\:/Windows/Fonts/arialbd.ttf';
const [W, H] = vs.split(',').map(Number);
const tw = 320, th = Math.round(tw * (H / W) / 2) * 2 || 180;
pick.forEach((p, i) => {
  const mid = (p.debut + p.fin) / 2;
  const lab = `${p.n}  ${p.debut.toFixed(1)}s`;
  run('ffmpeg', ['-y', '-v', 'error', '-ss', String(mid), '-i', video, '-frames:v', '1', '-vf',
    `scale=${tw}:${th},drawtext=fontfile='${font}':text='${lab}':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=4`,
    path.join(tmp, `v${String(i).padStart(2, '0')}.jpg`)]);
});
const cols = Math.min(pick.length, th > tw ? 8 : 6), rows = Math.ceil(pick.length / cols);
run('ffmpeg', ['-y', '-v', 'error', '-start_number', '0', '-framerate', '1', '-i', path.join(tmp, 'v%02d.jpg'), '-vf', `tile=${cols}x${rows}`, '-frames:v', '1', '-q:v', '4', path.join(dir, 'planche.jpg')]);
fs.rmSync(tmp, { recursive: true, force: true });

const moy = plans.length ? dur / plans.length : 0;
const mesures = {
  source: path.relative(ROOT, video), resolution: vs, duree_s: +dur.toFixed(1), nb_plans: plans.length, seuil_scene: seuil,
  duree_moyenne_plan_s: +moy.toFixed(2), plans_par_seconde: dur ? +(plans.length / dur).toFixed(2) : 0, son,
  texte_a_l_ecran: null, transcription: trLine, plans, duree_outil_s: +((Date.now() - t0) / 1000).toFixed(0),
};
fs.writeFileSync(path.join(dir, 'mesures.json'), JSON.stringify(mesures, null, 1));
console.log(`Reference : ${path.relative(path.join(ROOT, '..'), dir)}`);
console.log(`1. Duree ${dur.toFixed(1)} s, format ${vs}`);
console.log(`2. ${plans.length} plans, moyenne ${moy.toFixed(2)} s, ${mesures.plans_par_seconde} plan/s`);
console.log(`3. Son : moyen ${son.niveau_moyen_dB} dB, pic ${son.pic_dB} dB, silence ${son.silence_pct}%`);
console.log(`4. Voix : ${trLine}`);
console.log(`5. Fichiers : planche.jpg, mesures.json, transcript.txt (${mesures.duree_outil_s} s)`);
