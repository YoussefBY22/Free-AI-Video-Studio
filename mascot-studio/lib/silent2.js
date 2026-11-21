// Style « Film muet 2 » (silent2) : lecture du script balise, plan de tournage (sb.film), partition et sous-titres.
// Pas de voix : tout est minute dans le script (secondes depuis le debut de chaque plan). Moteur : public/silent2.js.
// Format complet : .claude/skills/mascotte/SKILL.md (section « Film muet 2 »).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const S2_SETS = ['shop', 'street', 'square', 'roof', 'room'];
export const S2_CARDS = ['narration', 'shout', 'say', 'tender'];
export const S2_PROPS = ['clock', 'watch', 'spring', 'coin', 'tool', 'letter', 'lantern', 'ball', 'gear'];
export const S2_POSES = ['stand', 'work', 'lift', 'carry', 'proud', 'doubletake', 'stop', 'bend', 'knees', 'kneel', 'give', 'reach', 'sad', 'sit', 'point', 'think', 'cheer', 'wave', 'tiptoe', 'alarm', 'hold'];
export const S2_EXPR = ['deadpan', 'proud', 'alarm', 'tender', 'worry', 'glad', 'hope', 'sad'];
export const S2_MUSIC = { maestoso: 72, andante: 84, allegro: 120, hurry: 144, misterioso: 80, agitato: 132, tenderly: 72, silence: 0 };
export const S2_HITS = ['trill', 'gliss_down', 'gliss_up', 'sforzando', 'plink_plonk', 'crash', 'cluster', 'boing', 'stab', 'run_up', 'grace', 'tremolo', 'thump', 'tick'];
export const S2_MOODS = { normal: { str: 0.5, sepia: 0.26, fps: 16, crank: 1 }, trouble: { str: 0.85, sepia: 0.1, fps: 16, crank: 1.15 }, chase: { str: 0.85, sepia: 0.1, fps: 18, crank: 1.35 }, tender: { str: 0.32, sepia: 0.34, fps: 16, crank: 1 }, night: { str: 0.6, sepia: 0.2, fps: 16, crank: 1 } };
const ATTRS = ['skin', 'hair', 'beard', 'mustache', 'cap', 'beret', 'bowler', 'tophat', 'shirt', 'vest', 'apron', 'coat', 'dress', 'scarf', 'trousers', 'shoes', 'bow', 'build'];
const FLAGS = ['glasses', 'bald', 'longhair', 'rolled'];
export const isS2 = (script) => /^\s*#\s*style\s*:\s*[^\n]*(silent\s*2|muet\s*2|silent2|muet2)/im.test(script);

const num = (x, d = null) => { const v = parseFloat(String(x).replace(',', '.')); return Number.isFinite(v) ? v : d; };
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'film';

