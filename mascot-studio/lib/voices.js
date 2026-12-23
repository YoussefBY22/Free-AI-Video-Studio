// Catalogue des voix (voices/catalog.json, regenere par tools/voices.js) et resolution d'un nom de voix.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { enqueue, track, generation } from './vbqueue.js';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'voices', 'catalog.json');
let cache = null, mtime = 0;

// Voix Voicebox (Chatterbox Turbo, sur le PC) : une voix par echantillon voices/voicebox/<nom>.wav, plus la voix integree « default ».
// Pas dans catalog.json (tools/voices.js le regenere) : elles sont ajoutees ici a la lecture.
const VB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'voices', 'voicebox');
const VB_FEMALE = new Set(['bella', 'heart', 'sarah', 'nova', 'jessica', 'kore', 'emma', 'isabella']);
const VB_UK = new Set(['george', 'daniel', 'fable', 'emma', 'isabella']);
let vbCache = null, vbMtime = 0;
function voiceboxVoices() {
  try {
    const m = fs.statSync(VB_DIR).mtimeMs;
    if (vbCache && m === vbMtime) return vbCache;
    vbMtime = m;
    vbCache = fs.readdirSync(VB_DIR).filter((f) => f.endsWith('.wav') && !f.includes('__')).sort().map((f) => {
      const n = f.slice(0, -4), uk = VB_UK.has(n), nm = n[0].toUpperCase() + n.slice(1);
      // voix faite depuis une autre voix (bouton « Version Voicebox ») : <nom>.json garde son genre, sa langue et son origine
      let meta = null; try { meta = JSON.parse(fs.readFileSync(path.join(VB_DIR, n + '.json'), 'utf8')); } catch {}
      if (meta) return { id: `voicebox-${n}`, shortName: n, engine: 'voicebox', gender: meta.gender || 'male', locale: meta.locale || 'en-US', language: meta.language || 'anglais', styles: ['rires', 'émotions'], from: meta.from, label: `${nm} · ${meta.language || 'anglais'} · Voicebox (d’après ${meta.fromLabel || meta.from}), sur ton PC` };
      return { id: `voicebox-${n}`, shortName: n, engine: 'voicebox', gender: VB_FEMALE.has(n) ? 'female' : 'male', locale: uk ? 'en-GB' : 'en-US', language: uk ? 'anglais (Royaume-Uni)' : 'anglais (États-Unis)', styles: ['rires', 'émotions'], label: `${nm} · ${uk ? 'anglais (Royaume-Uni)' : 'anglais (États-Unis)'} · Voicebox, sur ton PC` };
    });
    if (fs.existsSync(path.join(VB_DIR, '..', '..', 'voice', 'moi.wav'))) vbCache.push({ id: 'voicebox-moi', shortName: 'moi', engine: 'voicebox', gender: 'male', locale: 'en-US', language: 'anglais (États-Unis)', styles: ['rires', 'émotions'], label: 'Moi (ta voix) · anglais · Voicebox, sur ton PC' });
    vbCache.push({ id: 'voicebox-default', shortName: 'default', engine: 'voicebox', gender: 'female', locale: 'en-US', language: 'anglais (États-Unis)', styles: ['rires', 'émotions'], label: 'Default · anglais (États-Unis) · Voicebox, sur ton PC' });
  } catch { vbCache = vbCache || []; }
  return vbCache;
}

export function catalog() {
  let base = [];
  try {
    const m = fs.statSync(FILE).mtimeMs;
    if (!cache || m !== mtime) { cache = JSON.parse(fs.readFileSync(FILE, 'utf8')); mtime = m; }
  } catch { cache = cache || []; }
  base = cache;
  return [...base, ...voiceboxVoices()];
}

// "andrew", "en-GB-SoniaNeural", "kokoro-af_heart" (majuscules ignorees) -> entree du catalogue, "moi" -> voix clonee, sinon null
export function findVoice(key) {
  const k = String(key || '').trim().toLowerCase();
  if (!k) return null;
  if (k === 'moi') return { id: 'moi', engine: 'clone', shortName: 'clone' };
  return catalog().find((v) => v.id.toLowerCase() === k || v.shortName.toLowerCase() === k) || null;
}

export function unknownVoiceMessage(key) {
  const k = String(key).toLowerCase();
  const near = catalog().filter((v) => v.id.toLowerCase().includes(k) || v.shortName.toLowerCase().includes(k)).slice(0, 5).map((v) => v.id);
  return `Voix inconnue « ${key} ». ${near.length ? 'Voix proches : ' + near.join(', ') + '. ' : ''}Toutes les voix sont sur la page Voix (/voix).`;
}

