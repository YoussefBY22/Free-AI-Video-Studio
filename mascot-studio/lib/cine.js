// Style « cine » : lecture du script (plans decrits en mots : decor, camera, mouvement, jeu des acteurs, evenements),
// minutage, bande-son de film (tools/cine_score.py) et storyboard pour le moteur public/cine.js. 0 token.
// Format : .claude/skills/mascotte/SKILL.md, section « Style cine ».
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const isCine = (script) => /^\s*#\s*style\s*:\s*(cine|cin[ée]ma\s*3d|film\s*3d)\b/im.test(script);

export const CINE_SIZES = ['extreme-wide', 'wide', 'full', 'medium', 'close', 'extreme-close'];
export const CINE_ANGLES = ['front', 'back', 'left', 'right', '3q-left', '3q-right', '3q-back-left', '3q-back-right'];
export const CINE_VERTS = ['eye', 'low', 'high', 'top'];
export const CINE_MOVES = ['push', 'pull', 'orbit', 'arc', 'crane-up', 'crane-down', 'tilt-up', 'tilt-down', 'reveal', 'pan-left', 'pan-right', 'track', 'follow', 'dolly-zoom', 'crash-zoom', 'lock', 'drift', 'static'];
export const CINE_VERBS = ['at', 'face', 'turn', 'walk', 'run', 'shuffle', 'look', 'pose', 'emo', 'gear', 'fall', 'getup', 'sit', 'stand', 'hide', 'show'];
export const CINE_EVENTS = ['heli', 'collapse', 'siren', 'doorbang', 'doorbreak', 'glass'];
export const CINE_MOODS = ['calm', 'melancholy', 'tension', 'dread', 'action', 'wonder', 'silence'];
export const CINE_HITS = ['impact', 'boom', 'riser', 'stinger', 'whoosh', 'heartbeat', 'braam', 'reverse'];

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
    } else if (k === 'voice') film.voice = v;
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
        if (['apartment', 'street', 'hall', 'roof', 'set'].includes(k)) cur.set = k === 'set' ? ws[0] : k;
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
        else warn(`mot de plan inconnu « ${w0} » (essaie : apartment, street, hall, city, time, cam, move, dur, music, title, rec, fade-in, fade-out, black, shake, notif, badge).`);
      }
      continue;
    }
    if (!cur) { warn('ligne avant le premier plan [ ... ] : ignoree.'); continue; }
    let at = null;
    if ((m = /^@\s*(-?[\d.,]+)\s+(.*)$/.exec(line))) { at = num(m[1], 0); }
    const body = m ? m[2] : line;
    let d;
    if ((d = /^([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/.exec(body)) && film.cast[d[1].toUpperCase()]) {   // replique
      const tags = (d[2] || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
      const EMOS = ['neutral', 'happy', 'tired', 'surprised', 'angry', 'thinking', 'sad'];
      cur.lines.push({ speaker: d[1].toUpperCase(), text: d[3].trim(), at, emotion: tags.find((x) => EMOS.includes(x)) || 'neutral', gesture: tags.find((x) => !EMOS.includes(x)) || null });
      continue;
    }
    const w = body.split(/\s+/);
    const W0 = w[0].toUpperCase(), w0 = w[0].toLowerCase();
    if (film.cast[W0]) {
      const verb = (w[1] || '').toLowerCase();
      if (!CINE_VERBS.includes(verb)) { warn(`action inconnue « ${w[1]} » pour ${W0} (choix : ${CINE_VERBS.join(', ')}).`); continue; }
      let args = w.slice(2).filter((x) => x !== 'to' && x !== 'a' && x !== 'vers');
      const act = { who: W0, verb, at: at ?? 0, args };
      const vi = args.indexOf('via'); if (vi >= 0) { act.via = args.slice(vi + 1).join(' ').split(/[,\s]+/).filter(Boolean); act.args = args.slice(0, vi); }
      const sp = args.indexOf('speed'); if (sp >= 0) { act.speed = num(args[sp + 1], 1); act.args = act.args.filter((x, j) => j !== sp && j !== sp + 1); }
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
      const L = { speaker: l.speaker, text: l.text, start: +s.toFixed(3), end: +(s + dur).toFixed(3), emotion: l.emotion, gesture: l.gesture, shot: i, words: words.map((x, j) => ({ w: x, s: +(s + j * per).toFixed(3), e: +(s + (j + 1) * per).toFixed(3) })) };
      lines.push(L); cursor = L.end + 0.25; lastEnd = Math.max(lastEnd, L.end);
    }
    const lastAct = Math.max(0, ...p.acts.map((a) => a.at), ...p.events.map((e) => e.at + (e.name === 'heli' ? (e.impact ?? 4) + 1.2 : 1)), ...p.hits.map((h) => h.at), ...p.sfx.map((s) => s.at));
    const end = Math.max(start + (p.dur || 0), lastEnd + 0.55, start + lastAct + 0.8, start + 1.2);
    shots.push({ start: +start.toFixed(3), end: +end.toFixed(3) });
    for (const a of p.acts) film.acts.push({ ...a, t: +(start + a.at).toFixed(3) });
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

// bruitages automatiques des evenements du monde
function autoSfx(film) {
  const out = [];
  for (const e of film.events) {
    if (e.name === 'siren') out.push({ t: e.t0, name: 'apoc-siren', gain: 0.55 });
    if (e.name === 'heli') { out.push({ t: e.at - 4, name: 'apoc-heli', gain: 0.75 }); out.push({ t: e.at, name: 'apoc-boom', gain: 1 }); film.hits.push({ t: e.at, kind: 'impact' }, { t: e.at, kind: 'riser' }); }
    if (e.name === 'collapse') out.push({ t: e.t0, name: 'apoc-boom', gain: 0.6 });
    if (e.name === 'doorbang') for (const d of [0, 0.75, 1.35]) out.push({ t: e.t0 + d, name: 'coup-impact-wood-heavy', gain: 0.95 });
    if (e.name === 'doorbreak') { out.push({ t: e.at, name: 'coup-impact-plank-medium', gain: 1 }, { t: e.at + 0.05, name: 'coup-impact-wood-heavy', gain: 1 }); film.hits.push({ t: e.at, kind: 'stinger' }); }
    if (e.name === 'glass') out.push({ t: e.t0, name: 'coup-impact-glass-heavy', gain: 0.7 });
  }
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

export function makeCineScore(dir, film, root) {
  const sfx = [...autoSfx(film), ...film.sfx].map((s) => ({ t: s.t, file: findSfx(root, s.name), gain: s.gain ?? 0.8, name: s.name }));
  const missing = sfx.filter((s) => !s.file).map((s) => s.name);
  const spec = { duration: film.duration, seed: [...film.title].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), cues: film.cues, hits: film.hits, sfx: sfx.filter((s) => s.file), voices: film.voices || [] };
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

export async function buildCine(script, OUT, root, log = () => {}) {
  const t0 = Date.now();
  const { film, warnings } = parseCine(script);
  const { lines, shots } = timeCine(film);
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(2, 14), id = `${slug(film.title)}-${stamp}`, dir = path.join(OUT, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'script.txt'), script);
  log('Bande-son de film...');
  let missing = [];
  try { missing = await makeCineScore(dir, film, root); } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
  if (missing.length) warnings.push(`Bruitages introuvables dans sounds/sfx : ${[...new Set(missing)].join(', ')}.`);
  const evh = JSON.stringify(film.events).length + ':' + film.events.map((e) => e.t0).join(',');
  const sb = {
    id, title: film.title, cover: film.cover || film.title, style: 'cine', fps: 30, duration: film.duration, coverStart: false,
    cast: Object.fromEntries(Object.keys(film.cast).map((n) => [n, { type: 'off' }])), lines, captions: [], film: { ...film, plans: undefined },
    shots: shots.map((s, i) => { const P = film.plans[i]; const present = [...new Set([...P.acts.map((a) => a.who), ...P.lines.map((l) => l.speaker)])]; const walker = P.acts.find((a) => ['walk', 'run', 'shuffle'].includes(a.verb)); return { ...s, scene: P.set, plan: { ...P, acts: undefined, hits: undefined, sfx: undefined, events: undefined, lines: P.lines.map((l) => ({ speaker: l.speaker })), present, walking: walker && !P.cam ? walker.who : null }, overlays: P.overlays, evh }; }),
  };
  fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(sb, null, 1));
  const secs = +((Date.now() - t0) / 1000).toFixed(1);
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ id, title: sb.title, style: 'cine', created: Date.now(), duration: sb.duration, lines: lines.length, shots: shots.length, script_by: 'Claude',
    voice: { by: 'pas encore de voix (sous-titres seuls) ; bande-son de film generee sur le PC (0 token)', seconds: secs, lines: 0, cached: 0, fallback: 0 }, build_seconds: secs, renders: [] }, null, 1));
  return { id, duration: sb.duration, warnings, lines: lines.length, shots: shots.length };
}