export function parseSilent2(script) {
  const warnings = [];
  const film = { format: 'tall', title: 'Film muet', cast: {}, props: {}, plans: [] };
  let cur = null, ln = 0;
  const warn = (m) => warnings.push(`ligne ${ln} : ${m}`);
  const castNames = () => Object.keys(film.cast), propNames = () => Object.keys(film.props);
  const isActor = (w) => w in film.cast, isProp = (w) => w in film.props;
  const closePlan = () => { if (cur) film.plans.push(cur); cur = null; };

  for (const raw of script.replace(/\r/g, '').split('\n')) {
    ln++;
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    let m;
    if ((m = /^#\s*([\w-]+)\s*:\s*(.*)$/.exec(line))) {
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === 'title' || k === 'titre') film.title = v || film.title;
      else if (k === 'cover') film.cover = v;
      else if (k === 'format') film.format = /wide|large|16/i.test(v) ? 'wide' : 'tall';
      continue;
    }
    if (line.startsWith('#')) continue;
    if ((m = /^cast\s+([A-Za-z_][\w]*)\s*:\s*(.*)$/i.exec(line))) {      // cast NOM: old|adult|child, attribut valeur, drapeau
      const name = m[1].toUpperCase(), spec = { kind: 'adult' };
      for (const part of m[2].split(',').map((x) => x.trim()).filter(Boolean)) {
        const w = part.toLowerCase().split(/\s+/);
        if (['old', 'adult', 'child'].includes(w[0])) spec.kind = w[0];
        else if (FLAGS.includes(w[0])) spec[w[0]] = true;
        else if (ATTRS.includes(w[0])) spec[w[0]] = w[1] == null ? 0.5 : (w[0] === 'build' ? w[1] : num(w[1], 0.5));
        else warn(`attribut de personnage inconnu « ${part} » (essaie : ${ATTRS.join(', ')}, ${FLAGS.join(', ')}).`);
      }
      film.cast[name] = spec; continue;
    }
    if ((m = /^prop\s+([A-Za-z_][\w]*)\s*:\s*(.*)$/i.exec(line))) {      // prop NOM: watch, color #d4a017, size 1.2
      const name = m[1].toUpperCase(), parts = m[2].split(',').map((x) => x.trim()), kind = (parts.shift() || '').toLowerCase(), spec = { kind };
      if (!S2_PROPS.includes(kind)) warn(`accessoire inconnu « ${kind} » (essaie : ${S2_PROPS.join(', ')}).`);
      for (const p of parts) { const w = p.split(/\s+/); if (/^colou?r$|^couleur$/i.test(w[0])) spec.color = w[1]; else if (w[0].toLowerCase() === 'size') spec.size = num(w[1], 1); }
      film.props[name] = spec; continue;
    }
    if ((m = /^\[\s*(curtain|title|card|plan|end)\b([^\]]*)\]\s*(.*)$/i.exec(line))) {
      closePlan();
      const type = m[1].toLowerCase(), toks = m[2].trim().split(/\s+/).filter(Boolean), text = m[3].trim();
      let dur = null; const rest = [];
      for (const t of toks) { if (/^\d+(\.\d+)?s?$/.test(t) && dur == null) dur = num(t); else rest.push(t.toLowerCase()); }
      cur = { type, dur: dur ?? ({ curtain: 1.8, title: 3, card: 2.4, plan: 5, end: 4 })[type], acts: [], hits: [], iris: [], music: [], mood: null, cam: { mode: 'fixed' } };
      if (type === 'plan') { cur.set = rest[0] || 'shop'; if (!S2_SETS.includes(cur.set)) { warn(`decor inconnu « ${cur.set} » (essaie : ${S2_SETS.join(', ')}). « shop » utilise.`); cur.set = 'shop'; } }
      if (type === 'card') { cur.kind = rest[0] || 'narration'; if (!S2_CARDS.includes(cur.kind)) { warn(`type d'intertitre inconnu « ${cur.kind} » (essaie : ${S2_CARDS.join(', ')}).`); cur.kind = 'narration'; } }
      if (type === 'title') cur.kind = 'title';
      if (type === 'end') cur.kind = 'end';
      if (cur.kind) { cur.lines = text.split('|').map((x) => x.trim()).filter(Boolean); if (!cur.lines.length && type !== 'end') warn('intertitre sans texte (ecris-le apres le crochet, lignes separees par |).'); if (type === 'end' && !cur.lines.length) cur.lines = ['The End']; }
      continue;
    }
    if (!cur) { warn(`ligne ignoree (avant le premier plan) : ${line.slice(0, 50)}`); continue; }
    if (cur.type !== 'plan' && cur.type !== 'curtain') { warn('une ligne de plan apres un intertitre est ignoree : ecris-la sous un [plan ...].'); continue; }
    // ---- lignes d'un plan ----
    let t = 0, body = line;
    if ((m = /^@\s*(\d+(?:[.,]\d+)?)\s+(.*)$/.exec(line))) { t = num(m[1]); body = m[2].trim(); if (t > cur.dur + 0.01) warn(`instant ${t} s apres la fin du plan (${cur.dur} s).`); }
    const w = body.split(/\s+/), first = w[0].toLowerCase();
    if (first === 'mood') { const mo = (w[1] || '').toLowerCase(); if (!S2_MOODS[mo]) warn(`ambiance inconnue « ${mo} » (essaie : ${Object.keys(S2_MOODS).join(', ')}).`); else cur.mood = mo; continue; }
    if (first === 'age') { cur.age = num(w[1], 0.5); continue; }
    if (first === 'clockhold') { cur.clockHold = [num(w[1], 0), num(w[2], 999)]; continue; }   // l'horloge de la tour s'arrete de A a B (secondes du plan)
    if (first === 'fps') { cur.fps = num(w[1], 16); continue; }
    if (first === 'music') {
      const nm = (w[1] || '').toLowerCase();
      if (!(nm in S2_MUSIC)) { warn(`musique inconnue « ${w[1]} » (essaie : ${Object.keys(S2_MUSIC).join(', ')}).`); continue; }
      const bpm = num(w[2], null);
      cur.music.push({ t, name: nm, bpm: bpm || S2_MUSIC[nm], organ: w.slice(2).some((x) => /organ/i.test(x)) }); continue;
    }
    if (first === 'cam') {
      const mode = (w[1] || '').toLowerCase();
      if (mode === 'push') { const z0 = num(w[2], 1), z1 = num(w[3], 1.3); const on = w.slice(4).join(' ').replace(/^on\s+/i, ''); cur.cam = { mode: 'fixed', z0, z1, on: on || null }; }
      else if (mode === 'track') cur.cam = { mode: 'track', who: (w[2] || '').toUpperCase(), z0: 1, z1: 1 };
      else if (mode === 'fixed') cur.cam = { mode: 'fixed' };
      else warn(`camera inconnue « ${mode} » (essaie : fixed, push, track).`);
      continue;
    }
    if (first === 'hit') { const nm = (w[1] || '').toLowerCase().replace('-', '_'); if (!S2_HITS.includes(nm)) warn(`coup inconnu « ${w[1]} » (essaie : ${S2_HITS.join(', ')}).`); else cur.hits.push({ t, name: nm, dur: num(w[2], 1) }); continue; }
    if (first === 'iris') {
      const mode = (w[1] || '').toLowerCase(), rest = w.slice(2).join(' '), ov = /over\s+([\d.]+)/i.exec(rest), on = /on\s+([A-Za-z_]\w*|[\d.]+\s*,\s*[\d.]+)/i.exec(rest), rr = /^([\d.]+)/.exec(rest);
      if (!['open', 'close', 'to'].includes(mode)) { warn('iris : open | close | to <rayon 0-1>, avec « on NOM » et « over secondes ».'); continue; }
      cur.iris.push({ t, mode, over: ov ? num(ov[1]) : 1, on: on ? on[1].replace(/\s+/g, '') : null, r: mode === 'to' && rr ? num(rr[1]) : null }); continue;
    }
    const who = w[0].toUpperCase();
    if (isActor(who) || isProp(who)) {
      const verb = (w[1] || '').toLowerCase(), args = w.slice(2);
      if (!verb) { warn(`« ${w[0]} » sans action.`); continue; }
      if (isActor(who)) {
        if (verb === 'pose' && !S2_POSES.includes((args[0] || '').toLowerCase())) { warn(`pose inconnue « ${args[0]} » (essaie : ${S2_POSES.join(', ')}).`); continue; }
        if (verb === 'expr' && !S2_EXPR.includes((args[0] || '').toLowerCase())) { warn(`expression inconnue « ${args[0]} » (essaie : ${S2_EXPR.join(', ')}).`); continue; }
        if (!['at', 'face', 'walk', 'run', 'stop', 'pose', 'expr', 'look', 'wink', 'doubletake', 'jump', 'hold', 'tremble'].includes(verb)) { warn(`action inconnue « ${verb} » pour ${who}.`); continue; }
      } else if (!['at', 'held', 'drop', 'move', 'roll', 'give', 'wobble', 'spin', 'hide', 'show', 'ring', 'fall'].includes(verb)) { warn(`action inconnue « ${verb} » pour l'accessoire ${who}.`); continue; }
      cur.acts.push({ t, who, verb, args: args.join(' ') }); continue;
    }
    warn(`ligne non comprise : « ${line.slice(0, 60)} » (personnages : ${castNames().join(', ') || 'aucun'} ; accessoires : ${propNames().join(', ') || 'aucun'}).`);
  }
  closePlan();
  if (!film.plans.length) throw new Error('Aucun plan trouve. Ecris au moins « [plan shop 5] » avec des actions « @0.5 NOM action ».');
  if (film.plans[0].type !== 'curtain') film.plans.unshift({ type: 'curtain', dur: 1.8, acts: [], hits: [], iris: [], music: [], cam: { mode: 'fixed' } });
  if (film.plans[film.plans.length - 1].type !== 'end') film.plans.push({ type: 'end', kind: 'end', dur: 4, lines: ['The End'], acts: [], hits: [], iris: [], music: [] });
  for (const p of film.plans) for (const a of p.acts) a.args = a.args;   // les arguments restent du texte : le moteur les lit (voir silent2/scene.js)
  // temps absolus
  let t0 = 0;
  for (const p of film.plans) { p.t0 = +t0.toFixed(3); t0 += p.dur; p.t1 = +t0.toFixed(3); }
  film.duration = +t0.toFixed(3);
  // sections musicales (nom, tempo, instrument) a partir des lignes « music »
  const secs = [];
  for (const p of film.plans) for (const mu of p.music) secs.push({ t0: +(p.t0 + mu.t).toFixed(3), name: mu.name, bpm: mu.bpm, organ: mu.organ });
  secs.sort((a, b) => a.t0 - b.t0);
  secs.forEach((s, i) => { s.t1 = i + 1 < secs.length ? secs[i + 1].t0 : film.duration - 0.2; });
  film.music = secs;
  film.hits = film.plans.flatMap((p) => p.hits.map((h) => ({ t: +(p.t0 + h.t).toFixed(3), name: h.name, dur: h.dur })));
  // sous-titres : les intertitres
  film.srt = film.plans.filter((p) => p.lines && p.type !== 'curtain').map((p) => ({ s: p.t0 + 0.2, e: p.t1 - (p.type === 'end' ? 1.4 : 0.1), text: p.lines.join('\n'), kind: p.kind }));
  const tcWarn = []; for (const p of film.plans) if (p.cam?.who && !film.cast[p.cam.who]) tcWarn.push(`camera track : « ${p.cam.who} » n'est pas dans la distribution.`);
  warnings.push(...tcWarn);
  const sb = { title: film.title, cover: film.cover || film.title, style: 'silent2', fps: 24, format: film.format, coverStart: false, duration: film.duration, cast: {}, lines: [], captions: [], film,
    shots: film.plans.map((p) => ({ start: p.t0, end: p.t1, scene: p.type === 'plan' ? p.set : p.type, plan: p, bg: p.set })) };
  return { sb, warnings };
}

