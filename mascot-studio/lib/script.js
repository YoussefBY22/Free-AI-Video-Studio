// Onglets Script et Voix de la fiche video : script lisible par un humain, voix Voicebox par personnage,
// fabrication des voix replique par replique (output/<id>/voix/<n>.mp3, n = rang de la replique, a partir de 0), sans rendre la video.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, OUT } from './pipeline.js';
import { direSimple } from './jeu.js';
import { generation, cancelAll } from './vbqueue.js';

const SERIES = path.join(ROOT, 'series');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const okId = (id) => /^[a-z0-9-]+$/.test(String(id || '')) && fs.existsSync(path.join(OUT, id));
const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SETS = new Set(['town', 'street', 'apartment', 'hall', 'office', 'cafe', 'park', 'shop', 'room', 'roof', 'car', 'school']);
const SET_FR = { town: 'La ville', street: 'La rue', apartment: "L'appartement", hall: 'Le couloir', office: 'Le bureau', cafe: 'Le café', park: 'Le parc', shop: 'Le magasin', room: 'La chambre', roof: 'Le toit', car: 'La voiture', school: "L'école" };

// dossier de serie de la video (tags.json → series/<slug>/cast.json), ou null
function seriesDir(id) {
  const name = readJson(path.join(OUT, id, 'tags.json'), {}).series || readJson(path.join(OUT, id, 'meta.json'), {}).series;
  if (!name) return null;
  const d = path.join(SERIES, slug(name));
  return fs.existsSync(path.join(d, 'cast.json')) ? d : null;
}

