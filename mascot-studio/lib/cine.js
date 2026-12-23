// Style « cine » : lecture du script (plans decrits en mots : decor, camera, mouvement, jeu des acteurs, evenements),
// minutage, bande-son de film (tools/cine_score.py) et storyboard pour le moteur public/cine.js. 0 token.
// Format : .claude/skills/mascotte/SKILL.md, section « Style cine ».
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parseLigne, jouer, recoller, sansBalises, pourEmotion, voixPour, visage, direSimple } from './jeu.js';
import { findVoice, unknownVoiceMessage } from './voices.js';

export const isCine = (script) => /^\s*#\s*style\s*:\s*(cine|cin[ée]ma\s*3d|film\s*3d)\b/im.test(script);

export const CINE_SIZES = ['extreme-wide', 'wide', 'full', 'medium', 'close', 'extreme-close'];
export const CINE_ANGLES = ['front', 'back', 'left', 'right', '3q-left', '3q-right', '3q-back-left', '3q-back-right'];
export const CINE_VERTS = ['eye', 'low', 'high', 'top'];
export const CINE_MOVES = ['push', 'pull', 'orbit', 'arc', 'crane-up', 'crane-down', 'tilt-up', 'tilt-down', 'reveal', 'pan-left', 'pan-right', 'track', 'follow', 'dolly-zoom', 'crash-zoom', 'lock', 'drift', 'static'];
export const CINE_VERBS = ['at', 'face', 'turn', 'walk', 'run', 'shuffle', 'look', 'pose', 'emo', 'gear', 'fall', 'getup', 'sit', 'stand', 'hide', 'show'];
export const CINE_EVENTS = ['heli', 'collapse', 'siren', 'doorbang', 'doorbreak', 'glass'];
export const CINE_MOODS = ['calm', 'melancholy', 'tension', 'dread', 'action', 'wonder', 'silence'];
export const CINE_HITS = ['impact', 'boom', 'riser', 'stinger', 'whoosh', 'heartbeat', 'braam', 'reverse', 'knock', 'woodcrash'];

// mots francais (description libre) -> vocabulaire camera
const FR = {
  'plan-general': 'extreme-wide', 'plan-large': 'wide', 'plan-ensemble': 'full', 'plan-pied': 'full', 'plan-moyen': 'medium', 'plan-taille': 'medium', 'gros-plan': 'close', 'tres-gros-plan': 'extreme-close',
  'de-face': 'front', 'de-dos': 'back', 'trois-quarts': '3q-left', 'profil': 'left', 'contre-plongee': 'low', 'plongee': 'high', 'vue-du-dessus': 'top', 'hauteur-yeux': 'eye',
  'travelling-avant': 'push', 'avancer': 'push', 'recul': 'pull', 'reculer': 'pull', 'travelling-arriere': 'pull', 'tourner': 'orbit', 'tour': 'orbit', '360': 'reveal-360', 'grue': 'crane-up', 'descente': 'crane-down',
  'pieds-tete': 'tilt-up', 'panoramique-gauche': 'pan-left', 'panoramique-droite': 'pan-right', 'suivre': 'follow', 'travelling': 'track', 'vertigo': 'dolly-zoom', 'zoom-choc': 'crash-zoom', 'epaule': 'handheld', 'camera-epaule': 'handheld', 'fixe': 'lock',
  'autoportrait': 'selfie', 'vlog': 'selfie',
  'close-up': 'close', 'closeup': 'close', 'medium-shot': 'medium', 'wide-shot': 'wide', 'over-shoulder': 'ots', 'handheld-camera': 'handheld',
};

const num = (x, d = null) => { const v = parseFloat(String(x).replace(',', '.')); return Number.isFinite(v) ? v : d; };
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'film';

