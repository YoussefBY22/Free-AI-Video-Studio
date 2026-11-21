// Routes du clipping : le serveur ne fait que lancer les scripts Python locaux et lire / ecrire des fichiers.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './pipeline.js';

export const CLIP = path.resolve(ROOT, '..', 'clip-studio');
export const PROJECTS = path.join(CLIP, 'projects');
export const SOUNDS = path.resolve(ROOT, '..', 'sounds');
export const EXTRAS = path.join(CLIP, 'extras');
const NAME = /^[a-z0-9][a-z0-9-]{0,59}$/;
const running = new Map();   // nom du projet -> travail en cours

const readJson = (file, fallback = null) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 1));
const pdir = (name) => { if (!NAME.test(name || '')) throw new Error('Nom de projet invalide'); return path.join(PROJECTS, name); };
const durCache = new Map();
function soundDurations() {
  const out = {};
  for (const f of allSounds()) {
    const file = path.join(SOUNDS, f), key = f + fs.statSync(file).mtimeMs;
    if (!durCache.has(key)) { const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8', windowsHide: true }); durCache.set(key, +(parseFloat(r.stdout) || 0).toFixed(2)); }
    out[f] = durCache.get(key);
  }
  return out;
}
// sons du dossier sounds, plus sfx/ (bruitages) et music/ (musiques de fond), avec leur sous-dossier
const allSounds = () => [...listFiles(SOUNDS, /\.(mp3|wav|ogg|m4a)$/i), ...['sfx', 'music'].flatMap((d) => listFiles(path.join(SOUNDS, d), /\.(mp3|wav|ogg|m4a)$/i).map((f) => d + '/' + f))];
const listFiles = (dir, re) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => re.test(f)).sort() : []);

function statusOf(name) {
  const file = path.join(pdir(name), 'status.json');
  return running.get(name)?.status || readJson(file, { steps: {} });
}
function saveStatus(name, status) { try { writeJson(path.join(pdir(name), 'status.json'), status); } catch {} }

function withIds(edits) {
  let max = 0;
  for (const c of edits.clips || []) { const m = /^c(\d+)$/.exec(c.id || ''); if (m) max = Math.max(max, +m[1]); }
  for (const c of edits.clips || []) if (!c.id) c.id = 'c' + ++max;
  return edits;
}

