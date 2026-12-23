// Jeu d'acteur des voix : n'importe quelle voix (Kokoro, edge, ta voix « moi ») sert de MODELE de timbre,
// puis Chatterbox (sur le PC, 0 token) rejoue le texte avec une expression : cri, sanglot, chuchote...
// Les recettes sont dans voices/jeu.json, les avis de Youssef dans data/jeu-avis.json.
// Banc d'essai : page /voix/jeu (une piste par expression et par voix, dans output/voix-essai/banc/<voix>/).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findVoice, unknownVoiceMessage, catalog } from './voices.js';
import { powerModes } from './pipeline.js';
import { enqueue, track, generation } from './vbqueue.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RECETTES = path.join(ROOT, 'voices', 'jeu.json');
const AVIS = path.join(ROOT, 'data', 'jeu-avis.json');
const MODELES = path.join(ROOT, 'voices', 'modeles');
const BANC = path.join(ROOT, 'output', 'voix-essai', 'banc');
const PY = path.join(ROOT, 'voice-env', 'Scripts', 'python.exe');
const SR = 24000;
const PASSAGE = "Wait, are you serious right now? No way. That is the craziest thing I have ever heard! Okay, okay, let me think about this for a second.";

// ---------- recettes et avis ----------
export function recettes() { return JSON.parse(fs.readFileSync(RECETTES, 'utf8')); }
export function avis() { try { return JSON.parse(fs.readFileSync(AVIS, 'utf8')); } catch { return {}; } }
function setAvis({ id, statut, note, voix }) {
  const r = recettes().recettes;
  if (!r[id]) throw new Error('Expression inconnue');
  const a = avis(), cur = a[id] || {};
  if (statut !== undefined) { if (!['', 'valide', 'refaire'].includes(statut)) throw new Error('Avis inconnu'); cur.statut = statut; }
  if (note !== undefined) cur.note = String(note).slice(0, 500);
  if (voix) { cur.voix = { ...(cur.voix || {}), [voix]: { statut: cur.statut || '', date: new Date().toISOString().slice(0, 10) } }; }
  a[id] = cur;
  fs.mkdirSync(path.dirname(AVIS), { recursive: true });
  fs.writeFileSync(AVIS, JSON.stringify(a, null, 1));
  return a;
}
// nom d'expression -> recette (accepte « crie », « cri », « Cri étiré », « scared », « surpris, peur »...)
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const SYN = { crie: 'cri', hurle: 'cri', hurler: 'cri', crier: 'cri', fort: 'appuye', insiste: 'appuye', pleure: 'sanglot', larmes: 'sanglot', murmure: 'chuchote', bas: 'chuchote', peur: 'peur', effraye: 'peur', rit: 'rire', content: 'joyeux', heureux: 'joyeux', surpris: 'choc', choque: 'choc', fache: 'colere', enerve: 'colere', las: 'fatigue', fatigue: 'fatigue', ironique: 'sarcasme', sarcastique: 'sarcasme', menace: 'menacant', panique: 'panique', etire: 'etire', long: 'etire', soupir: 'soulage', souffle: 'essouffle', terreur: 'terrifie', horreur: 'horrifie', triste: 'triste', inquiete: 'inquiet', desespoir: 'desespere', degout: 'degoute', determination: 'determine', fierte: 'fier', doux: 'tendre', perdu: 'confus' };
function un(nom, R) {
  const n = norm(nom).replace(/ /g, '');
  if (!n) return null;
  if (R.recettes[n]) return n;
  if (SYN[n]) return SYN[n];
  if (R.emotions?.[n]) return R.emotions[n];
  return Object.keys(R.recettes).find((k) => norm(R.recettes[k].label).replace(/ /g, '') === n) || null;
}
// plusieurs emotions -> une recette composee : combinaison prevue (choc+peur -> surpris_peur) ou melange « a,b »
function composer(ids, R) {
  ids = [...new Set(ids.flatMap((x) => String(x).split(',')).filter(Boolean))];
  if (ids.length <= 1) return ids[0] || null;
  const emo = ids.filter((k) => !R.recettes[k]?.technique), tech = ids.filter((k) => R.recettes[k]?.technique);
  let e = emo;
  for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) {
    const c = R.combinaisons?.[[e[i], e[j]].sort().join('+')];
    if (c) { e = [c, ...e.filter((_, k) => k !== i && k !== j)]; i = -1; break; }
  }
  return [...tech, ...e].join(',');
}
export function trouver(nom) {
  const R = recettes(), parts = String(nom).split(/\s*(?:[,/&]|\bet\b|\band\b)\s*/i).filter((x) => x.trim());
  const ids = parts.map((x) => un(x, R));
  if (!ids.length || ids.some((x) => !x)) return null;
  return composer(ids, R);
}
// les indications entre parentheses d'une replique -> expression de la voix (ou null)
export function voixPour(tags) {
  const R = recettes(), ids = (tags || []).map((t) => un(t, R)).filter(Boolean);
  return ids.length ? composer(ids, R) : null;
}
export const pourEmotion = (emo) => voixPour(String(emo || 'neutral').split(/[,+]/)) || 'neutre';
// recette d'une expression simple ou composee (« etire,surpris_peur ») : la technique garde sa forme, l'emotion donne la couleur
export function recette(expr) {
  const R = recettes().recettes, ids = String(expr || 'neutre').split(',').filter((k) => R[k]);
  if (!ids.length) return { ...R.neutre, ref: 'neutre' };
  if (ids.length === 1) return { ...R[ids[0]], ref: R[ids[0]].ref || 'neutre' };
  const L = ids.map((k) => R[k]), emo = L.filter((r) => !r.technique);
  const out = { label: L.map((r) => r.label).join(' + '), ref: emo.length ? emo[emo.length - 1].ref || 'neutre' : 'neutre', visage: (emo[emo.length - 1] || {}).visage, intensite: Math.max(...L.map((r) => r.intensite ?? 0.5)), rythme: Math.min(...L.map((r) => r.rythme ?? 0.5)), texte: [], son: {} };
  // la ponctuation vient de la technique s'il y en a une (un cri de peur finit par « !! », pas par « ?! » qui sonne etonne-content)
  const PONCT = ['bang', 'choc', 'fin_points'], techP = L.some((r) => r.technique && (r.texte || []).some((x) => PONCT.includes(x)));
  for (const r of L) for (const x of r.texte || []) if (!out.texte.includes(x) && !(techP && !r.technique && PONCT.includes(x))) out.texte.push(x);
  if (out.texte.includes('etire') && out.texte.includes('hesite')) out.texte = out.texte.filter((x) => x !== 'hesite');
  const so = out.son;
  for (const r of L) {
    const s = r.son || {};
    if (s.hauteur && Math.abs(s.hauteur) > Math.abs(so.hauteur || 0)) so.hauteur = s.hauteur;   // la plus marquee, pas la somme (trop aigu = sonne joyeux)
    if (s.volume) so.volume = s.volume > 0 ? Math.max(so.volume || 0, s.volume) : (so.volume > 0 ? so.volume : (so.volume || 0) + s.volume);
    if (s.tempo) so.tempo = +((so.tempo || 1) * s.tempo).toFixed(3);
    if (s.tremblement) so.tremblement = Math.max(so.tremblement || 0, s.tremblement);
    if (s.passe_haut) so.passe_haut = s.passe_haut;
    if (s.passe_bas) so.passe_bas = s.passe_bas;
  }
  return out;
}
// visage anime correspondant a une expression de voix
export const visage = (expr) => recette(expr).visage || null;

