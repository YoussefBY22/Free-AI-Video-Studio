// Script balise -> plan de tournage (sans les temps, ajoutes plus tard par pipeline.js)
import { findVoice, unknownVoiceMessage } from './voices.js';
import { isS2, parseSilent2 } from './silent2.js';
import { isCine, parseCine, timeCine } from './cine.js';
import { voixPour, visage } from './jeu.js';
import { loadBrand, listBrands } from './brand.js';

export const DECORS = ['office-night', 'office-day', 'studio', 'apartment'];
export const WINDOW_MODES = ['calm', 'smoke', 'chaos', 'doom'];
const ZOMBIE_LOOK = { skin: '#8fae8a', hair: '#a8a8a0', glasses: true, headphones: false, zombie: true, robe: true };   // look par defaut d'un personnage de porte (door-open)
export const SHOTS = ['wide', 'medium', 'close', 'side', 'buddy'];
export const EMOTIONS = ['neutral', 'happy', 'tired', 'surprised', 'angry', 'thinking', 'sad', 'scared', 'smug'];
export const STICK_SCENES = ['stand', 'walk', 'grind', 'boss', 'gap', 'desk', 'clock', 'ladder', 'idea', 'crowd', 'chains', 'cheer', 'fight', 'headline', 'countdown', 'talk', 'argue', 'hug', 'walkaway', 'phone', 'redflag', 'wall', 'puppet', 'office', 'world', 'outro'];
export const STICK_VARIANTS = ['paper', 'tv', 'dark', 'meme', 'pro'];
const STICK_VOICES = ['andrew', 'aria', 'brian', 'ana'];
export const MOTION_SCENES = ['big', 'stat', 'bars', 'versus', 'list', 'icons', 'flow', 'cycle', 'phone', 'quote', 'grow', 'ring', 'image', 'carousel', 'mix', 'verse'];
export const BOARD_SCENES = ['write', 'draw', 'steps', 'versus', 'formula', 'chart'];
export const TOON_SCENES = ['talk', 'walk', 'run', 'jump', 'think', 'shock', 'sleep', 'two', 'money', 'card'];
export const TOON_BACKS = ['room', 'street', 'office', 'night', 'stage', 'park'];
const TOON_VOICES = ['andrew', 'ana', 'brian', 'aria'];
export const STORY_SCENES = ['title', 'date', 'number', 'portrait', 'map', 'timeline', 'scene', 'quote', 'image'];
export const SILENT_SCENES = ['alone', 'walk', 'run', 'chase', 'meet', 'point', 'fall', 'dance', 'sit', 'cheer', 'think', 'carry', 'card', 'shout', 'tender', 'title'];
export const SILENT_BACKS = ['street', 'room', 'park', 'factory', 'station', 'hill'];
export const DIORAMA_SCENES = ['title', 'bank', 'office', 'home', 'street', 'shop', 'cafe', 'vault', 'rain', 'end'];
export const CINEMA_SETS = ['street', 'room', 'desert'];
export const CINEMA_CAMS = ['orbit', 'push', 'wide', 'close', 'low', 'track'];
export const CINEMA_ACTS = ['idle', 'walk', 'run', 'wave', 'punch', 'jump', 'dance', 'yes', 'no', 'death', 'sit', 'stand', 'thumbsup', 'laugh'];
export const CINEMA_EXPR = ['neutral', 'angry', 'surprised', 'sad'];
const CINEMA_VOICES = ['kokoro-am_adam', 'kokoro-af_bella', 'kokoro-am_michael', 'kokoro-af_nicole'];
export const PIXEL_SCENES = ['title', 'road', 'town', 'battle', 'shop', 'chest', 'levelup', 'quest', 'map', 'castle', 'cave', 'win', 'gameover'];
export const GESTURES = ['typing', 'nod', 'cheer', 'wave', 'lean', 'shrug', 'fall'];
const LOUD = 'loud';   // balise de replique : voix jouee plus fort (cri)
export const OVERLAYS = ['badge', 'title', 'counter', 'notif', 'chart', 'checklist', 'checklist-silent'];

