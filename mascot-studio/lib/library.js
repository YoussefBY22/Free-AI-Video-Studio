// Bibliotheque des videos, tableau de bord, ouverture du dossier local, corbeille du studio. Aucun token : que des fichiers.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, OUT, powerModes, setPowerMode } from './pipeline.js';
import { PROJECTS, SOUNDS, EXTRAS } from './clip.js';

const BASE = path.resolve(ROOT, '..');
const TRASH = path.join(BASE, '_corbeille');
const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

function dirSize(dir) {
  let n = 0;
  try { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); n += e.isDirectory() ? dirSize(p) : fs.statSync(p).size; } } catch {}
  return n;
}

export function mascotProjects() {
  if (!fs.existsSync(OUT)) return [];
  return fs.readdirSync(OUT).filter((id) => ID.test(id) && fs.existsSync(path.join(OUT, id, 'storyboard.json'))).map((id) => {
    const dir = path.join(OUT, id);
    const meta = readJson(path.join(dir, 'meta.json'), {});
    let sb = null;
    if (!meta.title) sb = readJson(path.join(dir, 'storyboard.json'), {});
    const videos = fs.readdirSync(dir).filter((f) => f.endsWith('.mp4')).map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, url: `/output/${id}/${f}`, size: st.size, time: st.mtimeMs, quality: /_final\.mp4$/.test(f) ? 'final' : 'draft' };
    }).sort((a, b) => (a.quality === b.quality ? b.time - a.time : a.quality === 'final' ? -1 : 1));
    const st = fs.statSync(path.join(dir, 'storyboard.json'));
    return {
      id, title: meta.title || sb?.title || id, style: meta.style || sb?.style || 'blocks', duration: meta.duration || sb?.duration || 0,
      created: meta.created || st.mtimeMs, lines: meta.lines ?? sb?.lines?.length ?? 0, shots: meta.shots ?? sb?.shots?.length ?? 0,
      script_by: meta.script_by || 'inconnu', voice: meta.voice || null, build_seconds: meta.build_seconds || null,
      renders: meta.renders || [], edits: meta.edits || [], videos, usage: readJson(path.join(dir, 'usage.json')), editable: !!meta.title,
      // classement choisi par Youssef (serie, chaine de destination) : fichier a part, jamais ecrase par une fabrication
      series: readJson(path.join(dir, 'tags.json'), {}).series || '', channel: readJson(path.join(dir, 'tags.json'), {}).channel || '',
    };
  }).sort((a, b) => b.created - a.created);
}

function clipStats() {
  const out = { projects: 0, clips: 0, rendered: 0, sources: 0, usage: [] };
  if (!fs.existsSync(PROJECTS)) return out;
  for (const name of fs.readdirSync(PROJECTS)) {
    const dir = path.join(PROJECTS, name);
    const proj = readJson(path.join(dir, 'project.json'));
    if (!proj) continue;
    out.projects++;
    const edits = readJson(path.join(dir, 'edits.json'), { clips: [] });
    out.clips += edits.clips?.length || 0;
    out.rendered += Object.values(readJson(path.join(dir, 'clips', 'render.json'), {})).filter((r) => r.file).length;
    try { if (proj.source && proj.source.startsWith(dir)) out.sources += fs.statSync(proj.source).size; } catch {}
    const u = readJson(path.join(dir, 'usage.json'));
    if (u) out.usage.push({ kind: 'Clipping', name: proj.title || name, clips: edits.clips?.length || 0, ...u });
  }
  return out;
}