function parseCam(words, cast, warn) {
  const cam = { moves: [] };
  const ws = words.map((w) => FR[w.toLowerCase()] || w);
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i], lw = w.toLowerCase(), next = ws[i + 1], nnum = num(next);
    if (CINE_SIZES.includes(lw)) cam.size = lw;
    else if (CINE_ANGLES.includes(lw)) cam.angle = lw;
    else if (CINE_VERTS.includes(lw)) cam.vert = lw;
    else if (lw === 'reveal-360') cam.moves.push({ type: 'reveal', amt: 360 });
    else if (CINE_MOVES.includes(lw)) { const m = { type: lw }; if (nnum != null) { m.amt = nnum; i++; } cam.moves.push(m); }
    else if (lw === 'ots') { cam.ots = [ws[i + 1], ws[i + 2]]; i += 2; }
    else if (lw === 'pov') { cam.pov = ws[++i]; }
    else if (lw === 'selfie') { cam.selfie = String(ws[++i] || '').toUpperCase(); }
    else if (lw === 'strict') { cam.strict = true; }
    else if (lw === 'insert') { cam.insert = ws[++i]; }
    else if (lw === 'on') { cam.on = ws[++i]; }
    else if (lw === 'look') { cam.look = ws[++i]; if (ws[i + 1] === '>') { cam.lookTo = ws[i + 2]; i += 2; } }
    else if (lw === 'fly') { const pts = []; while (i + 1 < ws.length && !['look', 'ease', 'fov', 'handheld', 'dutch', 'focus'].includes(ws[i + 1])) { const x = ws[++i]; if (x !== '>') pts.push(x); } cam.fly = pts; }
    else if (lw === 'dutch') { cam.dutch = nnum ?? 8; if (nnum != null) i++; }
    else if (lw === 'handheld') { cam.handheld = nnum ?? 0.6; if (nnum != null) i++; }
    else if (lw === 'fov') { cam.fov = nnum ?? 42; i++; }
    else if (lw === 'focus') { cam.focus = ws[++i]; }
    else if (lw === 'side') { cam.side = ws[++i]; }
    else if (lw === 'ease') { cam.ease = ws[++i]; }
    else if (cast[w.toUpperCase()]) cam.on = w.toUpperCase();
    else warn(`mot de camera inconnu « ${w} » (tailles : ${CINE_SIZES.join(', ')} ; angles : ${CINE_ANGLES.join(', ')} ; mouvements : ${CINE_MOVES.join(', ')} ; ots A B, pov A, insert ANCRE, fly A > B, look X, dutch, handheld, fov).`);
  }
  for (const k of ['on', 'pov', 'focus']) if (cam[k] && cast[cam[k].toUpperCase()]) cam[k] = cam[k].toUpperCase();
  if (cam.ots) cam.ots = cam.ots.map((n) => (cast[String(n).toUpperCase()] ? String(n).toUpperCase() : n));
  return cam;
}