// Phrase d'essai : synthese a la demande, gardee dans cache/voices (une seule fois par voix)
const SAMPLES = path.resolve(path.dirname(FILE), '..', 'cache', 'voices');
// Une phrase d'essai par langue (code a 2 lettres) ; anglais sinon
export const PHRASES = {
  en: 'Most people never start, because they wait for the perfect moment. Start small, start today.',
  fr: "La plupart des gens ne commencent jamais, parce qu'ils attendent le moment parfait. Commence petit, commence aujourd'hui.",
  ar: 'معظم الناس لا يبدؤون أبداً، لأنهم ينتظرون اللحظة المثالية. ابدأ صغيراً، وابدأ اليوم.',
  es: 'La mayoría de la gente nunca empieza, porque espera el momento perfecto. Empieza poco a poco, empieza hoy.',
  it: 'La maggior parte delle persone non inizia mai, perché aspetta il momento perfetto. Inizia in piccolo, inizia oggi.',
  de: 'Die meisten Menschen fangen nie an, weil sie auf den perfekten Moment warten. Fang klein an, fang heute an.',
  pt: 'A maioria das pessoas nunca começa, porque espera o momento perfeito. Comece pequeno, comece hoje.',
};
export const PHRASE_VB = "Okay, [chuckle] that is actually funny. Most people never start, because they wait for the perfect moment. So start small, start today.";
export const phraseFor = (v) => PHRASES[String(v.locale || 'en').split('-')[0].toLowerCase()] || PHRASES.en;
export const SAMPLE_DIR = SAMPLES;

export function sample(id) {
  const v0 = findVoice(id);
  if (v0) {
    const ext0 = v0.engine === 'kokoro' || v0.engine === 'voicebox' ? 'wav' : 'mp3';
    const ph0 = crypto.createHash('sha1').update(phraseFor(v0)).digest('hex').slice(0, 6);
    const name0 = `${v0.id.replace(/[^\w-]/g, '_')}-${ph0}.${ext0}`;
    const f0 = path.join(SAMPLES, name0);
    if (fs.existsSync(f0) && fs.statSync(f0).size > 500) return Promise.resolve({ url: `/cache/voices/${name0}`, cached: true });
  }
  // une seule fabrication de voix à la fois pour tout le serveur (sinon la mémoire sature)
  return enqueue(() => sampleNow(id));
}
function sampleNow(id) {
  const g0 = generation();
  if (findVoice(id)?.engine === 'voicebox' && globalThis.studioBusy?.()) return Promise.reject(new Error('Un rendu vidéo occupe déjà le PC : écoute cette voix quand il sera fini.'));
  return new Promise((resolve, reject) => {
    const v = findVoice(id);
    if (!v || v.engine === 'clone') return reject(new Error(unknownVoiceMessage(id)));
    fs.mkdirSync(SAMPLES, { recursive: true });
    const ext = v.engine === 'kokoro' || v.engine === 'voicebox' ? 'wav' : 'mp3';
    const PHRASE = phraseFor(v), ph = crypto.createHash('sha1').update(PHRASE).digest('hex').slice(0, 6);
    const name = `${v.id.replace(/[^\w-]/g, '_')}-${ph}.${ext}`, out = path.join(SAMPLES, name);
    if (fs.existsSync(out) && fs.statSync(out).size > 500) return resolve({ url: `/cache/voices/${name}`, cached: true });
    const tmp = path.join(SAMPLES, `${v.id.replace(/[^\w-]/g, '_')}.job.json`), tmpOut = tmp.replace('.job.json', '.res.json');
    const job = v.engine === 'kokoro'
      ? [{ i: 0, text: PHRASE, voice: v.shortName, speed: 1, out }]
      : v.engine === 'voicebox' ? [{ i: 0, text: PHRASE_VB, voice: v.shortName, out }]
      : [{ i: 0, text: PHRASE, voice: v.shortName, rate: '+0%', pitch: '+0Hz', out }];
    fs.writeFileSync(tmp, JSON.stringify(job));
    const script = path.join(path.dirname(FILE), '..', v.engine === 'kokoro' ? 'kokoro_tts.py' : v.engine === 'voicebox' ? 'voicebox_tts.py' : 'tts.py');
    const py = v.engine === 'voicebox' ? path.join(path.dirname(FILE), '..', 'voice-env', 'Scripts', 'python.exe') : 'python';
    const p = track(spawn(py, v.engine === 'voicebox' ? [script, tmp, tmpOut, '6'] : [script, tmp, tmpOut], { windowsHide: true }));
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', () => {
      let r = null;
      try { r = JSON.parse(fs.readFileSync(tmpOut, 'utf8'))['0']; } catch {}
      for (const f of [tmp, tmpOut]) { try { fs.unlinkSync(f); } catch {} }
      if (r?.ok && fs.existsSync(out)) return resolve({ url: `/cache/voices/${name}` });
      if (generation() !== g0) return reject(new Error('Annulé.'));
      reject(new Error(`Essai de la voix impossible : ${r?.error || err.slice(-200) || 'aucun son produit'}`));
    });
  });
}

// nom du fichier d'échantillon d'écoute d'une voix (cache/voices/) : le même pour l'écoute et pour « Préparer toutes les voix »
export function sampleName(v) {
  const ext = v.engine === 'kokoro' || v.engine === 'voicebox' ? 'wav' : 'mp3';
  const ph = crypto.createHash('sha1').update(phraseFor(v)).digest('hex').slice(0, 6);
  return `${v.id.replace(/[^\w-]/g, '_')}-${ph}.${ext}`;
}