// script.txt → description, scenes (lieu, ce qu'on voit, textes a l'ecran) et repliques dans l'ordre
function parseScript(text) {
  const headers = {}, desc = [], scenes = [], lines = [];
  let pending = [], section = '', place = '', started = false;
  for (const raw of String(text).split(/\r?\n/)) {
    let l = raw.trim(), m;
    // replique minutee dans un plan : « @4.8 TESSA (bored): Mm-hm. »
    if ((m = l.match(/^@[\d.]+\s+([A-Z][A-Z0-9 _'-]{0,30}?\s*(?:\([^)]*\))?\s*:\s*.+)$/))) l = m[1];
    if (!l || l.startsWith('@')) continue;
    if ((m = l.match(/^#\s*([\w-]+)\s*:\s*(.*)$/))) { (headers[m[1]] = headers[m[1]] || []).push(m[2]); continue; }
    if (l.startsWith('//')) {
      const c = l.replace(/^\/\/\s*/, '');
      if ((m = c.match(/^-{2,}\s*(.*?)\s*-{2,}$/))) { section = m[1].replace(/\s*\(.*\)$/, ''); started = true; continue; }
      if (!started) desc.push(c); else pending.push(c);
      continue;
    }
    if (l.startsWith('[') && l.endsWith(']')) {
      started = true;
      const parts = l.slice(1, -1).split('|').map((s) => s.trim());
      if (SETS.has(parts[0])) place = parts[0];
      const screen = [];
      for (const p of parts) {
        if ((m = p.match(/^title\s+(.+)/))) screen.push('Titre : ' + m[1]);
        else if ((m = p.match(/^notif\s+(.+)/))) screen.push('Notification : ' + m[1]);
        else if ((m = p.match(/^(?:text|caption|sign)\s+(.+)/))) screen.push(m[1]);
        else if (p === 'rec') screen.push('Écran d’enregistrement (REC)');
      }
      const dur = +(l.match(/\bdur\s+([\d.]+)/) || [])[1] || null;
      scenes.push({ n: scenes.length + 1, section, place: SET_FR[place] || place || '', see: pending.map((c) => c.replace(/^(INFO|EMOTION|SUSPENSE|REVELATION|GAG)[^:]*:\s*/i, '')).join(' '), kind: (pending.join(' ').match(/^(INFO|EMOTION|SUSPENSE|REVELATION|GAG)/i) || [])[1] || '', screen, dur, lines: [] });
      pending = []; section = '';
      continue;
    }
    if ((m = l.match(/^([A-Z][A-Z0-9 _'-]{0,30}?)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/))) {
      const ln = { n: lines.length, speaker: m[1].trim(), emotion: (m[2] || '').trim(), text: m[3].trim(), scene: scenes.length };
      lines.push(ln); if (scenes.length) scenes[scenes.length - 1].lines.push(ln.n);
    }
  }
  return { headers, description: desc.filter((c) => !/^v\d|^r[eè]gle/i.test(c)).map((c) => c.replace(/\s*\([^)]*v\d[^)]*\)/g, '')), scenes, lines };
}

function load(id) {
  const dir = path.join(OUT, id), sb = readJson(path.join(dir, 'storyboard.json'), null);
  const txt = fs.existsSync(path.join(dir, 'script.txt')) ? fs.readFileSync(path.join(dir, 'script.txt'), 'utf8') : '';
  const s = parseScript(txt);
  // si le script n'a pas de replique lisible, on prend celles du storyboard
  if (!s.lines.length && sb?.lines) s.lines = sb.lines.filter((x) => x.text).map((x, n) => ({ n, speaker: x.speaker || 'NARRATOR', emotion: x.emotion || '', text: x.text, scene: 0 }));
  // temps de chaque replique dans la video (pour les remarques)
  if (sb?.lines?.length === s.lines.length) s.lines.forEach((x, i) => { x.start = sb.lines[i].start; x.end = sb.lines[i].end; });
  return { sb, s, dir };
}

// voix de chaque personnage : cast.json de la serie, sinon voix.json de la video, sinon en-tete # voices du script
function voices(id, s) {
  const sd = seriesDir(id), cast = sd ? readJson(path.join(sd, 'cast.json'), {}) : null;
  const local = readJson(path.join(OUT, id, 'voix.json'), {});
  const head = {};
  for (const h of s.headers.voices || []) for (const kv of h.split(',')) { const [k, v] = kv.split('=').map((x) => x.trim()); if (k && v) head[k] = v; }
  const speakers = [...new Set(s.lines.map((l) => l.speaker))];
  const out = {};
  for (const sp of speakers) {
    const c = cast?.characters?.[sp]?.voice;
    out[sp] = [c, local[sp], head[sp]].find((v) => v && /^voicebox-/.test(v)) || '';
  }
  return { voices: out, scope: sd ? 'serie' : 'video', series: sd ? (cast.series || path.basename(sd)) : '' };
}

const job = new Map();   // id → { state, total, done, current, error }
const mp3 = (id, n) => path.join(OUT, id, 'voix', `${n}.mp3`);
function ffmpeg(args) {
  return new Promise((ok, ko) => { const p = spawn('ffmpeg', ['-y', '-v', 'error', ...args], { windowsHide: true }); let e = ''; p.stderr.on('data', (d) => (e += d)); p.on('error', ko); p.on('close', (c) => (c === 0 ? ok() : ko(new Error(e.trim() || 'ffmpeg')))); });
}
async function generate(id, list, override) {
  const { s } = load(id), v = voices(id, s).voices, st = { state: 'running', total: list.length, done: 0, current: null, error: '', gen: generation() };
  job.set(id, st);
  const tmp = path.join(ROOT, 'cache', 'script-voix', id); fs.mkdirSync(tmp, { recursive: true }); fs.mkdirSync(path.join(OUT, id, 'voix'), { recursive: true });
  try {
    for (const n of list) {
      if (st.state === 'cancelled' || generation() !== st.gen) { st.state = 'cancelled'; return; }
      const ln = s.lines[n]; if (!ln) continue;
      st.current = n;
      const key = v[ln.speaker]; if (!key) throw new Error(`Choisis d'abord une voix pour ${ln.speaker}`);
      const wav = path.join(tmp, `l${n}.wav`);
      await direSimple(key, [{ text: ln.text, emotion: override?.[n] || ln.emotion || 'neutral', out: wav }], tmp);
      await ffmpeg(['-i', wav, '-c:a', 'libmp3lame', '-q:a', '4', mp3(id, n)]);
      try { fs.unlinkSync(wav); } catch {}
      st.done++;
    }
    if (st.state !== 'cancelled') st.state = 'done'; st.current = null;
  } catch (e) { st.state = /Annul/i.test(e.message) || generation() !== st.gen ? 'cancelled' : 'error'; st.error = e.message; st.current = null; }
}

export async function handleScript(req, res, url, p, { send, readBody }) {
  const body = req.method === 'POST' ? await readBody(req) : {};
  const id = String(body.id || url.searchParams.get('id') || '');
  if (!okId(id)) return send(res, 404, { error: 'Vidéo introuvable' }), true;
  if (p === '/api/script/get') {
    const { s } = load(id), v = voices(id, s);
    const files = s.lines.map((l) => { const f = mp3(id, l.n); return fs.existsSync(f) ? `/output/${id}/voix/${l.n}.mp3?v=${Math.round(fs.statSync(f).mtimeMs)}` : null; });
    return send(res, 200, { description: s.description, scenes: s.scenes, lines: s.lines, ...v, files, job: job.get(id) || null }), true;
  }
  if (p === '/api/script/cast' && req.method === 'POST') {
    const sp = String(body.speaker || ''), voice = String(body.voice || '');
    if (!/^[A-Z][A-Z0-9 _'-]{0,30}$/.test(sp) || (voice && !/^voicebox-[\w-]+$/.test(voice))) return send(res, 400, { error: 'Choix invalide' }), true;
    const sd = seriesDir(id);
    if (sd) {
      const f = path.join(sd, 'cast.json'), c = readJson(f, null);
      if (!c) return send(res, 500, { error: 'cast.json illisible' }), true;
      c.characters = c.characters || {}; c.characters[sp] = c.characters[sp] || {}; c.characters[sp].voice = voice;
      fs.writeFileSync(f, JSON.stringify(c, null, 1));
    } else {
      const f = path.join(OUT, id, 'voix.json'), c = readJson(f, {}); c[sp] = voice; fs.writeFileSync(f, JSON.stringify(c, null, 1));
    }
    return send(res, 200, { ok: true, scope: sd ? 'serie' : 'video' }), true;
  }
  if (p === '/api/script/voix' && req.method === 'POST') {
    if (job.get(id)?.state === 'running') return send(res, 409, { error: 'Fabrication déjà en cours' }), true;
    const { s } = load(id), v = voices(id, s).voices;
    const missing = Object.keys(v).filter((k) => !v[k]); if (missing.length) return send(res, 400, { error: 'Choisis une voix pour ' + missing.join(', ') }), true;
    const list = Array.isArray(body.lines) ? body.lines.map((n) => n | 0).filter((n) => s.lines[n]) : s.lines.filter((l) => body.all || !fs.existsSync(mp3(id, l.n))).map((l) => l.n);
    if (!list.length) return send(res, 200, { job: { state: 'done', total: 0, done: 0 } }), true;
    const override = {}; if (body.emotion && list.length === 1) override[list[0]] = String(body.emotion).slice(0, 40);
    generate(id, list, override);
    return send(res, 200, { job: job.get(id) }), true;
  }
  if (p === '/api/script/annuler' && req.method === 'POST') {
    const st = job.get(id); if (st?.state === 'running') st.state = 'cancelled';
    cancelAll();
    return send(res, 200, { ok: true }), true;
  }
  if (p === '/api/script/retirer' && req.method === 'POST') {
    const f = mp3(id, body.n | 0); if (fs.existsSync(f)) fs.unlinkSync(f);
    return send(res, 200, { ok: true }), true;
  }
  return false;
}
