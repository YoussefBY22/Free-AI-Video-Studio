// Colle plusieurs morceaux déjà rendus (ciné 3D, stickman, motion) en UNE vidéo de chaîne, sur le PC (0 token).
// Usage : node tools/assembler.mjs "<titre>" <id1> <id2> ... [--channel slug]
//   chaque id = un dossier de output/ qui contient <id>_final.mp4 (ou _draft.mp4 si pas de final).
// Résultat : output/<titre-court>-<date>/<id>_final.mp4 + cover.jpg + meta.json (style "mix", liste des morceaux) + script.txt.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'output');
const args = process.argv.slice(2); const ci = args.indexOf('--channel'); const channel = ci >= 0 ? args.splice(ci, 2)[1] : null;
const [title, ...parts] = args;
if (!title || parts.length < 2) { console.error('Usage : node tools/assembler.mjs "<titre>" <id1> <id2> ...'); process.exit(1); }
const files = parts.map((id) => { const d = path.join(OUT, id); const f = ['final', 'draft'].map((q) => path.join(d, `${id}_${q}.mp4`)).find((x) => fs.existsSync(x)); if (!f) throw new Error('Pas de vidéo dans ' + d); return f; });
const dur = (f) => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());
const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
const id = `${slug}-${String(d.getFullYear()).slice(2)}${p2(d.getMonth() + 1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
const dir = path.join(OUT, id); fs.mkdirSync(dir, { recursive: true });
const out = path.join(dir, `${id}_final.mp4`);
const inputs = files.flatMap((f) => ['-i', f]);
const norm = files.map((_, i) => `[${i}:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=30,setsar=1,format=yuv420p[v${i}];[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`).join(';');
const cat = files.map((_, i) => `[v${i}][a${i}]`).join('') + `concat=n=${files.length}:v=1:a=1[v][a]`;
const t0 = Date.now();
execFileSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', `${norm};${cat}`, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]);
const cover0 = path.join(OUT, parts[parts.length - 1], 'cover.jpg');
if (fs.existsSync(cover0)) fs.copyFileSync(cover0, path.join(dir, 'cover.jpg')); else execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', '1', '-i', out, '-frames:v', '1', path.join(dir, 'cover.jpg')]);
const durations = files.map(dur), total = dur(out);
const scripts = parts.map((p) => { const s = path.join(OUT, p, 'script.txt'); return fs.existsSync(s) ? `// ===== morceau ${p}\n` + fs.readFileSync(s, 'utf8') : ''; }).join('\n\n');
fs.writeFileSync(path.join(dir, 'script.txt'), scripts);
const metas = parts.map((p) => { try { return JSON.parse(fs.readFileSync(path.join(OUT, p, 'meta.json'), 'utf8')); } catch { return {}; } });
fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ id, title, style: 'mix', channel, created: Date.now(), duration: total, lines: metas.reduce((n, m) => n + (m.lines || 0), 0), shots: metas.reduce((n, m) => n + (m.shots || 0), 0), script_by: 'Claude', parts: parts.map((p, i) => ({ id: p, style: metas[i].style || '?', duration: durations[i] })), renders: [{ quality: 'final', file: path.basename(out), seconds: (Date.now() - t0) / 1000, at: Date.now(), by: 'ffmpeg (local), assemblage de ' + parts.length + ' morceaux', note: '' }] }, null, 1));
console.log(`Vidéo : output/${id}/${path.basename(out)} (${total.toFixed(1)} s, ${parts.length} morceaux : ${metas.map((m) => m.style).join(' + ')})`);