export function dashboard() {
  const mascots = mascotProjects();
  const clip = clipStats();
  let free = 0, total = 0;
  try { const s = fs.statfsSync(BASE); free = s.bavail * s.bsize; total = s.blocks * s.bsize; } catch {}
  const disk = { free, total, mascot: dirSize(OUT), clip: dirSize(PROJECTS), cache: dirSize(path.join(ROOT, 'cache')), sounds: dirSize(SOUNDS), trash: dirSize(TRASH) };
  const drafts = mascots.flatMap((p) => (p.videos.some((v) => v.quality === 'final') ? p.videos.filter((v) => v.quality === 'draft') : []));
  const tips = [];
  const gb = (n) => (n / 1e9).toFixed(1) + ' Go', mb = (n) => Math.round(n / 1e6) + ' Mo';
  if (total && free < 20e9) tips.push({ level: 'warn', text: `Il ne reste que ${gb(free)} libres sur le disque. Un clipping telecharge 100 a 300 Mo par video.` });
  if (disk.trash > 1e6) tips.push({ level: 'info', text: `La corbeille du studio contient ${mb(disk.trash)} : vide le dossier _corbeille quand tu es sur.` });
  if (drafts.length) tips.push({ level: 'info', text: `${drafts.length} brouillon(s) ont deja une version finale (${mb(drafts.reduce((n, v) => n + v.size, 0))}) : tu peux les supprimer.` });
  if (clip.sources > 200e6) tips.push({ level: 'info', text: `Les videos sources du clipping occupent ${mb(clip.sources)} : supprime un projet termine pour recuperer la place.` });
  const noVideo = mascots.filter((p) => !p.videos.length).length;
  if (noVideo) tips.push({ level: 'info', text: `${noVideo} projet(s) mascotte n'ont jamais ete rendus en video.` });
  if (!tips.length) tips.push({ level: 'ok', text: 'Rien a signaler.' });
  // la conso reste dans l'historique même quand la vidéo part à la corbeille (dossiers _corbeille/<vidéo> ou _corbeille/<groupe>/<vidéo>)
  const gone = [];
  const scanTrash = (dir, depth) => { let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of list) { if (!d.isDirectory()) continue; const sub = path.join(dir, d.name), u = readJson(path.join(sub, 'usage.json'));
      if (u) { const m = readJson(path.join(sub, 'meta.json')) || {}; gone.push({ kind: 'Mascotte', deleted: true, id: d.name, name: m.title || d.name, ...u }); } else if (depth < 2) scanTrash(sub, depth + 1); } };
  scanTrash(TRASH, 1);
  const usage = [...clip.usage, ...mascots.filter((p) => p.usage).map((p) => ({ kind: 'Mascotte', id: p.id, name: p.title, ...p.usage })), ...gone];
  return {
    mascot: { projects: mascots.length, videos: mascots.reduce((n, p) => n + p.videos.length, 0), blocks: mascots.filter((p) => p.style !== 'stick' && p.style !== 'motion').length, stick: mascots.filter((p) => p.style === 'stick').length, motion: mascots.filter((p) => p.style === 'motion').length,
      byClaude: mascots.filter((p) => p.script_by === 'Claude').length },
    clip: { projects: clip.projects, clips: clip.clips, rendered: clip.rendered },
    disk, usage, tips,
  };
}