// ---------- texte : ce qu'on fait dire a la voix ----------
function etirer(w) {
  const m = /([aeiouy]+)([^aeiouy]*)$/i.exec(w);
  if (!m) return w;
  const v = m[1].slice(-1), k = m.index + m[1].length;
  return w.slice(0, k) + v.repeat(3) + w.slice(k);
}
export function texteJoue(text, rec) {
  let t = String(text).trim();
  for (const x of rec.texte || []) {
    if (x === 'caps') t = t.toUpperCase();
    else if (x === 'bang') t = /\?[!?.]*$/.test(t) ? t.replace(/[!?.]*$/, '?!') : t.replace(/[!?.,]*$/, '!!');
    else if (x === 'choc') t = t.replace(/[!?.,]*$/, '?!');
    else if (x === 'fin_points') t = t.replace(/[!?.,]*$/, '...');
    else if (x === 'etire') t = t.replace(/[A-Za-z]{3,}(?=[^A-Za-z]*$)/, etirer);
    else if (x === 'hesite') { const m = /^(\S+?)([,.!?]*)(\s+)/.exec(t); if (m && !/\.\.\./.test(t.slice(0, 12))) t = `${m[1]}... ${t}`; }
    else if (x === 'souffle') t = t.split(/\s+/).join('... ');
    else if (x.startsWith('avant:')) { const p = x.slice(6); if (!t.toLowerCase().startsWith(p.toLowerCase().replace(/[.!]+$/, ''))) t = `${p} ${t}`; }
  }
  return t;
}