export const VOICES = {
  andrew: 'en-US-AndrewNeural',
  brian: 'en-US-BrianNeural',
  guy: 'en-US-GuyNeural',
  chris: 'en-US-ChristopherNeural',
  ryan: 'en-GB-RyanNeural',
  aria: 'en-US-AriaNeural',
  jenny: 'en-US-JennyNeural',
  emma: 'en-US-EmmaNeural',
  ana: 'en-US-AnaNeural',
  eric: 'en-US-EricNeural',
  roger: 'en-US-RogerNeural',
  steffan: 'en-US-SteffanNeural',
  ava: 'en-US-AvaNeural',
  michelle: 'en-US-MichelleNeural',
  sonia: 'en-GB-SoniaNeural',
  thomas: 'en-GB-ThomasNeural',
  william: 'en-AU-WilliamMultilingualNeural',
  natasha: 'en-AU-NatashaNeural',
  moi: 'clone',   // ta voix clonee (Chatterbox, sur le PC) a partir de voice/moi.wav
};

const BUDDY_NAMES = ['BOT', 'BUDDY', 'ROBOT', 'AI', 'CLAUDE', 'BLOCK'];
const HUMAN_COLORS = ['#2f9e8f', '#f2c230', '#3b6fe0', '#d9534f'];

function num(s) {
  const m = String(s).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  let v = parseFloat(m[0]);
  const rest = String(s).slice(String(s).indexOf(m[0]) + m[0].length).trim().toLowerCase();
  if (rest.startsWith('k')) v *= 1e3;
  if (rest.startsWith('m')) v *= 1e6;
  return v;
}

// "screen ..." (scene 2D derriere MAX) et "monitor ..." (scene 2D sur l'ecran du PC) : le texte est une scene motion (defaut) ou "stick <scene>"
function parseScreen(kind, rest, warnings) {
  let engine = 'motion';
  const m = /^(stick|motion)(?:\s+|$)/i.exec(rest);
  if (m) { engine = m[1].toLowerCase(); rest = rest.slice(m[0].length); }
  const scene = (rest.split(/\s+/)[0] || '').toLowerCase();
  const list = engine === 'stick' ? STICK_SCENES : MOTION_SCENES;
  if (!scene) { warnings.push(`"${kind}" sans scene : ecris par exemple "${kind} stat $4,000; every month" ou "${kind} stick grind".`); return null; }
  if (!list.includes(scene)) { warnings.push(`"${kind} ${rest}" : scene "${scene}" inconnue en ${engine}. Scenes ${engine} : ${list.join(', ')}.`); return null; }
  return { mode: kind === 'monitor' ? 'monitor' : 'back', engine, scene, arg: rest.slice(scene.length).trim() };
}

function parseOverlay(token, warnings) {
  const m = token.match(/^([\w-]+)\s*(.*)$/s);
  const type = m[1].toLowerCase();
  const arg = m[2].trim();
  if (type === 'badge' || type === 'title' || type === 'notif') {
    if (!arg) { warnings.push(`"${type}" sans texte : ignore.`); return null; }
    return { type, text: arg };
  }
  if (type === 'chart') return { type, text: arg };
  if (type === 'checklist' || type === 'checklist-silent') {
    const items = arg.split(';').map((s) => s.trim()).filter(Boolean);
    if (!items.length) { warnings.push('"checklist" sans elements (separes par ;) : ignore.'); return null; }
    return { type: 'checklist', items: items.slice(0, 5), read: type === 'checklist' };
  }
  if (type === 'counter') {
    const parts = arg.split(/->|=>|\bto\b/);
    const to = num(parts[parts.length - 1]);
    const from = parts.length > 1 ? num(parts[0]) : 0;
    if (to === null) { warnings.push(`"counter" illisible ("${arg}") : ecris par exemple "counter $0 -> $100,000".`); return null; }
    const last = parts[parts.length - 1].trim();
    const prefix = /^[^\d-]*/.exec(last)[0].trim();
    const suffix = last.replace(/^[^\d-]*-?[\d,.]+\s*[kKmM]?/, '').trim();
    return { type, from: from ?? 0, to, prefix, suffix };
  }
  return null;
}