// ----- assemblage : coller des videos bout a bout -----
const JOIN = path.join(BASE, 'assemblages');
const joins = new Map();
function allVideos() {
  const out = [];
  for (const p of mascotProjects()) for (const v of p.videos) out.push({ key: `mascot|${p.id}|${v.name}`, group: 'Vidéos animées', label: `${p.title} (${v.quality === 'final' ? '1080p' : 'brouillon'})`, size: v.size });
  if (fs.existsSync(PROJECTS)) for (const name of fs.readdirSync(PROJECTS)) {
    const edits = readJson(path.join(PROJECTS, name, 'edits.json'), { clips: [] });
    const rj = readJson(path.join(PROJECTS, name, 'clips', 'render.json'), {});
    for (const c of edits.clips || []) { const r = rj[c.id]; if (r?.file) out.push({ key: `clip|${name}|${r.file}`, group: 'Clips', label: `${c.title} — ${name}`, duration: r.duration }); }
  }
  for (const [dir, kind, group] of [[EXTRAS, 'extras', 'Intros / outros (clip-studio\\extras)'], [JOIN, 'join', 'Assemblages']]) {
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((x) => /\.(mp4|mov|webm|mkv)$/i.test(x))) out.push({ key: `${kind}||${f}`, group, label: f, size: fs.statSync(path.join(dir, f)).size });
  }
  return out;
}
function keyPath(key) {
  const [kind, id, file] = String(key).split('|');
  const f = path.basename(file || '');
  if (kind === 'mascot' && ID.test(id)) return path.join(OUT, id, f);
  if (kind === 'clip' && ID.test(id)) return path.join(PROJECTS, id, 'clips', f);
  if (kind === 'extras') return path.join(EXTRAS, f);
  if (kind === 'join') return path.join(JOIN, f);
  throw new Error('Vidéo inconnue');
}
function probe(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', file], { encoding: 'utf8', windowsHide: true });
  const j = JSON.parse(r.stdout || '{}');
  return { audio: (j.streams || []).some((s) => s.codec_type === 'audio'), duration: parseFloat(j.format?.duration || 0) };
}
function startJoin(keys, name) {
  const files = keys.map(keyPath);
  if (files.length < 2) throw new Error('Choisis au moins deux vidéos.');
  for (const f of files) if (!fs.existsSync(f)) throw new Error('Fichier introuvable : ' + path.basename(f));
  fs.mkdirSync(JOIN, { recursive: true });
  const safe = (String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)) || 'assemblage';
  const out = path.join(JOIN, `${safe}-${new Date().toISOString().replace(/[-:T]/g, '').slice(2, 12)}.mp4`);
  const args = ['-y', '-v', 'error'];
  const infos = files.map(probe);
  files.forEach((f) => args.push('-i', f));
  let extra = files.length, fc = '';
  infos.forEach((inf, i) => {
    fc += `[${i}:v]fps=30,scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v${i}];`;
    if (inf.audio) fc += `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}];`;
    else { args.push('-f', 'lavfi', '-t', String(Math.max(0.1, inf.duration)), '-i', 'anullsrc=r=48000:cl=stereo'); fc += `[${extra++}:a]aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}];`; }
  });
  fc += files.map((_, i) => `[v${i}][a${i}]`).join('') + `concat=n=${files.length}:v=1:a=1[v][a]`;
  args.push('-filter_complex', fc, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out);
  const id = String(Date.now());
  const job = { state: 'running', started: Date.now(), file: path.basename(out), total: infos.reduce((n, x) => n + x.duration, 0) };
  joins.set(id, job);
  const pr = spawn('ffmpeg', args, { windowsHide: true });
  let err = '';
  pr.stderr.on('data', (d) => (err += d));
  pr.on('close', (code) => { job.state = code === 0 ? 'done' : 'error'; job.seconds = Math.round((Date.now() - job.started) / 1000); if (code !== 0) job.error = err.slice(-300); });
  return id;
}

