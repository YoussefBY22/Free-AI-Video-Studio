// Vocaux : fabriquer une voix sans video (texte -> wav), avec expressions, retouche d'un passage, favoris de voix.
// Tout se passe sur le PC (Kokoro / edge-tts + ffmpeg + Whisper local) : 0 token.
// Stockage : vocaux/<id>/vocal.wav + vocal.json = {id, name, voice, text, plain, words:[{w,s,e}], seconds, created}
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findVoice, unknownVoiceMessage, catalog, PHRASE_VB, SAMPLE_DIR, sampleName } from './voices.js';
import { enqueue, track, cancelAll, queueState, generation } from './vbqueue.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = path.resolve(ROOT, '..');
const DIR = path.join(ROOT, 'vocaux');
const TRASH = path.join(BASE, '_corbeille');
const FAV = path.join(ROOT, 'data', 'voix-favoris.json');
const EXPR = path.join(ROOT, 'voices', 'expressions.json');
const SR = 24000;
const DEFAULT_FAVS = ['kokoro-af_bella', 'kokoro-af_nicole', 'kokoro-am_adam', 'kokoro-am_echo', 'kokoro-am_eric', 'kokoro-am_fenrir', 'kokoro-am_liam', 'kokoro-am_michael', 'kokoro-am_santa', 'kokoro-bm_fable'];
export const VOCAUX_DIR = DIR;

// ---------- favoris ----------
function favoris() {
  try { return JSON.parse(fs.readFileSync(FAV, 'utf8')); } catch {}
  fs.mkdirSync(path.dirname(FAV), { recursive: true });
  fs.writeFileSync(FAV, JSON.stringify(DEFAULT_FAVS, null, 1));
  return DEFAULT_FAVS.slice();
}

// ---------- expressions ----------
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
export function expressions() {
  try { return JSON.parse(fs.readFileSync(EXPR, 'utf8')); } catch { return { tags: {}, interjections: {} }; }
}
const lower = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [norm(k), v]));

// "texte {fort: Don't!} {pause 1.5} {ouch}" -> segments [{text, speed, pitch, volume}] ou [{pause}] + avertissements
export function parseExpressions(src) {
  const ex = expressions(), tags = lower(ex.tags), inter = lower(ex.interjections);
  const segs = [], warns = [];
  const plain = (t) => { t = t.replace(/\s+/g, ' ').trim(); if (t) segs.push({ text: t, speed: 1, pitch: 0, volume: 0 }); };
  const re = /\{([^{}]*)\}/g;
  let last = 0, m;
  while ((m = re.exec(src))) {
    plain(src.slice(last, m.index)); last = m.index + m[0].length;
    const body = m[1];
    const colon = body.indexOf(':');
    const head = norm(colon >= 0 ? body.slice(0, colon) : body), content = colon >= 0 ? body.slice(colon + 1).trim() : '';
    const pm = /^pause\s*([\d.,]*)$/.exec(head);
    if (pm) { segs.push({ pause: parseFloat((pm[1] || String(ex.pause_defaut || 0.6)).replace(',', '.')) || 0.6 }); continue; }
    if (colon < 0 && inter[head]) { const i = inter[head]; segs.push({ text: i.text, speed: i.speed || 1, pitch: i.pitch || 0, volume: i.volume || 0 }); continue; }
    const names = head.split(/[+,]|\s+et\s+/).map((x) => x.trim()).filter(Boolean);
    const known = names.filter((n) => tags[n]);
    if (colon >= 0 && known.length && known.length === names.length) {
      const s = { text: content, speed: 1, pitch: 0, volume: 0 };
      for (const n of known) { const t = tags[n]; s.speed *= t.speed || 1; s.pitch += t.pitch || 0; s.volume += t.volume || 0; }
      if (content) segs.push(s);
      continue;
    }
    // inconnu : lu tel quel, avec emphase « fort »
    const t = tags.fort || {};
    const txt = colon >= 0 ? content : body.trim();
    warns.push(`« {${body.trim()}} » n'est pas une expression connue : lu tel quel, en « fort ».`);
    if (txt) segs.push({ text: txt, speed: t.speed || 1, pitch: t.pitch || 0, volume: t.volume || 0 });
  }
  plain(src.slice(last));
  return { segs, warns };
}
const stripTags = (src) => src.replace(/\{([^{}]*)\}/g, (_, b) => { const c = b.indexOf(':'); return c >= 0 ? b.slice(c + 1) : ''; }).replace(/\s+/g, ' ').trim();
// pour l'alignement : les interjections et textes lus, tels que prononces
const spokenText = (segs) => segs.filter((s) => s.text).map((s) => s.text).join(' ');

