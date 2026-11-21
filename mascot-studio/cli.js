// Ligne de commande : node cli.js <script.txt> [--free] [--final] [--no-render]
//   --free      le fichier est du texte libre : mise en scene automatique d'abord
//   --final     rendu 1080x1920 (sinon brouillon 540x960)
//   --no-render s'arrete apres la voix et le minutage
import fs from 'node:fs';
import path from 'node:path';
import { build, render } from './lib/pipeline.js';
import { direct } from './lib/director.js';
import { start } from './server.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) { console.error('Usage : node cli.js <script.txt> [--free] [--final] [--no-render]'); process.exit(1); }

let script = fs.readFileSync(file, 'utf8');
if (args.includes('--free')) {
  script = direct(script, args.includes('--stick') ? 'stick' : args.includes('--motion') ? 'motion' : 'blocks');
  const staged = file.replace(/(\.\w+)?$/, '.balise.txt');
  fs.writeFileSync(staged, script);
  console.log('Mise en scene ecrite dans ' + staged);
}
const b = await build(script, (m) => console.log(m), { by: args.includes('--by-claude') ? 'Claude' : args.includes('--free') ? 'auto' : 'toi' });
console.log(`Projet ${b.id} : ${b.lines} repliques, ${b.shots} plans, ${b.duration.toFixed(1)} s`);
for (const w of b.warnings) console.log('  ! ' + w);
if (!args.includes('--no-render')) {
  const server = await start(0);
  let last = -1;
  const r = await render(b.id, {
    quality: args.includes('--final') ? 'final' : 'draft', port: server.address().port,
    onProgress: (k) => { const p = Math.floor(k * 10); if (p !== last) { last = p; process.stdout.write(`${p * 10}% `); } },
  });
  server.close();
  console.log(`\nVideo : ${path.relative(process.cwd(), r.file)} (${r.width}x${r.height}, rendu en ${r.seconds.toFixed(0)} s, ${r.workers} navigateur(s), ${r.note})`);
}
process.exit(0);
