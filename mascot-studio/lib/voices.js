// Catalogue des voix (voices/catalog.json, regenere par tools/voices.js) et resolution d'un nom de voix.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'voices', 'catalog.json');
let cache = null, mtime = 0;

export function catalog() {
  try {
    const m = fs.statSync(FILE).mtimeMs;
    if (!cache || m !== mtime) { cache = JSON.parse(fs.readFileSync(FILE, 'utf8')); mtime = m; }
  } catch { cache = cache || []; }
  return cache;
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
export const phraseFor = (v) => PHRASES[String(v.locale || 'en').split('-')[0].toLowerCase()] || PHRASES.en;
export const SAMPLE_DIR = SAMPLES;

export function sample(id) {
  return new Promise((resolve, reject) => {
    const v = findVoice(id);
    if (!v || v.engine === 'clone') return reject(new Error(unknownVoiceMessage(id)));
    fs.mkdirSync(SAMPLES, { recursive: true });
    const ext = v.engine === 'kokoro' ? 'wav' : 'mp3';
    const PHRASE = phraseFor(v), ph = crypto.createHash('sha1').update(PHRASE).digest('hex').slice(0, 6);
    const name = `${v.id.replace(/[^\w-]/g, '_')}-${ph}.${ext}`, out = path.join(SAMPLES, name);
    if (fs.existsSync(out) && fs.statSync(out).size > 500) return resolve({ url: `/cache/voices/${name}`, cached: true });
    const tmp = path.join(SAMPLES, `${v.id.replace(/[^\w-]/g, '_')}.job.json`), tmpOut = tmp.replace('.job.json', '.res.json');
    const job = v.engine === 'kokoro'
      ? [{ i: 0, text: PHRASE, voice: v.shortName, speed: 1, out }]
      : [{ i: 0, text: PHRASE, voice: v.shortName, rate: '+0%', pitch: '+0Hz', out }];
    fs.writeFileSync(tmp, JSON.stringify(job));
    const script = path.join(path.dirname(FILE), '..', v.engine === 'kokoro' ? 'kokoro_tts.py' : 'tts.py');
    const p = spawn('python', [script, tmp, tmpOut], { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', () => {
      let r = null;
      try { r = JSON.parse(fs.readFileSync(tmpOut, 'utf8'))['0']; } catch {}
      for (const f of [tmp, tmpOut]) { try { fs.unlinkSync(f); } catch {} }
      if (r?.ok && fs.existsSync(out)) return resolve({ url: `/cache/voices/${name}` });
      reject(new Error(`Essai de la voix impossible : ${r?.error || err.slice(-200) || 'aucun son produit'}`));
    });
  });
}