// ---------- outils ----------
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = track(spawn(cmd, args, { windowsHide: true }));
    try { if (p.pid) os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}   // le PC reste utilisable
    let err = '';
    p.stderr.on('data', (d) => (err += d)); p.stdout.on('data', () => {});
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} a echoue : ${err.slice(-300)}`))));
  });
}
const ff = (args) => run('ffmpeg', ['-y', '-v', 'error', ...args]);
const threads = () => ({ eco: 3, balanced: 6, max: 12 }[powerModes().mode] || 6);
export const pret = () => fs.existsSync(PY);

// ---------- modele de timbre : n'importe quelle voix ----------
// Chatterbox copie le timbre ET le ton du modele : un modele par famille d'emotion (neutre, peur, triste, colere, joie),
// lu avec un texte de cette emotion, sinon tout sort avec la meme couleur (l'ancien modele unique, excite, rendait tout « surpris content »)
export async function modele(voiceKey, famille = 'neutre') {
  const v = findVoice(voiceKey);
  if (!v) throw new Error(unknownVoiceMessage(voiceKey));
  if (v.engine === 'clone') return path.join(ROOT, 'voice', 'moi.wav');
  if (v.engine === 'voicebox') throw new Error('Les voix Voicebox jouent déjà leurs émotions avec des balises ([laugh], [angry]…) : pas de « +jeu » pour elles.');
  const refs = recettes().references || {}, F = refs[famille] ? famille : 'neutre', def = refs[F] || { texte: PASSAGE, vitesse: 1, son: {} };
  fs.mkdirSync(MODELES, { recursive: true });
  const out = path.join(MODELES, `${v.id.replace(/[^a-zA-Z0-9_-]/g, '_')}__${F}.wav`);
  if (fs.existsSync(out)) return out;
  const tmp = path.join(MODELES, `_tmp_${Date.now()}_${F}`); fs.mkdirSync(tmp, { recursive: true });
  try {
    const kok = v.engine === 'kokoro', raw = path.join(tmp, kok ? 'm.wav' : 'm.mp3'), sp = def.vitesse || 1;
    fs.writeFileSync(path.join(tmp, 'j.json'), JSON.stringify([kok ? { i: 0, text: def.texte, voice: v.shortName, speed: sp, out: raw } : { i: 0, text: def.texte, voice: v.shortName, rate: `${sp >= 1 ? '+' : ''}${Math.round((sp - 1) * 100)}%`, pitch: '+0Hz', out: raw }]));
    await run('python', [path.join(ROOT, kok ? 'kokoro_tts.py' : 'tts.py'), path.join(tmp, 'j.json'), path.join(tmp, 'r.json')]).catch(() => {});
    if (!fs.existsSync(raw)) throw new Error(`Impossible de fabriquer le modèle de la voix ${v.id}${kok ? '' : ' (vérifie le réseau)'}`);
    await ff(['-i', raw, '-ac', '1', '-ar', String(SR), '-af', sonFiltre(def.son || {}, 1).join(','), '-c:a', 'pcm_s16le', out]);
    return out;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
// retouches « son » d'une recette -> filtres ffmpeg
function sonFiltre(so, f) {
  const filt = [], ht = (so.hauteur || 0) * f;
  if (Math.abs(ht) > 0.01) { const k = Math.pow(2, ht / 12); filt.push(`asetrate=${Math.round(SR * k)}`, `aresample=${SR}`, `atempo=${(1 / k).toFixed(4)}`); }
  if (so.tempo && Math.abs(so.tempo - 1) > 0.005) filt.push(`atempo=${so.tempo}`);
  if (so.tremblement) filt.push(`vibrato=f=6:d=${Math.min(0.9, 0.18 * so.tremblement * f).toFixed(2)}`);
  if (so.passe_haut) filt.push(`highpass=f=${so.passe_haut}`);
  if (so.passe_bas) filt.push(`lowpass=f=${so.passe_bas}`);
  const vol = (so.volume || 0) * (so.volume > 0 ? f : 1);
  if (Math.abs(vol) > 0.01) filt.push(`volume=${vol.toFixed(1)}dB`);
  filt.push('alimiter=limit=0.97');
  return filt;
}

// ---------- voix simple (sans jeu d'acteur) : Kokoro ou voix en ligne telle quelle ----------
// garde le grain d'origine (ex. le chuchotement naturel de af_nicole), que Chatterbox effacerait
export async function direSimple(voiceKey, items, tmp) {
  const v = findVoice(voiceKey);
  if (!v) throw new Error(unknownVoiceMessage(voiceKey));
  if (v.engine === 'voicebox') {
    // 09/12 : Voicebox dans le style cine. Le texte garde ses balises ([sigh], [laugh]…), l'emotion de la replique ajoute la sienne.
    // File d'attente commune (lib/vbqueue.js) : jamais deux modeles Voicebox en meme temps (le PC a plante le 09/12).
    const { enqueue } = await import('./vbqueue.js');
    const jf = path.join(tmp, 'vb.json'), rf = path.join(tmp, 'vb_r.json'), raws = items.map((x, i) => path.join(tmp, `vb${i}.wav`));
    fs.writeFileSync(jf, JSON.stringify(items.map((x, i) => ({ i, voicebox: true, text: x.text, voice: v.shortName, emotion: x.emotion || 'neutral', out: raws[i] }))));
    await enqueue(() => run(path.join(ROOT, 'voice-env', 'Scripts', 'python.exe'), [path.join(ROOT, 'voicebox_tts.py'), jf, rf, '6']));
    for (let i = 0; i < items.length; i++) {
      if (!fs.existsSync(raws[i])) throw new Error(`Voix ${v.id} impossible pour « ${items[i].text.slice(0, 40)} »`);
      await ff(['-i', raws[i], '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', items[i].out]);
    }
    return;
  }
  if (v.engine === 'clone') { await jouer(voiceKey, items.map((x) => ({ text: x.text, expr: 'neutre', force: 1 })), tmp).then((f) => f.forEach((w, i) => fs.copyFileSync(w, items[i].out))); return; }
  const kok = v.engine === 'kokoro', jf = path.join(tmp, 'simple.json');
  const raws = items.map((x, i) => path.join(tmp, `simple${i}.${kok ? 'wav' : 'mp3'}`));
  fs.writeFileSync(jf, JSON.stringify(items.map((x, i) => kok ? { i, text: x.text, voice: v.shortName, speed: 1, out: raws[i] } : { i, text: x.text, voice: v.shortName, rate: '+0%', pitch: '+0Hz', out: raws[i] })));
  await run('python', [path.join(ROOT, kok ? 'kokoro_tts.py' : 'tts.py'), jf, path.join(tmp, 'simple_r.json')]).catch(() => {});
  for (let i = 0; i < items.length; i++) {
    if (!fs.existsSync(raws[i])) throw new Error(`Voix ${v.id} impossible pour « ${items[i].text.slice(0, 40)} »${kok ? '' : ' (vérifie le réseau)'}`);
    await ff(['-i', raws[i], '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', items[i].out]);
  }
}

// ---------- jouer : segments [{text, expr, force}] -> un wav par segment ----------
// force : 1 = la recette telle quelle ; 0,5 = moitie moins joue ; 1,5 = plus joue
// 09/12 : le jeu d'acteur passe par Voicebox (Chatterbox Turbo). Chaque expression devient une émotion Voicebox ;
// l'intensité (× la force) règle la « température » : plus haut = voix plus vivante et plus jouée, moins stable.
const VB_EMO = { rire: 'laugh', chuchote: 'whisper', fatigue: 'tired', essouffle: 'tired', hesitant: 'thinking', confus: 'thinking',
  surpris_joie: 'surprised', surpris_peur: 'scared', surpris_triste: 'surprised', surpris_colere: 'angry', choc: 'surprised', incredule: 'surprised', emerveille: 'surprised',
  cri: 'angry', furieux: 'angry', menacant: 'angry', colere: 'angry', degoute: 'angry', determine: 'neutral', appuye: 'neutral', etire: 'neutral', sarcasme: 'neutral',
  peur: 'scared', panique: 'scared', terrifie: 'scared', horrifie: 'scared', inquiet: 'scared',
  triste: 'sad', sanglot: 'sad', desespere: 'sad', joyeux: 'happy', excite: 'happy', soulage: 'happy', fier: 'happy', tendre: 'happy', neutre: 'neutral' };
const FAM_EMO = { neutre: 'neutral', peur: 'scared', triste: 'sad', colere: 'angry', joie: 'happy' };
async function jouerVB(v, segs, tmp) {
  const g = generation();
  const jobs = [];
  segs.forEach((s, i) => {
    if (s.pause != null) return;
    const rec = recette(s.expr), f = Math.max(0.3, Math.min(1.6, +s.force || 1));
    const key = String(s.expr || 'neutre').split(',')[0];
    const emotion = VB_EMO[key] || FAM_EMO[rec.ref] || 'neutral';
    const temperature = +Math.max(0.5, Math.min(1.15, 0.6 + 0.3 * (rec.intensite || 0.5) * f)).toFixed(2);
    jobs.push({ i, voicebox: true, text: texteJoue(s.text, rec), voice: v.shortName, emotion, temperature, out: path.join(tmp, `vb${i}.wav`), _rec: rec, _f: f });
  });
  if (jobs.length) {
    const jf = path.join(tmp, 'vbj.json');
    fs.writeFileSync(jf, JSON.stringify(jobs.map(({ _rec, _f, ...j }) => j)));
    if (generation() !== g) throw new Error('Annulé.');
    await enqueue(() => run(PY, [path.join(ROOT, 'voicebox_tts.py'), jf, path.join(tmp, 'vbj_r.json'), '6']));
  }
  const files = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], wav = path.join(tmp, `jeu${i}.wav`);
    if (s.pause != null) { await ff(['-f', 'lavfi', '-i', `anullsrc=r=${SR}:cl=mono`, '-t', String(s.pause), '-c:a', 'pcm_s16le', wav]); files.push(wav); continue; }
    const j = jobs.find((x) => x.i === i);
    if (!fs.existsSync(j.out)) throw new Error(`Voix impossible pour « ${s.text.slice(0, 40)} »`);
    await ff(['-i', j.out, '-ac', '1', '-ar', String(SR), '-af', sonFiltre(j._rec.son || {}, j._f).join(','), '-c:a', 'pcm_s16le', wav]);
    files.push(wav);
  }
  return files;
}
export async function jouer(voiceKey, segs, tmp) {
  const vv = findVoice(voiceKey);
  if (vv?.engine === 'voicebox') return jouerVB(vv, segs, tmp);
  if (!pret()) throw new Error("Chatterbox n'est pas installé (dossier voice-env absent) : le jeu d'acteur est indisponible.");
  const refs = {};
  for (const s of segs) if (s.pause == null) { const F = recette(s.expr).ref; if (!refs[F]) refs[F] = await modele(voiceKey, F); }
  const jobs = [];
  segs.forEach((s, i) => {
    if (s.pause != null) return;
    const rec = recette(s.expr), f = Math.max(0.3, Math.min(1.6, +s.force || 1));
    jobs.push({ i, text: texteJoue(s.text, rec), ref: refs[rec.ref], exaggeration: +Math.max(0.25, Math.min(2, rec.intensite * f)).toFixed(2), cfg: rec.rythme ?? 0.5, out: path.join(tmp, `cb${i}.wav`), _rec: rec, _f: f });
  });
  if (jobs.length) {
    const jf = path.join(tmp, 'cb.json');
    fs.writeFileSync(jf, JSON.stringify(jobs.map(({ _rec, _f, ...j }) => j)));
    await run(PY, [path.join(ROOT, 'clone.py'), jf, path.join(tmp, 'cb_res.json'), String(threads())]);
  }
  const files = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], wav = path.join(tmp, `jeu${i}.wav`);
    if (s.pause != null) { await ff(['-f', 'lavfi', '-i', `anullsrc=r=${SR}:cl=mono`, '-t', String(s.pause), '-c:a', 'pcm_s16le', wav]); files.push(wav); continue; }
    const j = jobs.find((x) => x.i === i);
    if (!fs.existsSync(j.out)) throw new Error(`Voix impossible pour « ${s.text.slice(0, 40)} »`);
    const filt = sonFiltre(j._rec.son || {}, j._f);
    await ff(['-i', j.out, '-ac', '1', '-ar', String(SR), '-af', filt.join(','), '-c:a', 'pcm_s16le', wav]);
    files.push(wav);
  }
  return files;
}

// ---------- une replique avec des mots balises ----------
// "That is {appuye: not} a parade. {cri: Zombies!} {pause 0.5}" -> segments ; le texte non balise prend l'expression de base
export function parseLigne(src, base = 'neutre', force = 1) {
  const segs = [], warns = [], re = /\{([^{}]*)\}/g;
  let last = 0, m;
  const plain = (t) => { t = t.replace(/\s+/g, ' ').trim(); if (t) segs.push({ text: t, expr: base, force }); };
  while ((m = re.exec(src))) {
    plain(src.slice(last, m.index)); last = m.index + m[0].length;
    const b = m[1], c = b.indexOf(':'), head = (c >= 0 ? b.slice(0, c) : b).trim(), txt = c >= 0 ? b.slice(c + 1).trim() : '';
    const pm = /^pause\s*([\d.,]*)$/i.exec(head);
    if (pm) { segs.push({ pause: Math.min(5, parseFloat((pm[1] || '0.6').replace(',', '.')) || 0.6) }); continue; }
    // « cri+ » ou « cri 1.4 » : plus fort ; « cri- » : moins fort
    const fm = /^(.*?)(\s*[+-]{1,2}|\s+[\d.,]+)?$/.exec(head);
    const id = trouver(fm[1]);
    let f = force;
    if (fm[2]) { const x = fm[2].trim(); f = /^[+-]+$/.test(x) ? force * (1 + (x[0] === '+' ? 0.25 : -0.25) * x.length) : parseFloat(x.replace(',', '.')) || force; }
    if (!id) warns.push(`« ${head} » n'est pas une expression connue : lu avec l'expression de base.`);
    // une technique (cri, etire, appuye...) prend la couleur de la replique : {etire: Zombies!} dans une replique effrayee = cri etire de peur
    const tech = id && id.split(',').every((k) => recettes().recettes[k]?.technique);
    if (txt) segs.push({ text: txt, expr: id ? (tech && base !== 'neutre' ? `${id},${base}` : id) : base, force: f });
  }
  plain(src.slice(last));
  return { segs, warns };
}
export const sansBalises = (src) => String(src).replace(/\{([^{}]*)\}/g, (_, b) => { const c = b.indexOf(':'); return c >= 0 ? b.slice(c + 1) : ''; }).replace(/\s+/g, ' ').trim();
// recolle les morceaux (fondu de 15 ms) en un seul wav
export async function recoller(files, out) {
  if (files.length === 1) return fs.copyFileSync(files[0], out);
  let g = '', cur = '[0]';
  for (let i = 1; i < files.length; i++) { g += `${cur}[${i}]acrossfade=d=0.015:c1=tri:c2=tri[x${i}];`; cur = `[x${i}]`; }
  await ff([...files.flatMap((f) => ['-i', f]), '-filter_complex', g.slice(0, -1), '-map', cur, '-c:a', 'pcm_s16le', out]);
}
// une replique complete (avec balises) -> un wav
export async function direLigne(voiceKey, src, base, out, tmp, force = 1) {
  const { segs, warns } = parseLigne(src, base, force);
  const files = await jouer(voiceKey, segs, tmp);
  await recoller(files, out);
  return { warns, texte: sansBalises(src) };
}

// ---------- banc d'essai ----------
const safe = (v) => String(v).replace(/[^a-zA-Z0-9_-]/g, '_');
function bancDe(voix) {
  const d = path.join(BANC, safe(voix));
  try { return JSON.parse(fs.readFileSync(path.join(d, 'banc.json'), 'utf8')); } catch { return {}; }
}
async function fabriquerBanc({ voix, ids, phrase, force }) {
  const v = findVoice(voix); if (!v) throw new Error(unknownVoiceMessage(voix));
  const R = recettes();
  ids = (ids?.length ? ids : R.ordre).filter((k) => R.recettes[k]);
  const d = path.join(BANC, safe(v.id)); fs.mkdirSync(d, { recursive: true });
  const tmp = path.join(d, `_tmp_${Date.now()}`); fs.mkdirSync(tmp, { recursive: true });
  try {
    // toutes les expressions d'un coup (un seul chargement de Chatterbox), puis chaque phrase est recollee
    const parts = ids.map((k) => { const src = String(phrase || '').trim() || R.recettes[k].phrase; return { k, src, ...parseLigne(src, /\{/.test(src) && R.recettes[k].technique ? 'neutre' : k, +force || 1) }; });   // phrase balisee : le reste prend l'emotion de la carte (une meme phrase entendue dans toutes les emotions)
    const all = parts.flatMap((x) => x.segs);
    const files = await jouer(v.id, all, tmp);
    const meta = bancDe(v.id);
    let n = 0;
    for (const x of parts) {
      const mine = files.slice(n, n + x.segs.length); n += x.segs.length;
      const wav = path.join(tmp, `${x.k}.wav`);
      await recoller(mine, wav);
      await ff(['-i', wav, '-b:a', '128k', path.join(d, `${x.k}.mp3`)]);
      meta[x.k] = { dit: x.segs.map((s) => s.pause != null ? `[pause ${s.pause}]` : texteJoue(s.text, recette(s.expr))).join(' '), texte: x.src, force: +force || 1, ref: recette(x.k).ref, date: new Date().toISOString() };
    }
    fs.writeFileSync(path.join(d, 'banc.json'), JSON.stringify(meta, null, 1));
    return { voix: v.id, faits: ids.length };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// une seule fabrication a la fois (le PC reste utilisable) ; les autres attendent leur tour
const jobs = new Map();
let file = Promise.resolve();
function startJob(label, fn) {
  const id = Math.random().toString(36).slice(2, 10);
  const j = { state: 'waiting', label, queued: Date.now() }, g = generation();
  jobs.set(id, j);
  file = file.then(async () => {
    if (generation() !== g) { Object.assign(j, { state: 'error', error: 'Annulé.' }); return; }   // « Annuler » a été cliqué avant son tour
    j.state = 'running'; j.started = Date.now();
    try { Object.assign(j, await fn(), { state: 'done' }); } catch (e) { Object.assign(j, { state: 'error', error: e.message }); }
    j.seconds = +((Date.now() - j.started) / 1000).toFixed(1);
  });
  return id;
}
export const enFile = (label, fn) => startJob(label, fn);

// ---------- voix seules d'une video : toutes les repliques a leur place, sans musique ni bruitages ----------
async function voixSeules(id) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Vidéo introuvable');
  const dir = path.join(ROOT, 'output', id), sb = JSON.parse(fs.readFileSync(path.join(dir, 'storyboard.json'), 'utf8'));
  const L = sb.lines.map((l) => ({ f: l.audio && (path.isAbsolute(l.audio) ? l.audio : path.join(dir, l.audio)), at: l.start })).filter((x) => x.f && fs.existsSync(x.f));
  if (!L.length) throw new Error("Cette vidéo n'a pas de voix enregistrée (sous-titres seuls).");
  const out = path.join(dir, 'voix_seules.mp3');
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(path.join(dir, 'storyboard.json')).mtimeMs) return out;   // deja a jour
  const g = L.map((x, i) => `[${i}:a]aresample=48000,adelay=${Math.round(x.at * 1000)}:all=1[v${i}]`).join(';') + ';' + L.map((_, i) => `[v${i}]`).join('') + `amix=inputs=${L.length}:normalize=0:duration=longest[o]`;
  await ff([...L.flatMap((x) => ['-i', x.f]), '-filter_complex', g, '-map', '[o]', '-b:a', '160k', out]);
  return out;
}

// ---------- routes ----------
export async function handleJeu(req, res, url, p, { send, readBody, serveFile }) {
  if (req.method === 'GET') {
    if (p === '/voix/jeu') return serveFile(req, res, path.join(ROOT, 'public'), 'jeu.html'), true;
    if (p === '/api/jeu') {
      const R = recettes();
      // 09/12 : le jeu des voix ne propose plus que des voix Voicebox (décision de Youssef)
      const voix = catalog().filter((v) => v.engine === 'voicebox' && v.id !== 'voicebox-moi').map((v) => ({ id: v.id, label: v.label || v.name || v.id, engine: v.engine, gender: v.gender, locale: v.locale }));
      return send(res, 200, { ordre: R.ordre, groupes: R.groupes || [{ titre: 'Expressions', ids: R.ordre }], emotions: R.emotions || {}, combinaisons: R.combinaisons || {}, recettes: R.recettes, avis: avis(), voix, pret: pret(), threads: threads() }), true;
    }
    if (p === '/api/jeu/banc') return send(res, 200, bancDe(url.searchParams.get('voix') || '')), true;
    if (p.startsWith('/api/jeu/job/')) return send(res, 200, jobs.get(p.slice(13)) || { state: 'unknown' }), true;
    if (p.startsWith('/api/jeu/voix-seules/')) {
      try { const f = await voixSeules(p.slice(21)); return serveFile(req, res, path.dirname(f), path.basename(f)), true; }
      catch (e) { return send(res, 400, { error: e.message }), true; }
    }
    if (p.startsWith('/banc/')) return serveFile(req, res, BANC, decodeURIComponent(p.slice(6))), true;
    return false;
  }
  if (req.method !== 'POST') return false;
  const body = await readBody(req);
  try {
    if (p === '/api/jeu/fabriquer') {
      if (!findVoice(body.voix)) return send(res, 400, { error: unknownVoiceMessage(body.voix) }), true;
      return send(res, 200, { job: startJob(`banc ${body.voix}`, () => fabriquerBanc(body)) }), true;
    }
    if (p === '/api/jeu/avis') return send(res, 200, setAvis(body)), true;
  } catch (e) { return send(res, 400, { error: e.message }), true; }
  return false;
}