// ---------- outils ----------
function run(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const p = track(spawn(cmd, args, { windowsHide: true, env: { ...process.env, ...(env || {}) } }));
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve(out) : reject(new Error(`${cmd} a echoue : ${err.slice(-300)}`))));
  });
}
const ff = (args) => run('ffmpeg', ['-y', '-v', 'error', ...args]);
async function duration(f) { return parseFloat((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f])).trim()) || 0; }

// synthese de tous les segments de parole (un seul lancement de Python) -> un wav 24 kHz par segment, avec hauteur et volume appliques
// Voicebox (Chatterbox Turbo, sur le PC) : une seule génération à la fois, refusée si un rendu vidéo occupe déjà le PC

const VB_PY = path.join(ROOT, 'voice-env', 'Scripts', 'python.exe');
async function voiceboxSynth(v, segs, tmp, emotion) {
  if (globalThis.studioBusy?.()) throw new Error('Un rendu vidéo occupe déjà le PC : relance quand il est fini.');
  if (!fs.existsSync(VB_PY)) throw new Error('Voicebox n’est pas installé sur ce PC (voice-env absent).');
  const jobs = [];
  segs.forEach((s, i) => { if (s.pause == null) jobs.push({ i, text: s.text, voice: v.shortName, emotion: emotion || 'neutral', out: path.join(tmp, `raw${i}.wav`) }); });
  if (!jobs.length) throw new Error('Rien à lire : le texte est vide.');
  const jf = path.join(tmp, 'jobs.json'), rf = path.join(tmp, 'res.json');
  fs.writeFileSync(jf, JSON.stringify(jobs));
  // file d'attente commune : une seule voix fabriquée à la fois sur tout le serveur
  await enqueue(() => run(VB_PY, [path.join(ROOT, 'voicebox_tts.py'), jf, rf, '6']));
  return { jobs, res: JSON.parse(fs.readFileSync(rf, 'utf8')) };
}
async function synthSegments(voice, segs, tmp, emotion) {
  const v = findVoice(voice);
  if (!v) throw new Error(unknownVoiceMessage(voice));
  if (v.engine === 'clone') throw new Error('La voix clonée (moi) n’est pas disponible ici : choisis une autre voix.');
  const kokoro = v.engine === 'kokoro' || v.engine === 'voicebox';
  let jobs = [], res = {};
  if (v.engine === 'voicebox') ({ jobs, res } = await voiceboxSynth(v, segs, tmp, emotion));
  else {
  segs.forEach((s, i) => {
    if (s.pause != null) return;
    const out = path.join(tmp, `raw${i}.${kokoro ? 'wav' : 'mp3'}`);
    const sp = Math.min(2, Math.max(0.5, s.speed));
    jobs.push(kokoro ? { i, text: s.text, voice: v.shortName, speed: Math.round(sp * 100) / 100, out }
      : { i, text: s.text, voice: v.shortName, rate: `${sp >= 1 ? '+' : '-'}${Math.round(Math.abs(sp - 1) * 100)}%`, pitch: '+0Hz', out });
  });
  if (!jobs.length) throw new Error('Rien à lire : le texte est vide.');
  const jf = path.join(tmp, 'jobs.json'), rf = path.join(tmp, 'res.json');
  fs.writeFileSync(jf, JSON.stringify(jobs));
  await enqueue(() => run('python', [path.join(ROOT, kokoro ? 'kokoro_tts.py' : 'tts.py'), jf, rf])).catch(() => {});
  try { res = JSON.parse(fs.readFileSync(rf, 'utf8')); } catch {}
  }
  const files = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], wav = path.join(tmp, `seg${i}.wav`);
    if (s.pause != null) { await ff(['-f', 'lavfi', '-i', `anullsrc=r=${SR}:cl=mono`, '-t', String(s.pause), '-c:a', 'pcm_s16le', wav]); files.push(wav); continue; }
    const r = res[String(i)];
    if (!r?.ok) throw new Error(`Voix impossible pour « ${s.text.slice(0, 40)} » : ${r?.error || 'aucun son produit'}${kokoro ? '' : ' (vérifie le réseau)'}`);
    const f = Math.pow(2, (s.pitch || 0) / 12);
    const filt = [];
    if (Math.abs(s.pitch || 0) > 0.01) filt.push(`asetrate=${Math.round(SR * f)}`, `aresample=${SR}`, `atempo=${(1 / f).toFixed(4)}`);
    if (Math.abs(s.volume || 0) > 0.01) filt.push(`volume=${s.volume}dB`, 'alimiter=limit=0.97');
    await ff(['-i', jobs.find((j) => j.i === i).out, '-ac', '1', '-ar', String(SR), ...(filt.length ? ['-af', filt.join(',')] : []), '-c:a', 'pcm_s16le', wav]);
    files.push(wav);
  }
  return { files, engine: v.engine, voice: v };
}
async function concat(files, out, tmp) {
  const list = path.join(tmp, 'list.txt');
  fs.writeFileSync(list, files.map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  await ff(['-f', 'concat', '-safe', '0', '-i', list, '-c:a', 'pcm_s16le', out]);
}

// instants des mots (Whisper local) ; en cas d'echec, repartition proportionnelle
async function align(wav, text, voice, seconds, tmp) {
  const lang = String(voice.locale || 'en').split('-')[0].toLowerCase();
  const out = path.join(tmp, 'align.json');
  try {
    await run('python', [path.join(ROOT, 'align.py'), wav, out, '4', text], { ALIGN_LANG: lang });
    const w = JSON.parse(fs.readFileSync(out, 'utf8')).words;
    if (w?.length) return { words: w, aligned: true };
  } catch {}
  const toks = text.split(/\s+/).filter(Boolean), tot = toks.reduce((a, t) => a + t.length + 1, 0);
  let t = 0;
  return { aligned: false, words: toks.map((w) => { const d = ((w.length + 1) / tot) * seconds; const o = { w, s: +t.toFixed(3), e: +(t + d).toFixed(3) }; t += d; return o; }) };
}

// ---------- fichiers ----------
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'vocal';
const dirOf = (id) => { if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Vocal introuvable'); const d = path.join(DIR, id); if (!fs.existsSync(path.join(d, 'vocal.json'))) throw new Error('Vocal introuvable'); return d; };
const readVocal = (id) => JSON.parse(fs.readFileSync(path.join(dirOf(id), 'vocal.json'), 'utf8'));
const writeVocal = (v) => fs.writeFileSync(path.join(DIR, v.id, 'vocal.json'), JSON.stringify(v, null, 1));
function list() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).map((id) => { try { const { words, ...rest } = JSON.parse(fs.readFileSync(path.join(DIR, id, 'vocal.json'), 'utf8')); return { ...rest, canUndo: fs.existsSync(path.join(DIR, id, 'vocal.prev.wav')) }; } catch { return null; } })
    .filter(Boolean).sort((a, b) => String(b.created).localeCompare(String(a.created)));
}