function startPrep({ src, name, count, note }) {
  const dir = pdir(name);
  if (running.has(name)) throw new Error('Ce projet est deja en cours de preparation.');
  fs.mkdirSync(dir, { recursive: true });
  writeJson(path.join(dir, 'request.json'), { count: Math.max(1, Math.min(30, parseInt(count, 10) || 7)), note: String(note || '').slice(0, 500), src });
  const isUrl = /^https?:\/\//.test(src);
  const status = { steps: {
    download: { state: isUrl ? 'running' : 'skipped', by: isUrl ? 'yt-dlp (local)' : 'fichier local', started: Date.now() },
    transcribe: { state: 'waiting', by: 'Whisper small (local)' },
  }, log: [] };
  const job = { status };
  running.set(name, job);
  const p = spawn('python', ['-u', path.join(CLIP, 'prep.py'), src, '--name', name, '--lang', 'en'], { cwd: CLIP, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  const step = (key, patch) => { Object.assign(status.steps[key], patch); saveStatus(name, status); };
  const finish = (key) => { const s = status.steps[key]; if (s.state === 'running') step(key, { state: 'done', seconds: Math.round((Date.now() - s.started) / 1000) }); };
  let buf = '';
  const onLine = (line) => {
    if (!line.trim()) return;
    status.log.push(line.trim().slice(0, 200)); status.log = status.log.slice(-12);
    if (/^Extraction du son/.test(line)) { finish('download'); step('transcribe', { state: 'running', started: Date.now() }); }
    const m = /^Transcription (\w+) \((\w+)\)/.exec(line);
    if (m) step('transcribe', { by: `Whisper ${m[2]} (local, ${m[1] === 'cuda' ? 'carte graphique' : 'processeur'})` });
    if (/^Duree /.test(line)) status.summary = line.trim();
  };
  const feed = (d) => { buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop(); lines.forEach(onLine); };
  p.stdout.on('data', feed); p.stderr.on('data', feed);
  p.on('close', (code) => {
    onLine(buf);
    if (code === 0) { finish('download'); finish('transcribe'); if (status.steps.transcribe.state === 'waiting') step('transcribe', { state: 'done' }); }
    else { for (const s of Object.values(status.steps)) if (s.state === 'running' || s.state === 'waiting') s.state = 'error'; status.error = status.log.slice(-2).join(' / '); }
    saveStatus(name, status);
    running.delete(name);
  });
}

// Scripts Python locaux sans token : choix des moments, paquet de publication, couverture
const py = (args) => new Promise((resolve, reject) => {
  const p = spawn('python', ['-u', ...args], { cwd: CLIP, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
  p.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(out.trim().split(/\r?\n/).slice(-2).join(' ') || 'Echec du script'))));
});
const strongWords = () => readJson(path.join(CLIP, 'strong_words.json'), { words: [], phrases: [], fillers: [] });
async function publications(name, args = []) {
  const f = path.join(pdir(name), 'publications.json');
  if (fs.existsSync(path.join(pdir(name), 'edits.json'))) await py(['pick.py', name, '--pub', ...args]).catch(() => {});
  return readJson(f, {});
}
// publication d'un clip rendu, pour la page Publier : { id, file, cover, titles, description, hashtags }
export function clipPublishables() {
  const out = [];
  for (const name of listFiles(PROJECTS, /^[a-z0-9][a-z0-9-]*$/)) {
    const dir = path.join(PROJECTS, name), edits = readJson(path.join(dir, 'edits.json')); if (!edits?.clips) continue;
    const render = readJson(path.join(dir, 'clips', 'render.json'), {}), pubs = readJson(path.join(dir, 'publications.json'), {});
    for (const c of edits.clips) {
      const r = render[c.id]; if (!r?.file || !fs.existsSync(path.join(dir, 'clips', r.file))) continue;
      const pb = pubs[c.id] || {};
      out.push({ id: `clip~${name}~${c.id}`, file: r.file, dir: path.join(dir, 'clips'), coverFile: r.cover && fs.existsSync(path.join(dir, 'clips', r.cover)) ? r.cover : '', mtime: fs.statSync(path.join(dir, 'clips', r.file)).mtimeMs,
        fileUrl: `/clipfiles/${name}/${r.file}`, coverUrl: r.cover ? `/clipfiles/${name}/${r.cover}` : '', label: `Clip : ${c.title || c.id} (${name})`,
        titles: pb.titles || [c.title || c.id], description: pb.description || '', hashtags: pb.hashtags || '' });
    }
  }
  return out;
}

const renders = new Map();
function startRender(name, only) {
  if (renders.get(name)?.state === 'running') throw new Error('Un rendu est deja en cours pour ce projet.');
  const job = { state: 'running', lines: [], started: Date.now(), only: only || 0 };
  renders.set(name, job);
  const args = ['-u', path.join(CLIP, 'render.py'), name];
  if (only) args.push('--only', String(only));
  const p = spawn('python', args, { cwd: CLIP, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  let buf = '';
  const feed = (d) => { buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop(); for (const l of lines) if (l.trim()) job.lines.push(l.trim().slice(0, 240)); };
  p.stdout.on('data', feed); p.stderr.on('data', feed);
  p.on('close', (code) => { if (buf.trim()) job.lines.push(buf.trim().slice(0, 240)); job.state = code === 0 && !job.lines.some((l) => /ECHEC/.test(l)) ? 'done' : 'error'; job.seconds = Math.round((Date.now() - job.started) / 1000); });
}

export async function handleClip(req, res, url, p, { send, serveFile, readBody }) {
  if (req.method === 'GET') {
    if (p === '/api/clip/projects') {
      const out = listFiles(PROJECTS, /^[a-z0-9][a-z0-9-]*$/).map((name) => {
        const dir = path.join(PROJECTS, name);
        const proj = readJson(path.join(dir, 'project.json'));
        const edits = readJson(path.join(dir, 'edits.json'), { clips: [] });
        return { name, title: proj?.title || name, duration: proj?.duration || 0, clips: edits.clips?.length || 0, ready: !!proj, busy: running.has(name) };
      });
      return send(res, 200, out), true;
    }
    if (p === '/api/clip/project') {
      const name = url.searchParams.get('name'); const dir = pdir(name);
      const editsFile = path.join(dir, 'edits.json');
      let edits = readJson(editsFile);
      if (edits && (edits.clips || []).some((c) => !c.id)) { edits = withIds(edits); writeJson(editsFile, edits); }
      return send(res, 200, {
        name, project: readJson(path.join(dir, 'project.json')), request: readJson(path.join(dir, 'request.json'), { count: 7 }),
        sentences: readJson(path.join(dir, 'sentences.json'), []), words: readJson(path.join(dir, 'words.json'), []),
        edits: edits || { clips: [] }, render: readJson(path.join(dir, 'clips', 'render.json'), {}),
        usage: readJson(path.join(dir, 'usage.json')), strong: strongWords(),
        demandes: readJson(path.join(dir, 'demandes.json'), []), publications: readJson(path.join(dir, 'publications.json'), {}),
        status: statusOf(name), rendering: renders.get(name) || null,
      }), true;
    }
    if (p === '/api/clip/status') {
      const name = url.searchParams.get('name');
      return send(res, 200, { status: statusOf(name), busy: running.has(name), rendering: renders.get(name) || null, ready: fs.existsSync(path.join(pdir(name), 'project.json')) }), true;
    }
    if (p === '/api/clip/assets') return send(res, 200, { sounds: allSounds().filter((f) => !f.startsWith('music/')), music: allSounds().filter((f) => f.startsWith('music/')), durations: soundDurations(), extras: listFiles(EXTRAS, /\.(mp4|mov|webm|mkv)$/i) }), true;
    if (p === '/api/clip/source') {
      const proj = readJson(path.join(pdir(url.searchParams.get('name')), 'project.json'));
      if (!proj?.source || !fs.existsSync(proj.source)) return send(res, 404, { error: 'Video source introuvable' }), true;
      return serveFile(req, res, path.dirname(proj.source), path.basename(proj.source)), true;
    }
    if (p.startsWith('/clipfiles/')) {
      const [name, ...rest] = p.slice('/clipfiles/'.length).split('/');
      return serveFile(req, res, path.join(pdir(name), 'clips'), rest.join('/')), true;
    }
    if (p.startsWith('/sounds/')) return serveFile(req, res, SOUNDS, p.slice('/sounds/'.length)), true;
    if (p.startsWith('/images/')) return serveFile(req, res, path.resolve(ROOT, '..', 'images'), p.slice('/images/'.length)), true;
    return false;
  }
  if (req.method === 'POST' && p.startsWith('/api/clip/')) {
    const body = await readBody(req);
    if (p === '/api/clip/prep') {
      const src = String(body.src || '').trim().replace(/^"|"$/g, '');
      if (!src) throw new Error('Donne un lien ou le chemin d\'un fichier video.');
      if (!/^https?:\/\//.test(src) && !fs.existsSync(src)) throw new Error('Fichier introuvable : ' + src);
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(2, 12);
      const name = (String(body.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)) || `video-${stamp}`;
      startPrep({ src, name, count: body.count, note: body.note });
      return send(res, 200, { name }), true;
    }
    if (p === '/api/clip/edits') {
      const dir = pdir(body.name);
      if (!Array.isArray(body.edits?.clips)) throw new Error('edits.clips manquant');
      const edits = withIds(body.edits);
      const file = path.join(dir, 'edits.json');
      if (fs.existsSync(file)) fs.copyFileSync(file, path.join(dir, 'edits.backup.json'));
      writeJson(file, edits);
      return send(res, 200, { ok: true, edits }), true;
    }
    if (p === '/api/clip/request') {
      const dir = pdir(body.name);
      const cur = readJson(path.join(dir, 'request.json'), {});
      writeJson(path.join(dir, 'request.json'), { ...cur, count: Math.max(1, Math.min(30, parseInt(body.count, 10) || 7)), note: String(body.note || '').slice(0, 500) });
      return send(res, 200, { ok: true }), true;
    }
    // choix des moments sur le PC : 0 token (pick.py : son, debit, mots forts, phrases completes)
    if (p === '/api/clip/pick') {
      const dir = pdir(body.name);
      if (!fs.existsSync(path.join(dir, 'sentences.json'))) throw new Error('Le projet n a pas encore ete prepare (transcription).');
      const count = Math.max(1, Math.min(30, parseInt(body.count, 10) || 7)), min = Math.max(10, Math.min(120, +body.min || 20)), max = Math.max(min + 5, Math.min(180, +body.max || 60));
      const t0 = Date.now();
      const log = await py(['pick.py', body.name, '--count', String(count), '--min', String(min), '--max', String(max)]);
      await py(['pick.py', body.name, '--pub', '--force']).catch(() => {});
      writeJson(path.join(dir, 'request.json'), { ...readJson(path.join(dir, 'request.json'), {}), count });
      try { fs.unlinkSync(path.join(dir, 'usage.json')); } catch {}
      return send(res, 200, { ok: true, log, seconds: Math.round((Date.now() - t0) / 100) / 10, edits: withIds(readJson(path.join(dir, 'edits.json'), { clips: [] })) }), true;
    }
    // demande a Claude : rangee dans le projet, traitee a la prochaine session (l'interface ne consomme aucun token)
    if (p === '/api/clip/ask') {
      const dir = pdir(body.name), f = path.join(dir, 'demandes.json');
      const list = readJson(f, []);
      if (body.remove !== undefined) list.splice(body.remove | 0, 1);
      else list.push({ text: String(body.text || '').slice(0, 2000), count: Math.max(1, Math.min(30, parseInt(body.count, 10) || 7)), date: new Date().toISOString(), state: 'en attente' });
      writeJson(f, list);
      return send(res, 200, { list }), true;
    }
    if (p === '/api/clip/publication') {
      const dir = pdir(body.name), f = path.join(dir, 'publications.json');
      if (body.regen) return send(res, 200, { publications: await publications(body.name, ['--clip', String(body.id), '--force']) }), true;
      if (body.id) {
        const cur = readJson(f, {}), t = Array.isArray(body.titles) ? body.titles.map((x) => String(x).slice(0, 100)) : (cur[body.id]?.titles || []);
        cur[body.id] = { ...(cur[body.id] || {}), titles: t, description: String(body.description ?? cur[body.id]?.description ?? '').slice(0, 5000), hashtags: String(body.hashtags ?? cur[body.id]?.hashtags ?? '').slice(0, 500), by: 'toi' };
        writeJson(f, cur);
        return send(res, 200, { publications: cur }), true;
      }
      return send(res, 200, { publications: await publications(body.name) }), true;
    }
    if (p === '/api/clip/cover') {
      pdir(body.name);
      const n = parseInt(body.only, 10) || 0; if (!n) throw new Error('Quel clip ?');
      const out = await py(['render.py', body.name, '--only', String(n), '--cover-only']);
      if (/ECHEC/.test(out)) throw new Error(out.split(/\r?\n/).find((l) => /ECHEC/.test(l)));
      return send(res, 200, { ok: true }), true;
    }
    if (p === '/api/clip/render') {
      pdir(body.name);
      startRender(body.name, parseInt(body.only, 10) || 0);
      return send(res, 200, { ok: true }), true;
    }
  }
  return false;
}