function parseLook(spec) {
  const look = {}; let color = null;
  for (const kv of spec.split(/\s+/).filter(Boolean)) {
    const [k, v = '1'] = kv.split('=');
    if (k === 'hoodie') color = v;
    else if (/^#[0-9a-f]{6}$/i.test(v)) look[k] = v;
    else look[k] = !/^(0|no|non|false)$/i.test(v);
  }
  return { look, color };
}

export function parseCine(script) {
  const warnings = [];
  const film = { title: 'Sans titre', cast: {}, acts: [], events: [], cues: [], hits: [], sfx: [], plans: [], lead: null };
  let ln = 0, cur = null;
  const warn = (m) => warnings.push(`ligne ${ln} : ${m}`);
  const raw = script.replace(/\r/g, '').split('\n');
  // en-tete d'abord (les noms du cast servent a lire les plans)
  for (const r of raw) {
    const m = /^\s*#\s*([\w-]+)\s*:\s*(.*)$/.exec(r);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'title' || k === 'titre') film.title = v;
    else if (k === 'cover') film.cover = v;
    else if (k === 'cast') {
      const [name, ...rest] = v.split(/\s+/);
      const { look, color } = parseLook(rest.join(' '));
      const N = name.toUpperCase();
      film.cast[N] = { look, color: color || '#4a6fd1', hidden: !!look.hidden };
      if (!film.lead) film.lead = N;
    } else if (k === 'sign' || k === 'enseigne') { film.sign = v.split('/').map((x) => x.trim().toUpperCase()).slice(0, 2); }   // enseigne lumineuse du decor town
    else if (k === 'look' || k === 'rendu') film.look = v.trim().toLowerCase();   // miniature : rendu tilt-shift lumineux et sature (09/12/2026)
    else if (k === 'voice') film.voice = v;
    else if (k === 'voices' || k === 'voix') {
      // « DEX=kokoro-am_eric+jeu » : la voix du personnage, jouee par Chatterbox (lib/jeu.js) ; sans +jeu : la voix telle quelle (direSimple)
      film.voices_cast ||= {};
      for (const pair of v.split(/[\s,]+/)) {
        const [n, vv] = pair.split('='); if (!n || !vv) continue;
        const key = vv.replace(/\+(jeu|expressif|acteur)$/i, '');
        if (!findVoice(key)) throw new Error(unknownVoiceMessage(key));
        film.voices_cast[n.toUpperCase()] = { voice: key, jeu: key !== vv };
      }
    }
  }
  const closePlan = () => { if (cur) film.plans.push(cur); cur = null; };
  for (const r of raw) {
    ln++;
    const line = r.trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) continue;
    let m;
    if ((m = /^\[(.*)\]$/.exec(line))) {
      closePlan();
      const prev = film.plans[film.plans.length - 1];
      cur = { set: prev?.set || 'apartment', city: prev?.city || 'calm', time: prev?.time || 'day', dur: 0, acts: [], lines: [], hits: [], sfx: [], events: [], overlays: [], music: null, ln };
      for (const tok of m[1].split('|').map((x) => x.trim()).filter(Boolean)) {
        const [w0, ...ws] = tok.split(/\s+/), k = w0.toLowerCase(), rest = ws.join(' ');
        if (['apartment', 'street', 'hall', 'roof', 'set', 'town'].includes(k)) cur.set = k === 'set' ? ws[0] : k;
        else if (k === 'clock' || k === 'heure') { const mm = /^(\d{1,2})[:h](\d{2})$/.exec(ws[0] || ''); if (mm) cur.clock = (+mm[1] - 6) * 3600 + +mm[2] * 60; else warn(`heure « ${ws[0]} » : ecris 7:40`); }   // decor town : heure du plan
        else if (k === 'speed' || k === 'vitesse') cur.speed = num(ws[0], 1);   // decor town : time-lapse (1 = temps reel)
        else if (k === 'view' || k === 'vue') { cur.view = (ws[0] || 'oblique').toLowerCase(); const pl = (ws[1] || '').toLowerCase(); if (/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(pl)) cur.place = pl.split(',').map(Number); else if (pl) cur.placeName = pl; }
        else if (k === 'sun' || k === 'soleil') cur.az = num(ws[0], 140);   // azimut du soleil triche par plan
        else if (k === 'city') cur.city = ws[0];
        else if (k === 'time') cur.time = ws[0];
        else if (k === 'cam' || k === 'camera') cur.cam = { ...(cur.cam || { moves: [] }), ...parseCam(ws, film.cast, warn), moves: [...(cur.cam?.moves || []), ...parseCam(ws, film.cast, warn).moves] };
        else if (k === 'move' || k === 'mouvement') { const c = parseCam(ws, film.cast, warn); cur.cam = { ...(cur.cam || {}), moves: [...(cur.cam?.moves || []), ...c.moves] }; for (const x of ['handheld', 'dutch', 'ease', 'look', 'lookTo']) if (c[x] != null) cur.cam[x] = c[x]; }
        else if (k === 'ease') cur.cam = { ...(cur.cam || { moves: [] }), ease: ws[0] };
        else if (k === 'dur') cur.dur = num(ws[0], 0);
        else if (k === 'music') { cur.music = { mood: ws[0], level: num(ws[1], 0.5) }; if (!CINE_MOODS.includes(ws[0])) warn(`musique inconnue « ${ws[0]} » (choix : ${CINE_MOODS.join(', ')}).`); }
        else if (k === 'title') cur.title = rest.replace(/\s*\/\s*/g, '|');
        else if (k === 'rec') cur.rec = true;
        else if (k === 'fade-in') cur.fadeIn = true;
        else if (k === 'fade-out') cur.fadeOut = true;
        else if (k === 'black') cur.black = true;
        else if (k === 'shake') cur.shake = num(ws[0], 0.4);
        else if (k === 'rays') cur.rays = num(ws[0], 0.6);          // rayons de soleil (0 = aucun)
        else if (k === 'cutaway') cur.cutaway = true;               // murs du decor retirables (plan « maison de poupee »)
        else if (k === 'notif' || k === 'badge') cur.overlays.push({ type: k, text: rest });
        else warn(`mot de plan inconnu « ${w0} » (essaie : apartment, street, hall, town, clock, speed, view, sun, city, time, cam, move, dur, music, title, rec, fade-in, fade-out, black, shake, notif, badge).`);
      }
      continue;
    }
    if (!cur) { warn('ligne avant le premier plan [ ... ] : ignoree.'); continue; }
    let at = null;
    if ((m = /^@\s*(-?[\d.,]+)\s+(.*)$/.exec(line))) { at = num(m[1], 0); }
    const body = m ? m[2] : line;
    let d;
    if ((d = /^([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/.exec(body)) && film.cast[d[1].toUpperCase()]) {   // replique
      const tags = (d[2] || '').split(/[,+]/).map((x) => x.trim().toLowerCase()).filter(Boolean);
      const EMOS = ['neutral', 'happy', 'tired', 'surprised', 'angry', 'thinking', 'sad'];
      // voix : toutes les emotions dites (surprised, scared) -> une expression composee ; visage : la plus proche que le moteur sait montrer
      const voix = voixPour(tags), emoTags = tags.filter((x) => voixPour([x]));
      let face = tags.find((x) => EMOS.includes(x)) || (voix && visage(voix)) || 'neutral';
      if (face === 'scared') face = 'surprised'; else if (face === 'smug') face = 'happy'; else if (!EMOS.includes(face)) face = 'neutral';
      cur.lines.push({ speaker: d[1].toUpperCase(), text: sansBalises(d[3].trim()), src: d[3].trim(), at, emotion: face, voix: voix || null, gesture: tags.find((x) => !EMOS.includes(x) && (!emoTags.includes(x) || x === 'scared')) || null });
      continue;
    }
    const w = body.split(/\s+/);
    const W0 = w[0].toUpperCase(), w0 = w[0].toLowerCase();
    if (film.cast[W0]) {
      const verb = (w[1] || '').toLowerCase();
      if (!CINE_VERBS.includes(verb)) { warn(`action inconnue « ${w[1]} » pour ${W0} (choix : ${CINE_VERBS.join(', ')}).`); continue; }
      let args = w.slice(2).filter((x) => x !== 'to' && x !== 'a' && x !== 'vers');
      const act = { who: W0, verb, at: at ?? 0, args };
      // « NOM walk with AUTRE to X » : marche cote a cote (09/12). AUTRE suit le meme trajet, epaule contre epaule.
      { const wi = args.indexOf('with'); if (wi >= 0 && film.cast[(args[wi + 1] || '').toUpperCase()]) { act.with = args[wi + 1].toUpperCase(); args = args.filter((x, j) => j !== wi && j !== wi + 1); act.args = args; } }
      // via : marques ou points « x,z ». Les nombres sont regroupes par deux (avant le 09/12, « via 3.9,0.3 » etait perdu : chaque nombre lu seul)
      const vi = args.indexOf('via'); if (vi >= 0) { const tk = args.slice(vi + 1).join(' ').split(/[,\s]+/).filter(Boolean), out = [];
        for (let j = 0; j < tk.length; j++) { if (!isNaN(+tk[j]) && j + 1 < tk.length && !isNaN(+tk[j + 1])) { out.push(`${tk[j]},${tk[j + 1]}`); j++; } else out.push(tk[j]); }
        act.via = out; act.args = args.slice(0, vi); }
      const sp = args.indexOf('speed'); if (sp >= 0) { act.speed = num(args[sp + 1], 1); act.args = act.args.filter((x, j) => j !== sp && j !== sp + 1); }
      { const st = act.args.indexOf('stop'); if (st >= 0) { act.stop = num(act.args[st + 1], 1.5); act.args = act.args.filter((x, j) => j !== st && j !== st + 1); } }   // s'arreter a N m d'un personnage
      act.args = act.args.map((x) => (film.cast[x.toUpperCase()] ? x.toUpperCase() : x));
      cur.acts.push(act);
    } else if (w0 === 'event') {
      if (!CINE_EVENTS.includes(w[1])) warn(`evenement inconnu « ${w[1]} » (choix : ${CINE_EVENTS.join(', ')}).`);
      const ai = w.indexOf('impact');
      cur.events.push({ name: w[1], at: at ?? 0, impact: ai >= 0 ? num(w[ai + 1], null) : null });
    } else if (w0 === 'hit') { if (!CINE_HITS.includes(w[1])) warn(`coup musical inconnu « ${w[1]} » (choix : ${CINE_HITS.join(', ')}).`); cur.hits.push({ kind: w[1], at: at ?? 0 }); }
    else if (w0 === 'sfx') cur.sfx.push({ name: w[1], at: at ?? 0, gain: num(w[2], 0.8) });
    else warn(`ligne non comprise : « ${line.slice(0, 50)} »`);
  }
  closePlan();
  if (!film.plans.length) throw new Error('Aucun plan [ ... ] dans le script.');
  return { film, warnings };
}

// minutage sans voix : la replique dure le temps de la lire (les vrais vocaux viendront plus tard)
const lineDur = (text) => Math.max(1.3, 0.45 + 0.36 * text.split(/\s+/).filter(Boolean).length);

export function timeCine(film, voiced = {}) {
  let t = 0;
  const lines = [], shots = [];
  film.plans.forEach((p, i) => {
    const start = t;
    let cursor = start + 0.35, lastEnd = start;
    for (const l of p.lines) {
      const s = l.at != null ? start + l.at : cursor;
      const dur = voiced[`${i}:${p.lines.indexOf(l)}`] || lineDur(l.text);
      const words = l.text.split(/\s+/).filter(Boolean), per = (dur - 0.1) / Math.max(1, words.length);
      const L = { speaker: l.speaker, text: l.text, start: +s.toFixed(3), end: +(s + dur).toFixed(3), emotion: l.emotion, ...(l.voix ? { voix: l.voix } : {}), gesture: l.gesture, shot: i, words: words.map((x, j) => ({ w: x, s: +(s + j * per).toFixed(3), e: +(s + (j + 1) * per).toFixed(3) })) };
      lines.push(L); cursor = L.end + 0.25; lastEnd = Math.max(lastEnd, L.end);
    }
    const lastAct = Math.max(0, ...p.acts.map((a) => a.at), ...p.events.map((e) => e.at + (e.name === 'heli' ? (e.impact ?? 4) + 1.2 : 1)), ...p.hits.map((h) => h.at), ...p.sfx.map((s) => s.at));
    const end = Math.max(start + (p.dur || 0), lastEnd + 0.55, start + lastAct + 0.8, start + 1.2);
    shots.push({ start: +start.toFixed(3), end: +end.toFixed(3) });
    for (const a of p.acts) {
      film.acts.push({ ...a, t: +(start + a.at).toFixed(3), ...(a.with ? { side: -1 } : {}) });
      if (a.with) film.acts.push({ ...a, who: a.with, with: a.who, side: 1, t: +(start + a.at).toFixed(3) });   // le partenaire marche a cote
    }
    for (const e of p.events) {
      const t0 = +(start + e.at).toFixed(3), imp = e.name === 'heli' ? t0 + (e.impact ?? 4) : e.name === 'doorbreak' || e.name === 'collapse' ? t0 + 0.05 : null;
      film.events.push({ name: e.name, t0, at: imp, flash: e.name === 'heli' ? imp : null });
    }
    for (const h of p.hits) film.hits.push({ t: +(start + h.at).toFixed(3), kind: h.kind });
    for (const s of p.sfx) film.sfx.push({ t: +(start + s.at).toFixed(3), name: s.name, gain: s.gain });
    if (p.music) film.cues.push({ t0: start, mood: p.music.mood, level: p.music.level });
    t = end;
  });
  film.cues.forEach((c, i) => { c.t1 = film.cues[i + 1]?.t0 ?? t; });
  if (!film.cues.length) film.cues.push({ t0: 0, t1: t, mood: 'calm', level: 0.35 });
  film.duration = +t.toFixed(3);
  return { lines, shots };
}

// Coups dans la porte : MEMES FORMULES que public/cine/world_apt.js (bangAt, bangPower), pour que chaque coup
// entendu tombe sur la secousse vue a l'image. lvl = numero de l'« event doorbang » (la 2e serie frappe plus vite et plus fort).
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const BANG = (lvl) => (lvl >= 2 ? { first: 0.25, per: 0.46, jit: 0.16, s0: 0.85, s1: 0.15 } : { first: 0.5, per: 0.62, jit: 0.28, s0: 0.5, s1: 0.3 });
export function doorKnocks(film) {
  const bangs = film.events.filter((e) => e.name === 'doorbang').sort((a, b) => a.t0 - b.t0), brk = film.events.find((e) => e.name === 'doorbreak');
  const out = [];
  bangs.forEach((e, i) => {
    const lvl = i + 1, B = BANG(lvl), stop = Math.min(bangs[i + 1]?.t0 ?? Infinity, brk ? brk.t0 : Infinity, e.t0 + 20, film.duration) - 0.12;
    for (let k = 0; k < 60; k++) {
      const t = e.t0 + B.first + k * B.per + (hash(k + 7) - 0.5) * B.jit; if (t >= stop) break;
      out.push({ t: +t.toFixed(3), k, lvl, power: Math.min(1, (B.s0 + B.s1 * hash(k * 3.1 + 1)) * (0.75 + 0.25 * Math.min(1, k / 3))) });
    }
  });
  return out;
}

// bruitages automatiques des evenements du monde ; « expect » = sons qui doivent s'entendre (controle apres le mixage)
function autoSfx(film) {
  const out = [], expect = (film.expect = []);
  for (const e of film.events) {
    if (e.name === 'siren') { out.push({ t: e.t0, name: 'apoc-siren', gain: 0.55 }); expect.push({ t: e.t0 + 0.5, what: 'sirene' }); }
    if (e.name === 'heli') { out.push({ t: e.at - 4, name: 'apoc-heli', gain: 0.75 }); out.push({ t: e.at, name: 'apoc-boom', gain: 1 }); film.hits.push({ t: e.at, kind: 'impact' }, { t: e.at, kind: 'riser' }); expect.push({ t: e.at, what: 'crash de l\'helicoptere' }); }
    if (e.name === 'collapse') { out.push({ t: e.t0, name: 'apoc-boom', gain: 0.6 }); expect.push({ t: e.t0, what: 'effondrement' }); }
    if (e.name === 'doorbreak') {
      // la porte cede : fracas synthetise + vrais chocs de bois + eclats et planches qui retombent
      film.hits.push({ t: e.at, kind: 'woodcrash', gain: 1 }, { t: e.at, kind: 'impact', gain: 0.55 }, { t: e.at, kind: 'stinger', gain: 0.7 });
      out.push({ t: e.at, name: 'coup-impact-plank-medium', gain: 1 }, { t: e.at + 0.02, name: 'coup-impact-wood-heavy', gain: 1 }, { t: e.at + 0.03, name: 'coup-impact-punch-heavy', gain: 0.9 }, { t: e.at + 0.04, name: 'porte-sfx100v2-door-03', gain: 0.8 });
      for (const [d, n, g] of [[0.35, 'coup-impact-wood-light', 0.6], [0.5, 'coup-impact-plank-medium', 0.55], [0.72, 'coup-impact-wood-light', 0.5], [0.9, 'coup-impact-wood-heavy', 0.45], [1.15, 'coup-impact-wood-light', 0.35]]) out.push({ t: e.at + d, name: n, gain: g });
      expect.push({ t: e.at, what: 'porte qui cede' });
    }
    if (e.name === 'glass') { out.push({ t: e.t0, name: 'coup-impact-glass-heavy', gain: 0.7 }); expect.push({ t: e.t0, what: 'vitre' }); }
  }
  // porte qu'on force : coups sourds de plus en plus forts, la 2e serie fait trembler le cadre
  for (const c of doorKnocks(film)) {
    // montee nette : 1re serie de ~0,3 a 0,55, 2e serie de ~0,6 a 0,8 (le fracas, lui, est a 1)
    const s = (c.lvl >= 2 ? 0.58 + 0.22 * Math.min(1, c.k / 4) : 0.28 + 0.27 * Math.min(1, c.k / 5)) * (0.85 + 0.15 * c.power);
    film.hits.push({ t: c.t, kind: 'knock', gain: s });
    out.push({ t: c.t, name: 'coup-impact-wood-heavy', gain: 0.9 * s }, { t: c.t + 0.01, name: 'coup-impact-punch-heavy', gain: 0.75 * s });
    if (c.lvl >= 2) out.push({ t: c.t + 0.04, name: 'porte-sfx100v2-door-03', gain: 0.55 * s });
    expect.push({ t: c.t, what: `coup dans la porte (serie ${c.lvl})` });
  }
  const known = ['siren', 'heli', 'collapse', 'doorbang', 'doorbreak', 'glass'];
  film.silentEvents = [...new Set(film.events.filter((e) => !known.includes(e.name)).map((e) => e.name))];
  return out;
}

function findSfx(root, name) {
  const dirs = [path.join(root, '..', 'sounds', 'sfx'), path.join(root, '..', 'sounds')];
  for (const d of dirs) {
    let files = []; try { files = fs.readdirSync(d); } catch { continue; }
    const f = files.find((x) => x.replace(/\.(wav|ogg|mp3)$/i, '') === name) || files.find((x) => x.startsWith(name));
    if (f) return path.join(d, f);
  }
  return null;
}

// Controle du son (0 token) : chaque evenement visible doit s'entendre. Lit score_check.json ecrit par cine_score.py.
export function soundCheck(dir, film) {
  const w = [];
  for (const n of film.silentEvents || []) w.push(`Son manquant : l'evenement « ${n} » n'a aucun bruitage associe (lib/cine.js, autoSfx).`);
  let rep = []; try { rep = JSON.parse(fs.readFileSync(path.join(dir, 'score_check.json'), 'utf8')); } catch { return w; }
  for (const r of rep) {
    if (r.fx_db < -32) w.push(`Son manquant vers ${r.t.toFixed(1)} s : ${r.what} ne s'entend pas (bruitage a ${r.fx_db} dB).`);
    else if (r.fx_db < r.rest_db - 6) w.push(`Son trop faible vers ${r.t.toFixed(1)} s : ${r.what} est couvert par la musique ou la voix (${r.fx_db} dB contre ${r.rest_db} dB).`);
  }
  return w;
}

export function makeCineScore(dir, film, root) {
  const sfx = [...autoSfx(film), ...film.sfx].map((s) => ({ t: s.t, file: findSfx(root, s.name), gain: s.gain ?? 0.8, name: s.name }));
  const missing = sfx.filter((s) => !s.file).map((s) => s.name);
  const spec = { duration: film.duration, seed: [...film.title].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), cues: film.cues, hits: film.hits, sfx: sfx.filter((s) => s.file), voices: film.voices || [], expect: film.expect || [] };
  const jf = path.join(dir, 'score_spec.json'), wav = path.join(dir, 'score.wav');
  fs.writeFileSync(jf, JSON.stringify(spec, null, 1));
  return new Promise((resolve, reject) => {
    const p = spawn('python', ['-I', path.join(root, 'tools', 'cine_score.py'), jf, wav], { windowsHide: true });
    let err = ''; p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (c) => {
      if (c !== 0) return reject(new Error('bande-son : ' + err.slice(-500)));
      const f = spawn('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '192k', path.join(dir, 'audio.m4a')], { windowsHide: true });
      let e2 = ''; f.stderr.on('data', (d) => (e2 += d));
      f.on('close', (c2) => (c2 === 0 ? resolve(missing) : reject(new Error('ffmpeg : ' + e2.slice(-300)))));
    });
  });
}

const probeDur = (f) => new Promise((res) => { const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { windowsHide: true }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', () => res(parseFloat(o) || 0)); });
const runCmd = (cmd, args) => new Promise((res, rej) => { const p = spawn(cmd, args, { windowsHide: true }); let e = ''; p.stderr.on('data', (d) => (e += d)); p.on('close', (c) => (c === 0 ? res() : rej(new Error(e.slice(-200))))); });

export async function buildCine(script, OUT, root, log = () => {}) {
  const t0 = Date.now();
  const { film, warnings } = parseCine(script);
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(2, 14), id = `${slug(film.title)}-${stamp}`, dir = path.join(OUT, id);
  fs.mkdirSync(dir, { recursive: true });
  // voix des personnages (jeu d'acteur, sur le PC) : leur duree fixe le minutage des repliques
  const voiced = {}, vfiles = {}, aligned = {};
  let vsecs = 0, nvoix = 0;
  if (film.voices_cast && !/^(off|non|aucune)$/i.test(film.voice || '')) {
    const t1 = Date.now(), vdir = path.join(dir, 'voix'); fs.mkdirSync(vdir, { recursive: true });
    const todo = [];
    film.plans.forEach((p, i) => p.lines.forEach((l, k) => { const vc = film.voices_cast[l.speaker]; if (vc) todo.push({ key: `${i}:${k}`, l, vc, out: path.join(vdir, `l${todo.length}.wav`) }); }));
    log(`Voix : ${todo.length} réplique(s) jouées par Chatterbox sur ton PC...`);
    const tmp = path.join(dir, '_jeu'); fs.mkdirSync(tmp, { recursive: true });
    try {
      for (const vk of [...new Set(todo.map((x) => x.vc.voice))]) {
        const mine = todo.filter((x) => x.vc.voice === vk && x.vc.jeu), plain = todo.filter((x) => x.vc.voice === vk && !x.vc.jeu);
        if (plain.length) await direSimple(vk, plain.map((x) => ({ text: x.l.src || x.l.text, emotion: x.l.emotion, out: x.out })), tmp);
        for (const x of plain) x.l.text = x.l.text.replace(/\[[^\]]*\]\s*/g, '').replace(/\s+/g, ' ').trim();   // sous-titres sans les balises Voicebox   // voix telle quelle (sans « +jeu »)
        if (!mine.length) continue;
        const parts = mine.map((x) => ({ x, ...parseLigne(x.l.src || x.l.text, x.vc.jeu ? (x.l.voix || pourEmotion(x.l.emotion)) : 'neutre') }));
        for (const pp of parts) warnings.push(...pp.warns);
        const files = await jouer(vk, parts.flatMap((pp) => pp.segs), tmp);
        let n = 0;
        for (const pp of parts) { await recoller(files.slice(n, n + pp.segs.length), pp.x.out); n += pp.segs.length; }
      }
      for (const x of todo) { voiced[x.key] = +(await probeDur(x.out)).toFixed(3); vfiles[x.key] = x.out; }
      // instants des mots (Whisper sur le PC) pour les sous-titres
      const jf = path.join(tmp, 'al.json'), af = path.join(tmp, 'al_out.json');
      fs.writeFileSync(jf, JSON.stringify(todo.map((x) => ({ i: x.key, wav: x.out, text: x.l.text }))));
      try { await runCmd('python', [path.join(root, 'align.py'), '--batch', jf, af, '4']); Object.assign(aligned, JSON.parse(fs.readFileSync(af, 'utf8'))); } catch {}
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    vsecs = (Date.now() - t1) / 1000; nvoix = todo.length;
  }
  const { lines, shots } = timeCine(film, voiced);
  film.voices = [];
  for (const L of lines) {
    const key = `${L.shot}:${lines.filter((x) => x.shot === L.shot).indexOf(L)}`;
    if (!vfiles[key]) continue;
    L.audio = path.relative(dir, vfiles[key]).split(path.sep).join('/');
    film.voices.push({ t: L.start, file: vfiles[key], gain: 1 });
    const w = aligned[key];
    if (w?.length === L.words.length) L.words = w.map((x, j) => ({ w: L.words[j].w, s: +(L.start + x.s).toFixed(3), e: +(L.start + x.e).toFixed(3) }));
  }
  fs.writeFileSync(path.join(dir, 'script.txt'), script);
  log('Bande-son de film...');
  let missing = [];
  try { missing = await makeCineScore(dir, film, root); } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
  if (missing.length) warnings.push(`Bruitages introuvables dans sounds/sfx : ${[...new Set(missing)].join(', ')}.`);
  warnings.push(...soundCheck(dir, film));
  const evh = JSON.stringify(film.events).length + ':' + film.events.map((e) => e.t0).join(',');
  const sb = {
    id, title: film.title, cover: film.cover || film.title, style: 'cine', fps: 30, duration: film.duration, coverStart: false,
    cast: Object.fromEntries(Object.keys(film.cast).map((n) => [n, { type: 'off' }])), lines, captions: [], film: { ...film, plans: undefined },
    shots: shots.map((s, i) => { const P = film.plans[i]; const present = [...new Set([...P.acts.map((a) => a.who), ...P.lines.map((l) => l.speaker)])]; const walker = P.acts.find((a) => ['walk', 'run', 'shuffle'].includes(a.verb)); return { ...s, scene: P.set, plan: { ...P, acts: undefined, hits: undefined, sfx: undefined, events: undefined, lines: P.lines.map((l) => ({ speaker: l.speaker })), present, walking: walker && !P.cam ? walker.who : null }, overlays: P.overlays, evh }; }),
  };
  fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(sb, null, 1));
  const secs = +((Date.now() - t0) / 1000).toFixed(1);
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ id, title: sb.title, style: 'cine', created: Date.now(), duration: sb.duration, lines: lines.length, shots: shots.length, script_by: 'Claude',
    voice: { by: nvoix ? `jeu d'acteur Chatterbox sur le PC (0 token) ; bande-son de film generee sur le PC` : 'pas encore de voix (sous-titres seuls) ; bande-son de film generee sur le PC (0 token)', seconds: +vsecs.toFixed(1), lines: nvoix, cached: 0, fallback: 0 }, build_seconds: secs, renders: [] }, null, 1));
  return { id, duration: sb.duration, warnings, lines: lines.length, shots: shots.length };
}