// ---------- jobs ----------
const jobs = new Map();
function startJob(fn) {
  const id = Math.random().toString(36).slice(2, 10);
  const j = { state: 'running', started: Date.now() };
  jobs.set(id, j);
  fn().then((r) => Object.assign(j, { state: 'done', seconds: +((Date.now() - j.started) / 1000).toFixed(1) }, r), (e) => Object.assign(j, { state: 'error', error: e.message }));
  return id;
}
const mkTmp = () => { const d = path.join(ROOT, 'cache', 'vocal-tmp', Math.random().toString(36).slice(2, 10)); fs.mkdirSync(d, { recursive: true }); return d; };
const rmTmp = (d) => { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} };

async function create({ name, voice, text, emotion }) {
  text = String(text || '').trim();
  if (!text) throw new Error('Écris d’abord le texte du vocal.');
  if (text.length > 5000) throw new Error('Texte trop long (5000 caractères au plus).');
  const { segs, warns } = parseExpressions(text);
  const tmp = mkTmp();
  try {
    const { files, engine, voice: v } = await synthSegments(voice, segs, tmp, emotion);
    const wav = path.join(tmp, 'vocal.wav');
    await concat(files, wav, tmp);
    const seconds = await duration(wav);
    const al = await align(wav, spokenText(segs) || stripTags(text), v, seconds, tmp);
    const id = `${slug(name || text)}-${Date.now().toString(36)}`;
    fs.mkdirSync(path.join(DIR, id), { recursive: true });
    fs.copyFileSync(wav, path.join(DIR, id, 'vocal.wav'));
    const vocal = { id, name: String(name || '').trim() || stripTags(text).slice(0, 40), voice: v.id, text, plain: stripTags(text), words: al.words, seconds: +seconds.toFixed(2), created: new Date().toISOString() };
    writeVocal(vocal);
    return { id, engine, warnings: warns, aligned: al.aligned };
  } finally { rmTmp(tmp); }
}

