// Regenere voices/catalog.json : toutes les voix edge-tts (en ligne) + les voix Kokoro (sur le PC).
// Usage : node tools/voices.js   (a relancer si Microsoft ajoute des voix ou si Kokoro change)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PY = `
import asyncio, json, edge_tts
v = asyncio.run(edge_tts.list_voices())
print(json.dumps(v))
`;
const r = spawnSync('python', ['-c', PY], { encoding: 'utf8', maxBuffer: 1 << 26 });
if (r.status !== 0) { console.error('Liste edge-tts impossible (reseau ?) :', (r.stderr || '').slice(-300)); process.exit(1); }
const edge = JSON.parse(r.stdout);

const names = new Intl.DisplayNames(['fr'], { type: 'language' });
const regions = new Intl.DisplayNames(['fr'], { type: 'region' });
// alias (andrew, ana...) lus dans la table VOICES de lib/parser.js
const src = fs.readFileSync(path.join(ROOT, 'lib', 'parser.js'), 'utf8');
const block = src.match(/export const VOICES = \{([\s\S]*?)\};/)?.[1] || '';
const alias = {};
for (const m of block.matchAll(/^\s*(\w+):\s*'([\w-]+)'/gm)) if (m[2] !== 'clone') alias[m[2]] = m[1];
const out = [];
for (const v of edge) {
  const loc = v.Locale, [lang, reg] = loc.split('-');
  let language; try { language = `${names.of(lang)} (${regions.of(reg) || reg})`; } catch { language = loc; }
  const short = v.ShortName.replace(/^[a-z]{2,3}(-[A-Za-z]+)*-/, '').replace(/Neural$|Multilingual$/g, '');
  out.push({
    id: alias[v.ShortName] || v.ShortName, shortName: v.ShortName, engine: 'edge', gender: v.Gender === 'Male' ? 'male' : 'female',
    locale: loc, language,
    styles: [...(v.VoiceTag?.VoicePersonalities || []), ...(v.VoiceTag?.ContentCategories || [])],
    label: `${alias[v.ShortName] ? alias[v.ShortName][0].toUpperCase() + alias[v.ShortName].slice(1) : short.replace(/Multilingual/, '')} · ${language}`,
  });
}

// Kokoro : noms lus dans voices-v1.0.bin si present, sinon liste connue
const KOKORO = {
  a: ['en-US', 'anglais (États-Unis)'], b: ['en-GB', 'anglais (Royaume-Uni)'], e: ['es-ES', 'espagnol'], f: ['fr-FR', 'français'],
  h: ['hi-IN', 'hindi'], i: ['it-IT', 'italien'], j: ['ja-JP', 'japonais'], p: ['pt-BR', 'portugais (Brésil)'], z: ['zh-CN', 'chinois'],
};
let kn = [];
const kb = path.join(ROOT, 'voices', 'kokoro', 'voices-v1.0.bin');
if (fs.existsSync(kb)) {
  const k = spawnSync('python', ['-c', `import numpy as np,json,sys;print(json.dumps(sorted(np.load(sys.argv[1]).files)))`, kb], { encoding: 'utf8' });
  if (k.status === 0) kn = JSON.parse(k.stdout);
}
if (!kn.length) { console.error('voices-v1.0.bin introuvable : voix Kokoro non ajoutees.'); }
for (const n of kn) {
  const [pre, nm] = n.split('_'), [loc, language] = KOKORO[pre[0]] || ['en-US', 'anglais'];
  out.push({ id: `kokoro-${n}`, shortName: n, engine: 'kokoro', gender: pre[1] === 'm' ? 'male' : 'female', locale: loc, language, styles: ['local'], label: `${nm[0].toUpperCase()}${nm.slice(1)} · ${language} · sur ton PC` });
}
fs.mkdirSync(path.join(ROOT, 'voices'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'voices', 'catalog.json'), JSON.stringify(out, null, 1));
console.log(`${out.length} voix (${out.filter((v) => v.engine === 'edge').length} edge, ${out.filter((v) => v.engine === 'kokoro').length} kokoro) -> voices/catalog.json`);
