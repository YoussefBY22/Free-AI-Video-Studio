// Fabrique seulement les voix d'un script (aucun rendu video), puis les range en MP3 reponse par reponse :
//   output/<id>/voix/<n>.mp3   (n = 0, 1, 2... dans l ordre des repliques, comme la fiche video)
//   node tools/voix_seules.js scripts/last-block/ep01_partie1.txt [autre.txt ...]
// Voicebox passe par son verrou commun (une seule voix fabriquee a la fois sur le PC). 0 token.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build, OUT } from '../lib/pipeline.js';

const files = process.argv.slice(2).filter((a) => a.endsWith('.txt'));
if (!files.length) { console.error('Usage : node tools/voix_seules.js <script.txt> [...]'); process.exit(1); }
for (const f of files) {
  const t0 = Date.now();
  const b = await build(fs.readFileSync(f, 'utf8'));
  const vdir = path.join(OUT, b.id, 'voix');
  const wavs = fs.existsSync(vdir) ? fs.readdirSync(vdir).filter((x) => /^l\d+\.wav$/.test(x)).sort((a, c) => +a.slice(1, -4) - +c.slice(1, -4)) : [];
  wavs.forEach((w, i) => spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(vdir, w), '-codec:a', 'libmp3lame', '-q:a', '3', path.join(vdir, `${i}.mp3`)]));
  console.log(`${path.basename(f)} -> ${b.id} : ${wavs.length} voix en MP3 (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const w of b.warnings || []) console.log('  ATTENTION : ' + w);
}
process.exit(0);