export function parse(script) {
  if (isS2(script)) return parseSilent2(script);   // film muet 2 : format propre, sans voix
  if (isCine(script)) { const { film, warnings } = parseCine(script); const { lines, shots } = timeCine(film); return { sb: { title: film.title, style: 'cine', fps: 30, cast: {}, lines, shots, duration: film.duration }, warnings }; }   // style cine
  const warnings = [];
  const sb = { title: 'Sans titre', fps: 30, cast: {}, shots: [], lines: [] };
  const voiceOverride = {}, jeuOverride = {};
  let humans = 0;
  let last = null, pendingPause = 0;

  const ensureCast = (name) => {
    if (name === 'NARRATOR' || sb.cast[name]) return;
    if (sb.style === 'toon' || sb.style === 'silent') { sb.cast[name] = { type: 'off', voice: TOON_VOICES[Object.keys(sb.cast).length % TOON_VOICES.length] }; return; }
    if (sb.style === 'stick') { sb.cast[name] = { type: 'off', voice: STICK_VOICES[Object.keys(sb.cast).length % STICK_VOICES.length] }; return; }
    if (sb.style === 'motion' || sb.style === 'board' || sb.style === 'story' || sb.style === 'pixel') { sb.cast[name] = { type: 'off', voice: 'andrew' }; return; }
    if (sb.style === 'cinema') { sb.cast[name] = { type: 'off', voice: CINEMA_VOICES[Object.keys(sb.cast).length % CINEMA_VOICES.length] }; return; }
    if (sb.style === 'diorama') { sb.cast[name] = { type: 'off', voice: STICK_VOICES[Object.keys(sb.cast).length % STICK_VOICES.length] }; return; }
    if (BUDDY_NAMES.includes(name)) {
      if (Object.values(sb.cast).some((c) => c.type === 'buddy')) {
        warnings.push(`${name} : un seul compagnon a l'ecran en v1, il parlera en voix off.`);
        sb.cast[name] = { type: 'off', voice: 'ana' };
      } else sb.cast[name] = { type: 'buddy', color: '#f0895a', voice: 'ana' };
    } else if (humans === 0) {
      sb.cast[name] = { type: 'human', color: HUMAN_COLORS[0], voice: 'andrew' };
      humans++;
    } else if (sb.style === 'blocks' || !sb.style) {   // 2e humain : visible seulement quand une balise "door-open NOM" l'appelle (le moteur n'affiche qu'un humain central + celui de la porte)
      sb.cast[name] = { type: 'human', door: true, color: '#6b3f94', voice: 'brian' };
    } else {
      warnings.push(`${name} : un seul personnage humain a l'ecran en v1, il parlera en voix off.`);
      sb.cast[name] = { type: 'off', voice: 'brian' };
    }
  };
  const newShot = (decor, shot, overlays) => {
    const prev = sb.shots[sb.shots.length - 1];
    sb.shots.push({ decor: decor || prev?.decor || 'office-night', shot: shot || 'medium', overlays: overlays || [] });
  };

  for (const raw of script.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) { last = null; continue; }

    if (line.startsWith('#')) {
      const m = line.slice(1).match(/^\s*([\w-]+)\s*:\s*(.*)$/);
      if (!m) continue;
      const key = m[1].toLowerCase();
      if (key === 'title' || key === 'titre') sb.title = m[2].trim() || sb.title;
      else if (key === 'style') { const vm = /stick\s+([a-z]+)/i.exec(m[2]); sb.variant = null; if (vm && !/^colou?r$|^couleur$/i.test(vm[1])) { if (STICK_VARIANTS.includes(vm[1].toLowerCase())) sb.variant = vm[1].toLowerCase(); else warnings.push(`Variante stickman inconnue "${vm[1]}" : choisis ${STICK_VARIANTS.join(', ')} (ex. "# style: stick paper"). Le stickman de base est utilise.`); } if (/colou?r|couleur/i.test(m[2])) sb.look = 'color'; sb.style = /stick/i.test(m[2]) ? 'stick' : /motion/i.test(m[2]) ? 'motion' : /board|tableau/i.test(m[2]) ? 'board' : /toon|cartoon/i.test(m[2]) ? 'toon' : /story|histo/i.test(m[2]) ? 'story' : /silent|muet/i.test(m[2]) ? 'silent' : /pixel|rpg/i.test(m[2]) ? 'pixel' : /diorama/i.test(m[2]) ? 'diorama' : /cinema/i.test(m[2]) ? 'cinema' : 'blocks'; }
      else if (key === 'channel' || key === 'chaine') {   // # channel: money  -> reglage de la chaine (channels/<slug>.json), style stick pro, outro logo + Subscribe
        const b = loadBrand(m[2]);
        if (!b) warnings.push(`Chaine inconnue "${m[2].trim()}" : ajoute channels/<nom>.json. Chaines connues : ${listBrands().map((x) => x.slug).join(', ') || 'aucune'}.`);
        else { sb.brand = b; if (!sb.style) { sb.style = 'stick'; sb.variant = 'pro'; } }
      } else if (key === 'outro') { if (/^(off|non|no|0|false)$/i.test(m[2].trim())) sb.outroOff = true; }
      else if (key === 'sfx' || key === 'sons') { if (/^(off|non|no|0|false)$/i.test(m[2].trim())) sb.sfxOff = true; }
      else if (key === 'music' || key === 'musique') {   // # music: carefree 25  (nom du fichier de sounds/music, volume 0-100)
        const [mn, mv] = m[2].trim().split(/\s+/);
        if (mn && !/^(none|non|aucune)$/i.test(mn)) sb.music = { name: mn.toLowerCase().replace(/\.(mp3|wav|ogg|m4a)$/, ''), volume: Math.max(0, Math.min(100, parseFloat(mv) || 25)) };
      } else if (key === 'cover' || key === 'couverture') sb.cover = m[2].trim().slice(0, 80);
      else if (key === 'voice' || key === 'voices' || key === 'voix') {
        for (const pair of m[2].split(/[\s,]+/)) {
          const [n, v] = pair.split('=');
          if (!n || !v) continue;
          // « eric+jeu » : cette voix, jouee avec emotion par Chatterbox (jeu d'acteur, lib/jeu.js)
          const jm = /^(.*?)\+(jeu|expressif|acteur)$/i.exec(v), vv = jm ? jm[1] : v;
          if (!findVoice(vv)) throw new Error(unknownVoiceMessage(vv));
          voiceOverride[n.toUpperCase()] = vv.toLowerCase();
          if (jm) jeuOverride[n.toUpperCase()] = true;
        }
      } else if (key === 'look' || key === 'apparence') {
        const [who, ...opts] = m[2].trim().split(/\s+/);
        const name = (who || '').toUpperCase();
        ensureCast(name);
        if (sb.cast[name]) {
          const look = sb.cast[name].look || (sb.cast[name].look = {});
          for (const o of opts) {
            const [k, v] = o.split('=');
            if (['skin', 'hair', 'hoodie'].includes(k) && /^#[0-9a-f]{6}$/i.test(v || '')) { if (k === 'hoodie') sb.cast[name].color = v; else look[k] = v; }
            else if (['glasses', 'beard', 'headphones', 'zombie', 'robe', 'scar'].includes(k)) look[k] = !/^(0|no|non|false)$/i.test(v || '1');
            else if (['helmet', 'cap', 'backpack', 'bandana'].includes(k)) look[k] = /^#[0-9a-f]{6}$/i.test(v || '') ? v : !/^(0|no|non|false)$/i.test(v || '1');   // 1/0, ou une couleur #rrggbb
            else if (k === 'gearhoodie' && /^#[0-9a-f]{6}$/i.test(v || '')) look.gearhoodie = v;
            else warnings.push(`Apparence inconnue "${o}" (skin, hair, hoodie, gearhoodie = couleur #rrggbb ; glasses, beard, headphones, helmet, cap, backpack, scar, bandana, zombie, robe = 1 ou 0, ou une couleur pour helmet, cap, backpack, bandana).`);
          }
        }
      } else if (key === 'color' || key === 'couleur') {
        for (const pair of m[2].split(/[\s,]+/)) {
          const [n, v] = pair.split('=');
          if (n && /^#[0-9a-f]{6}$/i.test(v || '')) { ensureCast(n.toUpperCase()); if (sb.cast[n.toUpperCase()]) sb.cast[n.toUpperCase()].color = v; }
        }
      }
      continue;
    }

    const pz = /^\[\s*pause\s*([\d.,]*)\s*s?\s*\]$/i.exec(line);   // [pause 0.8] : silence entre deux repliques (ajoute au suivant)
    if (pz) { pendingPause += Math.min(5, parseFloat((pz[1] || '0.6').replace(',', '.')) || 0.6); continue; }

    if (line.startsWith('[')) {
      const inner = line.replace(/^\[/, '').replace(/\]\s*$/, '');
      let cset = null, ccam = null, acts = {}; let decor = null, shot = null, scene = null, sceneArg = '', bg = null, screen = null, zoom = false, jumpout = false, crack = false, pixelate = false, win = null, gear = false, doorOpen = null;
      const overlays = [], sfx = [];
      for (const tok of inner.split('|').map((s) => s.trim()).filter(Boolean)) {
        const low = tok.toLowerCase();
        const first = low.split(/\s+/)[0];
        if (DECORS.includes(low)) decor = low;
        else if (SHOTS.includes(low)) shot = low;
        else if (first === 'sfx') sfx.push(...low.split(/\s+/).slice(1));
        else if (first === 'screen' || first === 'monitor') { const r = parseScreen(first, tok.slice(first.length).trim(), warnings); if (r) screen = r; }
        else if (first === 'window' || first === 'fenetre') {   // window calm|smoke|chaos|doom [heli@3.2 | heli@landed]
          const w = low.split(/\s+/).slice(1), mode = w.shift();
          if (!WINDOW_MODES.includes(mode)) warnings.push(`"window ${mode || ''}" : etat inconnu. Etats de la fenetre : ${WINDOW_MODES.join(', ')} (ex. "window chaos heli@3.2").`);
          else {
            win = { mode };
            for (const x of w) { const hm = /^heli@(.+)$/.exec(x); if (!hm) { warnings.push(`"window ${mode}" : option inconnue "${x}" (seule "heli@secondes" ou "heli@mot" existe).`); continue; } if (mode !== 'chaos') warnings.push('"heli@..." ne sert qu avec "window chaos".'); else if (/^\d+(\.\d+)?$/.test(hm[1])) win.heliAt = parseFloat(hm[1]); else win.heliWord = hm[1].replace(/[^a-z0-9']/g, ''); }
          }
        }
        else if (low === 'gear') gear = true;
        else if (first === 'door-open') { const nm = (low.split(/\s+/)[1] || '').toUpperCase(); if (!nm) warnings.push('"door-open" sans nom : ecris par exemple "door-open PRUITT".'); else doorOpen = nm; }
        else if (low === 'zoom' || low === 'screen-zoom') zoom = true;
        else if (low === 'jumpout') jumpout = true;
        else if (low === 'crack') crack = true;
        else if (low === 'pixelate') pixelate = true;
        else if (sb.style === 'cinema' && CINEMA_SETS.includes(low)) cset = low;
        else if (sb.style === 'cinema' && CINEMA_CAMS.includes(low)) ccam = low;
        else if (sb.style === 'cinema' && first === 'do') { const w = low.split(/\s+/).slice(1), who = (w.shift() || '').toUpperCase(); const a = { seq: [], expr: null }; for (const x of w) { if (CINEMA_ACTS.includes(x)) a.seq.push({ act: x, at: null }); else if (CINEMA_EXPR.includes(x)) a.expr = x; else if (/^\d+(\.\d+)?$/.test(x) && a.seq.length) a.seq[a.seq.length - 1].at = parseFloat(x); else warnings.push(`"do ${who}" : mot inconnu "${x}". Actions : ${CINEMA_ACTS.join(', ')} ; expressions : ${CINEMA_EXPR.join(', ')} ; un nombre apres une action = sa seconde de depart.`); } if (!who || !a.seq.length) warnings.push('"do NOM action" incomplet (ex. "do bot dance 0 jump 1.5").'); else { ensureCast(who); acts[who] = a; } }
        else if (sb.style === 'story' && STORY_SCENES.includes(first)) { scene = first; sceneArg = tok.slice(first.length).trim(); }
        else if (sb.style === 'diorama' && DIORAMA_SCENES.includes(first)) { scene = first; sceneArg = tok.slice(first.length).trim(); }
        else if (sb.style === 'pixel' && PIXEL_SCENES.includes(first)) { scene = first; sceneArg = tok.slice(first.length).trim(); }
        else if (sb.style === 'silent' && SILENT_BACKS.includes(low)) bg = low;
        else if (sb.style === 'silent' && SILENT_SCENES.includes(first)) { scene = first; sceneArg = tok.slice(first.length).trim(); }
        else if (sb.style === 'toon' && TOON_BACKS.includes(low)) bg = low;
        else if (sb.style === 'toon' && TOON_SCENES.includes(first)) { scene = first; sceneArg = tok.slice(first.length).trim(); }
        else if (sb.style === 'board' && BOARD_SCENES.includes(first)) { scene = first; sceneArg = tok.slice(first.length).trim(); }
        else if (OVERLAYS.includes(first)) { const o = parseOverlay(tok, warnings); if (o) overlays.push(o); }
        else if (STICK_SCENES.includes(first) || MOTION_SCENES.includes(first)) { scene = first; sceneArg = tok.slice(first.length).trim(); }
        else warnings.push(`Element inconnu dans [ ] : "${tok}".${sb.style === 'diorama' ? ' Scenes du diorama : ' + DIORAMA_SCENES.join(', ') + '.' : sb.style === 'blocks' || !sb.style ? ' Balises du style blocs : ' + [...DECORS, ...SHOTS, 'window calm|smoke|chaos|doom [heli@s]', 'gear', 'door-open NOM', 'sfx nom[@s]', 'screen/monitor ...', 'zoom', 'jumpout', 'badge/title/notif/counter/chart/checklist'].join(', ') + '.' : ''}`);
      }
      const prevBg = sb.shots[sb.shots.length - 1]?.bg;
      newShot(decor, shot, overlays);
      if (sb.style === 'cinema') { const pc = sb.shots[sb.shots.length - 2]?.cine; sb.shots[sb.shots.length - 1].cine = { set: cset || pc?.set || 'street', cam: ccam || shot || 'wide', acts }; }
      if (sb.style === 'toon') sb.shots[sb.shots.length - 1].bg = bg || prevBg || 'room';
      if (sb.style === 'silent') sb.shots[sb.shots.length - 1].bg = bg || prevBg || 'street';
      if (sfx.length) sb.shots[sb.shots.length - 1].sfx = sfx;
      if (win || gear || doorOpen) {
        const cur = sb.shots[sb.shots.length - 1];
        if (sb.style && sb.style !== 'blocks') warnings.push('"window", "gear" et "door-open" ne marchent que dans le style blocs 3D.');
        else {
          if (cur.decor !== 'apartment') warnings.push('"window", "gear" et "door-open" ne se voient que dans le decor "apartment" (ajoute-le au plan).');
          if (gear) cur.gear = true;
          if (win) cur.window = win; else if (cur.decor === 'apartment') { const pw = sb.shots[sb.shots.length - 2]?.window; if (pw) cur.window = { mode: pw.mode }; }   // sans balise : la fenetre garde l'etat du plan d'avant
          if (doorOpen) {
            ensureCast(doorOpen);
            const dc = sb.cast[doorOpen];
            if (!dc || dc.type !== 'human' || !dc.door) warnings.push(`"door-open ${doorOpen}" : ${doorOpen} doit etre un 2e personnage humain (le premier est le heros).`);
            else { if (!dc.look) dc.look = { ...ZOMBIE_LOOK }; cur.doorOpen = doorOpen; }
          }
        }
      } else if (sb.shots[sb.shots.length - 1].decor === 'apartment') { const pw = sb.shots[sb.shots.length - 2]?.window; if (pw) sb.shots[sb.shots.length - 1].window = { mode: pw.mode }; }
      if (screen || zoom || jumpout || crack || pixelate) {
        if (sb.style && sb.style !== 'blocks') warnings.push('"screen", "monitor", "zoom" et "jumpout" ne marchent que dans le style blocs 3D (pas de ligne "# style:").');
        else {
          const cur = sb.shots[sb.shots.length - 1];
          if (screen) cur.screen = screen;
          if (zoom) { if (screen && screen.mode === 'monitor') cur.zoom = true; else warnings.push(`"zoom" ne sert qu'avec "monitor" (la camera avance jusqu'a l'ecran du PC).`); }
          if (crack || pixelate) { if (jumpout || cur.jumpout) { if (crack) cur.crack = true; if (pixelate) cur.pixelate = true; } else warnings.push('"crack" et "pixelate" demandent "jumpout" dans le meme plan.'); }
          if (jumpout) { if (screen) cur.jumpout = true; else warnings.push('"jumpout" demande "screen" ou "monitor" dans le meme plan (le stickman sort de la scene).'); }
        }
      }
      if (scene === 'verse' && sceneArg.split(';').map((x) => x.trim()).filter(Boolean).length < 3) warnings.push('Carte "verse" incomplète : il faut le texte arabe ; la traduction ; la référence (les trois sont obligatoires, le rendu final sera refusé).');
      if (scene) { Object.assign(sb.shots[sb.shots.length - 1], { scene, sceneArg }); const need = sb.style === 'motion' && MOTION_SCENES.includes(scene) ? 'motion' : STICK_SCENES.includes(scene) ? 'stick' : 'motion'; if (sb.style !== 'board' && sb.style !== 'toon' && sb.style !== 'story' && sb.style !== 'silent' && sb.style !== 'pixel' && sb.style !== 'diorama' && !(sb.style === 'stick' && sb.variant === 'pro') && sb.style !== need) warnings.push(`La scene "${scene}" appartient au style ${need} : ajoute "# style: ${need}" en haut du script.`); }
      last = null;
      continue;
    }

    const m = line.match(/^([A-Za-z][A-Za-z0-9_]{0,19})\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/);
    if (m) {
      const speaker = m[1].toUpperCase();
      ensureCast(speaker);
      let emotion = 'neutral', gesture = null, loud = false;
      const emos = [];   // emotions de la voix : (surprised, scared), (horrified)... -> jeu d'acteur (lib/jeu.js)
      for (const tag of (m[2] || '').split(/[,+]/).map((s) => s.trim().toLowerCase()).filter(Boolean)) {
        if (EMOTIONS.includes(tag)) { if (emotion === 'neutral') emotion = tag; emos.push(tag); }
        else if (GESTURES.includes(tag)) gesture = tag;
        else if (tag === LOUD) loud = true;
        else if (voixPour([tag])) emos.push(tag);
        else warnings.push(`Indication inconnue "(${tag})" pour ${speaker}.`);
      }
      const voix = emos.length ? voixPour(emos) : null;
      if (voix && emotion === 'neutral' && EMOTIONS.includes(visage(voix))) emotion = visage(voix);
      if (!sb.shots.length) newShot('office-night', 'medium', []);
      last = { speaker, emotion, gesture, text: m[3].trim(), shot: sb.shots.length - 1 };
      if (voix) last.voix = voix;
      if (pendingPause) { last.pauseBefore = +pendingPause.toFixed(2); pendingPause = 0; }
      if (loud) last.loud = true;
      const snd = /^\*([a-z0-9_-]+)\*$/i.exec(last.text);
      if (snd) last.sound = snd[1].toLowerCase();
      sb.lines.push(last);
      continue;
    }

    if (last) last.text += ' ' + line;
    else warnings.push(`Ligne ignoree (ni [plan] ni NOM: texte) : "${line.slice(0, 50)}"`);
  }

  // une phrase ne se coupe jamais en deux repliques (sinon un silence se glisse au milieu) : fusion si la replique ne finit pas par . ! ? et que la suivante est du meme personnage dans le meme plan
  for (let i = 0; i + 1 < sb.lines.length; i++) {
    const a = sb.lines[i], b = sb.lines[i + 1];
    if (a.sound || b.sound || /[.!?…"'”)\]]$/.test(a.text.trim())) continue;
    if (a.speaker === b.speaker && a.shot === b.shot) { warnings.push(`Phrase coupee en deux repliques (« ${a.text.slice(-30)} » / « ${b.text.slice(0, 30)} ») : fusionnees en une seule.`); a.text = a.text.trim() + ' ' + b.text.trim(); sb.lines.splice(i + 1, 1); i--; }
    else warnings.push(`La replique « ${a.text.slice(0, 40)} » ne finit pas par . ! ou ? alors qu'une autre replique suit : une phrase ne doit pas etre coupee par un silence.`);
  }
  // chaque element d'une liste a cocher est lu a voix haute apres les repliques du plan
  sb.shots.forEach((shot, si) => {
    const list = (shot.overlays || []).find((o) => o.type === 'checklist' && o.read);
    if (!list) return;
    let at = -1;
    sb.lines.forEach((l, k) => { if (l.shot === si) at = k; });
    const ref = at >= 0 ? sb.lines[at] : null;
    if (at < 0) sb.lines.forEach((l, k) => { if (l.shot < si) at = k; });
    const nz = (t) => ' ' + String(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim() + ' ';
    const said = sb.lines.filter((l) => l.shot === si).map((l) => nz(l.text)).join(' ');   // la replique du plan dit deja l'element : on ne le relit pas (sinon il est dit deux fois)
    const items = list.items.map((t, j) => ({ t, j })).filter(({ t }) => !said.includes(nz(t)));
    if (items.length < list.items.length) warnings.push(`Liste du plan ${si + 1} : ${list.items.length - items.length} element(s) deja dits par la replique, non relus a voix haute.`);
    const extra = items.map(({ t: text, j }) => ({ speaker: ref ? ref.speaker : 'NARRATOR', emotion: ref ? ref.emotion : 'neutral', gesture: null, text: /[.!?]$/.test(text) ? text : text + '.', shot: si, check: j }));
    sb.lines.splice(at + 1, 0, ...extra);
  });

  if (sb.brand && sb.style === 'stick' && !sb.outroOff && sb.shots.length && sb.shots[sb.shots.length - 1].scene !== 'outro') {   // outro : logo anime + nom + Subscribe, 2,5 s sans voix
    newShot(null, 'medium', []);
    Object.assign(sb.shots[sb.shots.length - 1], { scene: 'outro', sceneArg: '', hold: 2.5 });
  }
  for (const [n, v] of Object.entries(voiceOverride)) if (sb.cast[n]) sb.cast[n].voice = v;
  for (const n of Object.keys(jeuOverride)) if (sb.cast[n]) sb.cast[n].jeu = true;
  if (jeuOverride.NARRATOR) sb.narratorJeu = true;
  sb.narratorVoice = voiceOverride.NARRATOR || 'brian';
  if (sb.style !== 'toon' && sb.style !== 'silent' && sb.style !== 'cinema' && !Object.values(sb.cast).some((c) => c.type === 'human')) {   // en cartoon, chaque nom est deja un personnage
    sb.cast.MAX = { type: 'human', color: HUMAN_COLORS[0], voice: 'andrew', silent: true };
  }
  return { sb, warnings };
}
