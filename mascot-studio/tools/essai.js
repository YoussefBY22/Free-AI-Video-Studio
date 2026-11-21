// Essai d'un style ou d'un script : fabrique la video, puis une planche d'une image par plan. Tout sur le PC, 0 token.
//   node tools/essai.js scripts/exemple_pixel.txt            rendu final 1080p + planche
//   node tools/essai.js scripts/exemple_pixel.txt --draft    brouillon 540p (plus rapide)
//   node tools/essai.js scripts/exemple_pixel.txt --zoom 13  en plus : l'image de la seconde 13, en grand
//   node tools/essai.js scripts/exemple_pixel.txt --keep     garde le projet dans la bibliotheque (sinon il est supprime)
// Le script demarre son propre serveur : il prend toujours le code a jour, et ne touche pas au serveur de l'utilisateur.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build, render, OUT, ROOT } from '../lib/pipeline.js';
import { start } from '../server.js';

const args = process.argv.slice(2), file = args.find((a) => !a.startsWith('--') && a.endsWith('.txt'));
if (!file) { console.error('Usage : node tools/essai.js <script.txt> [--draft] [--zoom <secondes>] [--keep]'); process.exit(1); }
const quality = args.includes('--draft') ? 'draft' : 'final', zoom = args.includes('--zoom') ? parseFloat(args[args.indexOf('--zoom') + 1]) : null;
const dest = path.join(ROOT, 'cache', 'essai'); fs.mkdirSync(dest, { recursive: true });

const server = await start(0);
const t0 = Date.now();
const b = await build(fs.readFileSync(file, 'utf8'));
console.log(`Projet ${b.id} : ${b.shots} plans, ${b.lines} repliques, ${b.duration.toFixed(1)} s (voix en ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
for (const w of b.warnings) console.log('  ATTENTION : ' + w);
const r = await render(b.id, { quality, port: server.address().port });
console.log(`Rendu ${quality} en ${r.seconds.toFixed(0)} s (${(r.seconds / b.duration).toFixed(1)} fois la duree de la video), ${r.note}`);
for (const o of r.overflow || []) console.log(`  ATTENTION : plan ${o.shot + 1}, ${o.what} depasse du cadre`);

// planche : une image par plan, prise aux deux tiers du plan (quand le dessin est en place)
const sb = JSON.parse(fs.readFileSync(path.join(OUT, b.id, 'storyboard.json'), 'utf8'));
const frames = sb.shots.map((s) => `eq(n\\,${Math.round((s.start + (s.end - s.start) * 0.66) * (sb.fps || 30))})`).join('+');
const cols = Math.min(sb.shots.length, sb.style === "silent2" ? 7 : 8), rows = Math.ceil(sb.shots.length / cols), sheet = path.join(dest, `${b.id}.jpg`);
const ff = (a) => spawnSync('ffmpeg', ['-y', '-v', 'error', ...a], { encoding: 'utf8', windowsHide: true });
ff(['-i', r.file, '-vf', `select='${frames}',scale=${sb.style === "silent2" ? 270 : 200}:-1,tile=${cols}x${rows}`, '-frames:v', '1', sheet]);
console.log('Planche : ' + sheet);
if (zoom != null) { const z = path.join(dest, `${b.id}_zoom.jpg`); ff(['-ss', String(zoom), '-i', r.file, '-frames:v', '1', '-vf', 'scale=540:-1', z]); console.log('Zoom    : ' + z); }
if (args.includes('--keep')) console.log('Video   : ' + r.file);
else { const kept = path.join(dest, `${b.id}.mp4`); fs.copyFileSync(r.file, kept); fs.rmSync(path.join(OUT, b.id), { recursive: true, force: true }); console.log('Video   : ' + kept + ' (projet retire de la bibliotheque)'); }
process.exit(0);