function reveal(target) {
  if (!target.startsWith(BASE) || !fs.existsSync(target)) throw new Error('Emplacement introuvable');
  const isDir = fs.statSync(target).isDirectory();
  spawn('explorer.exe', [isDir ? `"${target}"` : `/select,"${target}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref();
}

function toTrash(src, group) {
  if (!src.startsWith(BASE) || !fs.existsSync(src)) throw new Error('Introuvable');
  const dst = path.join(TRASH, group, `${path.basename(src)}_${Date.now()}`);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.renameSync(src, dst);
}
// suppression DEFINITIVE d'un dossier de video (libere vraiment la place) : ferme d'abord les fichiers que le serveur
// envoie encore aux lecteurs des pages (sinon Windows refuse : EPERM), puis efface avec plusieurs essais.
async function eraseDir(dir, extra = []) {
  if (!dir.startsWith(BASE + path.sep) || !fs.existsSync(dir)) throw new Error('Introuvable');
  const pre = dir + path.sep;
  for (const e of [...(globalThis.__openStreams || [])]) if (e.file.startsWith(pre)) { try { e.st.destroy(); } catch {} globalThis.__openStreams.delete(e); }
  const freed = dirSize(dir) + extra.reduce((a, f) => a + (fs.existsSync(f) ? fs.statSync(f).size : 0), 0);
  let last;
  for (let k = 0; k < 8; k++) {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); last = null; break; }
    catch (e) { last = e; await new Promise((r) => setTimeout(r, 400)); }
  }
  for (const f of extra) { try { fs.rmSync(f, { force: true }); } catch {} }
  if (last || fs.existsSync(dir)) throw new Error(`Windows refuse d'effacer ce dossier : un fichier est encore ouvert ailleurs (lecteur vidéo, explorateur, fabrication en cours). Ferme-le puis réessaie. (${last?.code || 'occupé'})`);
  return freed;
}

export async function handleLibrary(req, res, url, p, { send, readBody, serveFile }) {
  if (req.method === 'GET') {
    if (p === '/api/lib/mascot') return send(res, 200, mascotProjects()), true;
    if (p === '/api/lib/dashboard') return send(res, 200, dashboard()), true;
    if (p === '/api/lib/power') return send(res, 200, powerModes()), true;
    if (p === '/api/lib/videos') return send(res, 200, allVideos()), true;
    if (p === '/api/lib/join') return send(res, 200, joins.get(url.searchParams.get('job')) || { state: 'unknown' }), true;
    if (p === '/api/lib/file') { const f = keyPath(url.searchParams.get('key')); return serveFile(req, res, path.dirname(f), path.basename(f)), true; }
    if (p === '/api/lib/script') {
      const id = url.searchParams.get('id');
      if (!ID.test(id || '')) throw new Error('Projet invalide');
      const sb = readJson(path.join(OUT, id, 'storyboard.json'));
      if (!sb) throw new Error('Projet introuvable');
      let script = '', free = ''; try { script = fs.readFileSync(path.join(OUT, id, 'script.txt'), 'utf8'); } catch {}
      try { free = fs.readFileSync(path.join(OUT, id, 'free.txt'), 'utf8'); } catch {}
      return send(res, 200, { id, script, free, duration: sb.duration, lines: sb.lines.length, shots: sb.shots.length, editable: sb.lines.every((l) => l.audio) }), true;
    }
    return false;
  }
  if (req.method === 'POST') {
    const body = await readBody(req);
    const pathOf = () => {
      if (body.kind === 'mascot') { if (!body.id) return OUT; if (!ID.test(body.id)) throw new Error('Projet invalide'); return path.join(OUT, body.id, body.file ? path.basename(String(body.file)) : ''); }
      if (body.kind === 'clip') { if (!ID.test(body.name || '')) throw new Error('Projet invalide'); return body.file ? path.join(PROJECTS, body.name, 'clips', path.basename(String(body.file))) : path.join(PROJECTS, body.name); }
      if (body.kind === 'sounds') return SOUNDS;
      if (body.kind === 'extras') return EXTRAS;
      if (body.kind === 'trash') { fs.mkdirSync(TRASH, { recursive: true }); return TRASH; }
      throw new Error('Type inconnu');
    };
    if (p === '/api/lib/join') return send(res, 200, { job: startJoin(Array.isArray(body.keys) ? body.keys : [], body.name) }), true;
    if (p === '/api/lib/reveal-key') { reveal(keyPath(body.key)); return send(res, 200, { ok: true }), true; }
    if (p === '/api/lib/power') return send(res, 200, setPowerMode(String(body.mode))), true;
    if (p === '/api/lib/tag') {
      // rattacher une video a une serie et/ou a une chaine (tags.json dans son dossier)
      if (!ID.test(body.id || '') || !fs.existsSync(path.join(OUT, body.id))) throw new Error('Projet invalide');
      const tags = { series: String(body.series || '').trim().slice(0, 80), channel: String(body.channel || '').trim().slice(0, 80) };
      fs.writeFileSync(path.join(OUT, body.id, 'tags.json'), JSON.stringify(tags, null, 2));
      return send(res, 200, { ok: true, ...tags }), true;
    }
    if (p === '/api/lib/reveal') { reveal(pathOf().replace(/[\\/]$/, '')); return send(res, 200, { ok: true }), true; }
    if (p === '/api/lib/delete') {
      if (body.kind !== 'mascot' && body.kind !== 'clip') throw new Error('Type inconnu');
      if (body.kind === 'mascot' && !body.id) throw new Error('Projet invalide');
      if (body.kind === 'clip' && body.file) throw new Error('Projet invalide');
      const dir = pathOf().replace(/[\\/]$/, '');
      // tout ce qui concerne la video : son dossier complet + son brouillon et sa planche d'essai (cache/essai)
      const id = path.basename(dir), ess = path.join(ROOT, 'cache', 'essai');
      const extra = fs.existsSync(ess) ? fs.readdirSync(ess).filter((f) => f.startsWith(id + '.') || f.startsWith(id + '_')).map((f) => path.join(ess, f)) : [];
      const freed = await eraseDir(dir, extra);
      return send(res, 200, { ok: true, freed }), true;
    }
  }
  return false;
}
