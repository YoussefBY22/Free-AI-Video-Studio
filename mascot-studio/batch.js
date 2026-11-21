// Mode lot ("je dors") : fabrique toutes les videos d'un dossier de scripts, sans Claude, et ecrit un rapport.
//   node batch.js lots/<nom>            rend chaque .txt du dossier en 1080p
//   node batch.js lots/<nom> --draft    en brouillon 540p
// Relancer la meme commande reprend la ou le lot s'est arrete : les videos deja reussies ne sont pas refaites.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build, render, OUT, powerModes } from './lib/pipeline.js';
import { start } from './server.js';

const args = process.argv.slice(2);
const dir = path.resolve(args.find((a) => !a.startsWith('--')) || '');
if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) { console.error('Usage : node batch.js <dossier de scripts> [--draft]'); process.exit(1); }
const quality = args.includes('--draft') ? 'draft' : 'final';
const reportFile = path.join(dir, 'rapport.json');
const report = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : { started: new Date().toISOString(), videos: {} };
const scripts = fs.readdirSync(dir).filter((f) => f.endsWith('.txt') && f !== 'rapport.txt').sort();
const by = fs.existsSync(path.join(dir, 'usage.json')) ? 'Claude' : 'toi';

// Controle automatique d'une video rendue : le fichier existe, sa duree est la bonne, il a du son, la voix est la bonne.
function check(file, expected, b) {
  const problems = [];
  if (!fs.existsSync(file) || fs.statSync(file).size < 50000) return ['fichier video absent ou vide'];
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', file], { encoding: 'utf8', windowsHide: true });
  const j = JSON.parse(r.stdout || '{}'), d = parseFloat(j.format?.duration || 0);
  if (Math.abs(d - expected) > 0.6) problems.push(`duree ${d.toFixed(1)} s au lieu de ${expected.toFixed(1)} s`);
  if (!(j.streams || []).some((s) => s.codec_type === 'audio')) problems.push('pas de son');
  for (const w of b.warnings || []) problems.push(w);
  // image noire : on cherche un passage presque noir d'au moins 0,4 s (sur une copie reduite, pour aller vite)
  const bd = spawnSync('ffmpeg', ['-v', 'info', '-i', file, '-vf', 'scale=270:-2,blackdetect=d=0.4:pix_th=0.03', '-an', '-f', 'null', '-'], { encoding: 'utf8', windowsHide: true, maxBuffer: 3e7 });
  for (const m of String(bd.stderr || '').matchAll(/black_start:([\d.]+).*?black_duration:([\d.]+)/g)) problems.push(`image noire pendant ${(+m[2]).toFixed(1)} s a partir de ${(+m[1]).toFixed(1)} s`);
  // plan trop court pour etre lu : le texte affiche (carte, titre, liste) demande environ 0,6 s + 0,22 s par mot
  try {
    const sb = JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'storyboard.json'), 'utf8'));
    sb.shots.forEach((s, i) => {
      const txt = [s.sceneArg || '', ...(s.overlays || []).map((o) => [o.text || '', ...(o.items || [])].join(' '))].join(' ').replace(/[;@=:]/g, ' ');
      const n = txt.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length, d = s.end - s.start;
      if (n >= 3 && d < 0.6 + 0.22 * n) problems.push(`plan ${i + 1} trop court pour etre lu (${n} mots affiches en ${d.toFixed(1)} s)`);
    });
  } catch {}
  for (const o of b.overflow || []) problems.push(`plan ${o.shot + 1} : ${o.what} depasse du cadre`);
  if (expected < 8) problems.push('video tres courte (moins de 8 s)');
  if (expected > 75) problems.push('video longue (plus de 75 s)');
  return problems;
}
let lastTick = 0;
const tick = (name, step, progress = 0) => {   // avancement lu par la page « Mode automatique »
  if (step === 'rendu' && Date.now() - lastTick < 1500) return;
  lastTick = Date.now(); report.current = { name, step, progress: +progress.toFixed(2) }; save();
};
function save() {
  report.updated = new Date().toISOString();
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 1));
  const v = Object.entries(report.videos), ok = v.filter(([, x]) => x.state === 'ok'), warn = v.filter(([, x]) => x.state === 'a_verifier'), ko = v.filter(([, x]) => x.state === 'echec');
  const lines = [`LOT ${path.basename(dir)}`, `${ok.length} reussie(s), ${warn.length} a verifier, ${ko.length} en echec, sur ${scripts.length} script(s).`, ''];
  for (const [name, x] of v) {
    lines.push(`${x.state === 'ok' ? 'OK        ' : x.state === 'a_verifier' ? 'A VERIFIER' : 'ECHEC     '} ${name}`);
    if (x.file) lines.push(`           ${x.file}  (${x.duration} s, rendu en ${x.render_seconds} s)`);
    for (const p of x.problems || []) lines.push(`           - ${p}`);
    if (x.error) lines.push(`           - ${x.error}`);
  }
  fs.writeFileSync(path.join(dir, 'rapport.txt'), lines.join('\r\n') + '\r\n');
}

const server = await start(0);
const p = powerModes();
console.log(`Lot ${path.basename(dir)} : ${scripts.length} script(s), qualite ${quality}, puissance ${p.mode}`);
for (const name of scripts) {
  if (report.videos[name]?.state === 'ok') { console.log(`= ${name} (deja fait)`); continue; }
  const t0 = Date.now();
  try {
    let b = null;
    tick(name, 'voix');
    for (let attempt = 1; attempt <= 2 && !b; attempt++) {   // la voix en ligne echoue parfois : un second essai reprend le cache
      try { b = await build(fs.readFileSync(path.join(dir, name), 'utf8'), () => {}, { by }); }
      catch (e) {   // plus de voix de secours : un second essai apres une pause si c'est le reseau, sinon ECHEC avec la raison
        if (attempt === 1 && /réseau|indisponible/i.test(e.message)) { await new Promise((r) => setTimeout(r, 20000)); continue; }
        throw e;
      }
    }
    const r = await render(b.id, { quality, cover: true, port: server.address().port, onProgress: (k) => tick(name, 'rendu', k) });
    tick(name, 'controle', 1);
    const problems = check(r.file, b.duration, { ...b, overflow: r.overflow });
    report.videos[name] = { state: problems.length ? 'a_verifier' : 'ok', id: b.id, file: path.relative(path.resolve(dir, '..', '..'), r.file), duration: +b.duration.toFixed(1), render_seconds: Math.round(r.seconds), total_seconds: Math.round((Date.now() - t0) / 1000), problems };
    console.log(`${problems.length ? '!' : '+'} ${name} -> ${path.basename(r.file)} (${Math.round(r.seconds)} s)${problems.length ? ' : ' + problems.join(' ; ') : ''}`);
  } catch (e) {
    report.videos[name] = { state: 'echec', error: String(e.message || e).slice(0, 700) };
    console.log(`x ${name} : ${report.videos[name].error}`);
  }
  save();
}
report.finished = new Date().toISOString();
delete report.current;
save();
try { fs.unlinkSync(path.join(dir, 'run.json')); } catch {}
console.log('Rapport : ' + path.join(dir, 'rapport.txt'));
process.exit(0);