const pad = (n, k = 2) => String(n).padStart(k, '0');
const ts = (x) => { const ms = Math.round(x * 1000); return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`; };
export const srtOf = (film) => film.srt.map((c, i) => `${i + 1}\n${ts(c.s)} --> ${ts(Math.max(c.s + 0.5, c.e))}\n${c.text}\n`).join('\n');

// partition + bruit de projecteur : tools/silent2_score.py (PC, 0 token), puis normalisation -14 LUFS en AAC
export function makeScore(dir, film, root) {
  const spec = { duration: film.duration, sections: film.music, hits: film.hits, plans: film.plans.map((p) => ({ type: p.type, t0: p.t0, t1: p.t1 })), seed: [...film.title].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) };
  const jf = path.join(dir, 'score_spec.json'), wav = path.join(dir, 'score.wav');
  fs.writeFileSync(jf, JSON.stringify(spec));
  return new Promise((resolve, reject) => {
    const p = spawn('python', ['-I', path.join(root, 'tools', 'silent2_score.py'), jf, wav, path.join(root, '..', 'sounds', 'instruments')], { windowsHide: true });
    let err = '', out = ''; p.stderr.on('data', (d) => (err += d)); p.stdout.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', (c) => {
      if (c !== 0) return reject(new Error('partition : ' + err.slice(-500)));
      const f = spawn('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '192k', path.join(dir, 'audio.m4a')], { windowsHide: true });
      let e2 = ''; f.stderr.on('data', (d) => (e2 += d));
      f.on('close', (c2) => (c2 === 0 ? resolve(out.trim()) : reject(new Error('ffmpeg : ' + e2.slice(-300)))));
    });
  });
}

export async function buildSilent2(script, OUT, root, log = () => {}) {
  const t0 = Date.now();
  const { sb, warnings } = parseSilent2(script);
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(2, 14), id = `${slug(sb.title)}-${stamp}`, dir = path.join(OUT, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'script.txt'), script);
  log('Partition de piano...');
  let note = '';
  try { note = await makeScore(dir, sb.film, root); } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
  sb.id = id;
  fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(sb, null, 1));
  fs.writeFileSync(path.join(dir, 'sous-titres.srt'), srtOf(sb.film));
  const secs = +((Date.now() - t0) / 1000).toFixed(1);
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ id, title: sb.title, style: 'silent2', created: Date.now(), duration: sb.duration, lines: 0, shots: sb.shots.length, script_by: 'toi',
    voice: { by: 'aucune voix : partition de piano generee sur le PC (0 token)', seconds: secs, lines: 0, cached: 0, fallback: 0 }, build_seconds: secs, renders: [], score: note }, null, 1));
  return { id, duration: sb.duration, warnings, lines: 0, shots: sb.shots.length };
}
