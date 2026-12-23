// Bible de chaîne : lit et écrit les fichiers du dossier Channels/<Réseau>/<n° - Nom>/ (bible.md, idees.json, videos.json,
// veille.json, veille/<date>.*). 0 token. Aucune écriture hors de Channels/, écritures atomiques (fichier temporaire puis renommage).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './pipeline.js';

const BASE = path.resolve(ROOT, '..', 'Channels');
const MODELE = path.join(BASE, '_modele');
const STUDIO = path.join(ROOT, 'data', 'channels.json');
const NET = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook' };
const FILES = { bible: 'bible.md', idees: 'idees.json', videos: 'videos.json' };
const STATUTS = ['idee', 'script', 'fabriquee', 'publiee', 'abandonnee'];
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

// tout chemin passe par ici : il doit rester dans Channels/
function inside(p) {
  const r = path.resolve(p);
  if (r !== BASE && !r.startsWith(BASE + path.sep)) throw new Error('Chemin refusé');
  return r;
}
function writeAtomic(file, text) {
  file = inside(file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

// relie une chaîne du studio (data/channels.json) à son dossier : id cité dans infos.md, sinon même nom
function folderOf(ch) {
  if (!fs.existsSync(BASE)) return null;
  const strip = (s) => s.replace(/^\d+\s*-\s*/, '').trim().toLowerCase();
  let byName = null;
  for (const net of fs.readdirSync(BASE, { withFileTypes: true })) {
    if (!net.isDirectory() || net.name.startsWith('_')) continue;
    for (const d of fs.readdirSync(path.join(BASE, net.name), { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const dir = path.join(BASE, net.name, d.name);
      const infos = readText(path.join(dir, 'infos.md')) || '';
      if (ch.id && infos.includes('`' + ch.id + '`')) return dir;
      if (!byName && strip(d.name) === ch.name.trim().toLowerCase()) byName = dir;
    }
  }
  return byName;
}
const channel = (id) => {
  const ch = (readJson(STUDIO, { channels: [] }).channels || []).find((c) => c.id === id);
  if (!ch) throw new Error('Chaîne inconnue');
  return ch;
};

function lastVeille(dir) {
  const v = path.join(dir, 'veille');
  if (!fs.existsSync(v)) return null;
  const dates = fs.readdirSync(v).map((f) => f.match(/^(\d{4}-\d{2}-\d{2})\.(md|json)$/)?.[1]).filter(Boolean).sort();
  const d = dates[dates.length - 1];
  if (!d) return null;
  const j = readJson(path.join(v, d + '.json'));
  return { date: d, md: readText(path.join(v, d + '.md')), data: j ? { ...j, toutes_videos: undefined } : null, count: new Set(dates).size };
}

const jobs = new Map(); // dossier -> { state, started, seconds, error, out }
function startVeille(dir) {
  const tool = path.join(ROOT, 'tools', 'veille.py');
  if (!fs.existsSync(tool)) throw new Error("L'outil de veille (mascot-studio/tools/veille.py) n'existe pas encore.");
  if (!fs.existsSync(path.join(dir, 'veille.json'))) throw new Error('Pas de réglages de veille (veille.json) dans le dossier de la chaîne.');
  const cur = jobs.get(dir);
  if (cur?.state === 'running') return cur;
  const j = { state: 'running', started: Date.now(), out: '' };
  jobs.set(dir, j);
  const p = spawn('python', ['-u', tool, dir], { cwd: ROOT, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  const keep = (b) => { j.out = (j.out + b.toString()).slice(-3000); };
  p.stdout.on('data', keep); p.stderr.on('data', keep);
  p.on('error', (e) => { j.state = 'error'; j.error = e.code === 'ENOENT' ? 'Python est introuvable sur ce PC.' : e.message; });
  p.on('close', (code) => {
    j.seconds = Math.round((Date.now() - j.started) / 1000);
    if (j.state !== 'error') { j.state = code === 0 ? 'done' : 'error'; if (code) j.error = (j.out.trim().split('\n').pop() || `code ${code}`).slice(0, 300); }
  });
  return j;
}

function state(id) {
  const ch = channel(id), dir = folderOf(ch);
  const base = { channel: { id: ch.id, name: ch.name, platform: ch.platform, category: ch.category || '', url: ch.url || '' }, statuts: STATUTS };
  if (!dir) return { ...base, folder: null };
  const assets = fs.existsSync(path.join(dir, 'Assets')) ? fs.readdirSync(path.join(dir, 'Assets')).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)) : [];
  const job = jobs.get(dir);
  return {
    ...base,
    folder: path.relative(path.resolve(BASE, '..'), dir).split(path.sep).join('/'),
    bible: readText(path.join(dir, FILES.bible)),
    idees: readJson(path.join(dir, FILES.idees))?.idees ?? (fs.existsSync(path.join(dir, FILES.idees)) ? [] : null),
    videos: readJson(path.join(dir, FILES.videos))?.videos ?? (fs.existsSync(path.join(dir, FILES.videos)) ? [] : null),
    infos: readText(path.join(dir, 'infos.md')),
    veilleCfg: readJson(path.join(dir, 'veille.json')),
    veille: lastVeille(dir),
    veilleJob: job ? { state: job.state, seconds: job.seconds ?? Math.round((Date.now() - job.started) / 1000), error: job.error || null } : null,
    veilleTool: fs.existsSync(path.join(ROOT, 'tools', 'veille.py')),
    originalite: readJson(path.join(dir, 'originalite.json')),
    repTool: fs.existsSync(path.join(ROOT, 'tools', 'repetition.py')),
    assets,
  };
}

// crée le dossier (s'il manque) et les fichiers absents depuis _modele, sans jamais écraser un fichier existant
function create(id, which) {
  const ch = channel(id);
  let dir = folderOf(ch);
  if (!dir) {
    const net = path.join(BASE, NET[ch.platform] || 'Autres');
    const nums = fs.existsSync(net) ? fs.readdirSync(net).map((d) => parseInt(d, 10)).filter((n) => n > 0) : [];
    const safe = ch.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 60) || 'Chaine';
    dir = inside(path.join(net, `${(nums.length ? Math.max(...nums) : 0) + 1} - ${safe}`));
    fs.mkdirSync(dir, { recursive: true });
    writeAtomic(path.join(dir, 'infos.md'), `# ${safe} (${NET[ch.platform] || ch.platform})\n\n- Adresse : ${ch.url || '—'}\n- Enregistrée dans le studio (page Chaînes, id \`${ch.id}\`)\n`);
  }
  const list = which === 'all' ? Object.keys(FILES) : [which];
  for (const k of list) {
    if (!FILES[k]) throw new Error('Fichier inconnu');
    const f = path.join(dir, FILES[k]);
    if (fs.existsSync(f)) continue;
    let t = readText(path.join(MODELE, FILES[k])) ?? (k === 'bible' ? '# Bible\n' : `{ "${k}": [] }\n`);
    if (k === 'bible') t = t.replace(/<Nom de la chaîne>/g, ch.name).replace(/<n>/g, (path.basename(dir).match(/^\d+/) || ['?'])[0]);
    writeAtomic(f, t);
  }
}

export async function handleBible(req, res, url, p, { send, readBody, serveFile }) {
  if (req.method === 'GET') {
    if (p === '/api/bible/state') return send(res, 200, state(url.searchParams.get('id') || '')), true;
    if (p === '/api/bible/asset') {
      const dir = folderOf(channel(url.searchParams.get('id') || ''));
      const f = path.basename(url.searchParams.get('f') || '');
      if (!dir || !/\.(png|jpe?g|webp)$/i.test(f)) throw new Error('Image introuvable');
      return serveFile(req, res, inside(path.join(dir, 'Assets')), f), true;
    }
    return false;
  }
  if (req.method !== 'POST') return false;
  const body = await readBody(req);
  const ch = channel(String(body.id || ''));
  if (p === '/api/bible/create') { create(ch.id, String(body.file || 'all')); return send(res, 200, state(ch.id)), true; }
  const dir = folderOf(ch);
  if (!dir) throw new Error("Cette chaîne n'a pas encore de dossier : crée sa bible d'abord.");
  if (p === '/api/bible/save') {
    if (typeof body.bible !== 'string' || body.bible.length > 500_000) throw new Error('Texte invalide');
    writeAtomic(path.join(dir, FILES.bible), body.bible.replace(/\r\n/g, '\n'));
    return send(res, 200, { ok: true }), true;
  }
  if (p === '/api/bible/idee') {
    // change le statut d'une idée ; relit le fichier juste avant d'écrire pour ne rien perdre d'une écriture de Claude
    if (!STATUTS.includes(body.statut)) throw new Error('Statut inconnu');
    const f = path.join(dir, FILES.idees), d = readJson(f);
    if (!d || !Array.isArray(d.idees)) throw new Error('idees.json illisible');
    const it = d.idees.find((x) => x.id === body.idee);
    if (!it) throw new Error('Idée introuvable');
    it.statut = body.statut;
    writeAtomic(f, JSON.stringify(d, null, 1) + '\n');
    return send(res, 200, { ok: true }), true;
  }
  if (p === '/api/bible/originalite') {
    // recalcule le score d'originalité de la chaîne sur le PC (Python standard, quelques secondes, 0 token)
    const tool = path.join(ROOT, 'tools', 'repetition.py');
    if (!fs.existsSync(tool)) throw new Error("L'outil de score (tools/repetition.py) n'existe pas encore.");
    const r = spawnSync('python', [tool, dir], { cwd: ROOT, windowsHide: true, timeout: 120000, encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    if (r.error) throw new Error(r.error.code === 'ENOENT' ? 'Python est introuvable sur ce PC.' : r.error.message);
    if (r.status !== 0) throw new Error(((r.stderr || r.stdout || '').trim().split(/\r?\n/).pop() || 'Calcul impossible').slice(0, 300));
    return send(res, 200, state(ch.id)), true;
  }
  if (p === '/api/bible/veille') {
    const j = startVeille(dir);
    return send(res, 200, { state: j.state }), true;
  }
  return false;
}