// retouche : refait les mots [from..to] avec un effet (ou un nouveau texte) et les recolle (decoupe au milieu des silences, fondu de 15 ms)
async function retouch({ id, from, to, effects, text, pauseBefore }) {
  const v = readVocal(id), d = dirOf(id), W = v.words;
  from = +from; to = +to;
  if (!(from >= 0 && to >= from && to < W.length)) throw new Error('Sélection de mots invalide.');
  const ex = expressions(), tags = lower(ex.tags);
  const s = { text: String(text || '').trim() || W.slice(from, to + 1).map((w) => w.w).join(' '), speed: 1, pitch: 0, volume: 0 };
  const names = (effects || []).map(norm).filter((n) => tags[n]);
  for (const n of names) { const t = tags[n]; s.speed *= t.speed || 1; s.pitch += t.pitch || 0; s.volume += t.volume || 0; }
  const segs = [];
  if (+pauseBefore > 0) segs.push({ pause: Math.min(5, +pauseBefore) });
  segs.push(s);
  const tmp = mkTmp();
  try {
    const { files, voice: vv } = await synthSegments(v.voice, segs, tmp);
    const mid = path.join(tmp, 'mid.wav');
    await concat(files, mid, tmp);
    const wav = path.join(d, 'vocal.wav'), total = await duration(wav);
    const cutA = from === 0 ? 0 : (W[from - 1].e + W[from].s) / 2, cutB = to === W.length - 1 ? total : (W[to].e + W[to + 1].s) / 2;
    const parts = [];
    if (cutA > 0.03) { const a = path.join(tmp, 'a.wav'); await ff(['-i', wav, '-t', cutA.toFixed(3), '-c:a', 'pcm_s16le', a]); parts.push(a); }
    parts.push(mid);
    if (total - cutB > 0.03) { const b = path.join(tmp, 'b.wav'); await ff(['-i', wav, '-ss', cutB.toFixed(3), '-c:a', 'pcm_s16le', b]); parts.push(b); }
    const out = path.join(tmp, 'new.wav');
    if (parts.length === 1) fs.copyFileSync(parts[0], out);
    else {
      let g = '', cur = '[0]';
      for (let i = 1; i < parts.length; i++) { g += `${cur}[${i}]acrossfade=d=0.015:c1=tri:c2=tri[x${i}];`; cur = `[x${i}]`; }
      await ff([...parts.flatMap((p) => ['-i', p]), '-filter_complex', g.slice(0, -1), '-map', cur, '-c:a', 'pcm_s16le', out]);
    }
    const seconds = await duration(out);
    const words = W.map((w) => w.w);
    const newPlain = [...words.slice(0, from), s.text, ...words.slice(to + 1)].join(' ');
    const al = await align(out, newPlain, vv, seconds, tmp);
    // sauvegarde de la version precedente (une seule), puis remplacement
    fs.copyFileSync(wav, path.join(d, 'vocal.prev.wav'));
    fs.copyFileSync(path.join(d, 'vocal.json'), path.join(d, 'vocal.prev.json'));
    fs.copyFileSync(out, wav);
    const tagged = names.length ? `{${names.join('+')}: ${s.text}}` : s.text;
    writeVocal({ ...v, text: [...words.slice(0, from), tagged, ...words.slice(to + 1)].join(' '), plain: newPlain, words: al.words, seconds: +seconds.toFixed(2) });
    return { id, aligned: al.aligned };
  } finally { rmTmp(tmp); }
}

function undo(id) {
  const d = dirOf(id), pw = path.join(d, 'vocal.prev.wav'), pj = path.join(d, 'vocal.prev.json');
  if (!fs.existsSync(pw) || !fs.existsSync(pj)) throw new Error('Aucune retouche à annuler.');
  fs.copyFileSync(pw, path.join(d, 'vocal.wav')); fs.copyFileSync(pj, path.join(d, 'vocal.json'));
  fs.unlinkSync(pw); fs.unlinkSync(pj);
}

// ---------- routes ----------
// « Version Voicebox » d'une voix Kokoro ou edge : extrait de référence d'environ 17 s fabriqué avec cette voix -> voices/voicebox/<nom>.wav
const VB_REF_TEXT = 'Every morning I take a few minutes to plan the day ahead. I write down what matters most, and I leave the rest for later. It sounds simple, but it changed the way I work. Small habits, repeated every day, slowly turn into real results. That is the whole secret.';
export function vbNameOf(src) {
  const base = String(src.shortName).replace(/^[a-z]{2}-[A-Z]{2}-/, '').replace(/Neural$|Multilingual/g, '').replace(/^[a-z]{2}_/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'voix';
  return (src.engine === 'kokoro' ? 'k-' : 'e-') + base;
}
async function versVoicebox(id) {
  const src = findVoice(id);
  if (!src || src.engine === 'voicebox' || src.engine === 'clone') throw new Error('Choisis une voix Kokoro ou edge.');
  const name = vbNameOf(src), dir = path.join(ROOT, 'voices', 'voicebox'), out = path.join(dir, name + '.wav');
  if (fs.existsSync(out)) return { ok: true, id: 'voicebox-' + name, existed: true };
  const tmp = mkTmp();
  try {
    const { segs } = parseExpressions(VB_REF_TEXT);
    const { files } = await synthSegments(src.id, segs, tmp);
    const wav = path.join(tmp, 'ref.wav'); await concat(files, wav, tmp);
    await ff(['-i', wav, '-t', '20', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', out]);
    const d = await duration(out);
    fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify({ from: src.id, fromLabel: String(src.label || src.id).split(' · ')[0], gender: src.gender, locale: src.locale, language: src.language }, null, 1));
    fs.appendFileSync(path.join(dir, 'SOURCES.md'), `\n- \`${name}.wav\` : extrait de ${d.toFixed(0)} s fabriqué sur le PC avec la voix ${src.id} (${new Date().toLocaleDateString('fr-FR')}).\n`);
    return { ok: true, id: 'voicebox-' + name, seconds: +d.toFixed(1) };
  } finally { rmTmp(tmp); }
}

// « Préparer toutes les voix » : 1) une version Voicebox de chaque voix anglaise (Kokoro et edge),
// 2) l'échantillon d'écoute de chaque voix Voicebox, en UN seul lancement du modèle (sinon 1 à 2 min de chargement par voix).
// Tout passe par la file commune : jamais deux modèles en même temps, et « Annuler » arrête tout.
const PREP = { state: 'idle', step: '', done: 0, total: 0, errors: [] };
async function preparer() {
  const g = generation();
  Object.assign(PREP, { state: 'running', step: 'Versions Voicebox des voix anglaises', done: 0, total: 0, errors: [], started: Date.now() });
  try {
    const todo = catalog().filter((v) => (v.engine === 'kokoro' || v.engine === 'edge') && /^en-/.test(v.locale || '') && !fs.existsSync(path.join(ROOT, 'voices', 'voicebox', vbNameOf(v) + '.wav')));
    PREP.total = todo.length;
    for (const v of todo) {
      if (generation() !== g) throw new Error('Annulé.');
      try { await versVoicebox(v.id); } catch (e) { if (generation() !== g) throw e; PREP.errors.push(`${v.id} : ${e.message}`); }
      PREP.done++;
    }
    if (generation() !== g) throw new Error('Annulé.');
    // échantillons d'écoute manquants, tous en un seul lancement
    const vb = catalog().filter((v) => v.engine === 'voicebox');
    const jobs = vb.map((v, i) => ({ i, text: PHRASE_VB, voice: v.shortName, out: path.join(SAMPLE_DIR, sampleName(v)) })).filter((j) => !(fs.existsSync(j.out) && fs.statSync(j.out).size > 500));
    Object.assign(PREP, { step: 'Échantillons d\'écoute Voicebox', done: 0, total: jobs.length });
    if (jobs.length) {
      fs.mkdirSync(SAMPLE_DIR, { recursive: true });
      const tmp = mkTmp();
      try {
        const jf = path.join(tmp, 'ech.json'); fs.writeFileSync(jf, JSON.stringify(jobs));
        const tick = setInterval(() => { PREP.done = jobs.filter((j) => fs.existsSync(j.out)).length; }, 2000);
        try { await enqueue(() => run(VB_PY, [path.join(ROOT, 'voicebox_tts.py'), jf, path.join(tmp, 'ech_r.json'), '6'])); } finally { clearInterval(tick); }
        PREP.done = jobs.filter((j) => fs.existsSync(j.out)).length;
      } finally { rmTmp(tmp); }
    }
    PREP.state = 'done';
  } catch (e) { Object.assign(PREP, { state: generation() !== g ? 'cancelled' : 'error', error: e.message }); }
  PREP.seconds = Math.round((Date.now() - PREP.started) / 1000);
}

export async function handleVocaux(req, res, url, p, { send, readBody, serveFile }) {
  if (req.method === 'GET') {
    if (p === '/voix/creer') return serveFile(req, res, path.join(ROOT, 'public'), 'vocal.html'), true;
    if (p === '/api/voix/file') return send(res, 200, { ...queueState(), prep: PREP }), true;
    if (p === '/api/voix/prets') return send(res, 200, catalog().filter((v) => v.engine === 'voicebox' && fs.existsSync(path.join(SAMPLE_DIR, sampleName(v)))).map((v) => v.id)), true;   // y a-t-il une voix en fabrication ? (barre « Annuler » des pages Voix)
    if (p === '/api/voix/favoris') return send(res, 200, favoris()), true;
    if (p === '/api/vocaux/expressions') return send(res, 200, expressions()), true;
    if (p === '/api/vocaux') return send(res, 200, list()), true;
    if (p.startsWith('/api/vocaux/job/')) return send(res, 200, jobs.get(p.slice(16)) || { state: 'unknown' }), true;
    if (p.startsWith('/api/vocaux/')) { try { return send(res, 200, { ...readVocal(p.slice(12)), canUndo: fs.existsSync(path.join(DIR, p.slice(12), 'vocal.prev.wav')) }), true; } catch (e) { return send(res, 404, { error: e.message }), true; } }
    if (p.startsWith('/vocaux/')) return serveFile(req, res, DIR, p.slice(8)), true;
    return false;
  }
  if (req.method !== 'POST') return false;
  const body = await readBody(req);
  try {
    if (p === '/api/voix/favoris') {
      const l = Array.isArray(body) ? body : body.ids;
      if (!Array.isArray(l)) return send(res, 400, { error: 'Liste attendue' }), true;
      const ids = [...new Set(l.map(String))].slice(0, 200);
      fs.mkdirSync(path.dirname(FAV), { recursive: true });
      fs.writeFileSync(FAV, JSON.stringify(ids, null, 1));
      return send(res, 200, ids), true;
    }
    if (p === '/api/voix/voicebox/from') return send(res, 200, await versVoicebox(String(body.id || ''))), true;
    if (p === '/api/voix/preparer') { if (PREP.state !== 'running') preparer(); return send(res, 200, PREP), true; }
    if (p === '/api/voix/voicebox/create') {
      // nouvelle voix Voicebox : échantillon (fichier ou micro) -> voices/voicebox/<nom>.wav (mono 24 kHz, 30 s au plus) + ligne dans SOURCES.md
      const name = String(body.name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
      if (name.length < 2) throw new Error('Donne un nom à la voix (2 lettres au moins).');
      const dir = path.join(ROOT, 'voices', 'voicebox'), out = path.join(dir, name + '.wav');
      if (fs.existsSync(out) || ['default', 'moi'].includes(name)) throw new Error(`La voix « ${name} » existe déjà : choisis un autre nom.`);
      const m = /^data:[^;]*;base64,(.+)$/.exec(String(body.data || ''));
      if (!m) throw new Error('Ajoute un échantillon : un fichier wav/mp3 ou un enregistrement au micro.');
      const tmp = mkTmp();
      try {
        const src = path.join(tmp, 'src.' + (String(body.ext || 'bin').replace(/[^a-z0-9]/gi, '') || 'bin'));
        fs.writeFileSync(src, Buffer.from(m[1], 'base64'));
        const d = await duration(src).catch(() => 0);
        if (d < 8) throw new Error(`Échantillon trop court (${d.toFixed(1)} s) : il faut 10 à 30 s de voix.`);
        await ff(['-i', src, '-t', '30', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', out]);
        fs.appendFileSync(path.join(dir, 'SOURCES.md'), `
- \`${name}.wav\` : enregistrée par Youssef le ${new Date().toLocaleDateString('fr-FR')} depuis la page Voix (${Math.min(30, d).toFixed(0)} s).
`);
        return send(res, 200, { ok: true, id: 'voicebox-' + name, seconds: Math.min(30, +d.toFixed(1)) }), true;
      } finally { rmTmp(tmp); }
    }
    if (p === '/api/voix/annuler') return send(res, 200, cancelAll()), true;   // bouton « Annuler » : arrête la voix en cours et vide la file
    if (p === '/api/vocaux/create') return send(res, 200, { job: startJob(() => create(body)) }), true;
    if (p === '/api/vocaux/retouch') { dirOf(String(body.id)); return send(res, 200, { job: startJob(() => retouch(body)) }), true; }
    if (p === '/api/vocaux/undo') { undo(String(body.id)); return send(res, 200, { ok: true }), true; }
    if (p === '/api/vocaux/rename') {
      const v = readVocal(String(body.id)), name = String(body.name || '').trim().slice(0, 80);
      if (!name) return send(res, 400, { error: 'Le nom est vide.' }), true;
      writeVocal({ ...v, name });
      return send(res, 200, { ok: true }), true;
    }
    if (p === '/api/vocaux/delete') {
      const d = dirOf(String(body.id));
      const dst = path.join(TRASH, 'vocaux', `${path.basename(d)}_${Date.now()}`);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.renameSync(d, dst);
      return send(res, 200, { ok: true }), true;
    }
  } catch (e) { return send(res, 400, { error: e.message }), true; }
  return false;
}
