// Entete d'un script d'episode a partir de series/<serie>/cast.json : voix, visages, tenues. 0 token.
// Usage : node tools/series.js last-block DEX=gear1 WREN=base   -> imprime les lignes "# voice:" et "# look:" a coller en tete du script
//         node tools/series.js last-block --check episodes/ep01.txt  -> verifie qu'un script n'utilise que des noms du cast
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'series');
const [serie, ...args] = process.argv.slice(2);
if (!serie) { console.error('Usage : node tools/series.js <serie> NOM=tenue ...  |  --check <script>'); process.exit(1); }
const cast = JSON.parse(fs.readFileSync(path.join(ROOT, serie, 'cast.json'), 'utf8')).characters;

if (args[0] === '--check') {
  const file = path.resolve(ROOT, serie, args[1] || '');
  const txt = fs.readFileSync(file, 'utf8');
  const names = new Set([...txt.matchAll(/^\s*([A-Z][A-Z0-9_]+)\s*(?:\(|:)/gm)].map((m) => m[1]));
  const bad = [...names].filter((n) => n !== 'NARRATOR' && !cast[n]);
  if (bad.length) { console.error('Noms hors cast : ' + bad.join(', ')); process.exit(2); }
  console.log('OK : ' + [...names].join(', '));
  process.exit(0);
}

const voice = [], look = [];
for (const a of args) {
  const [name, outfit = Object.keys(cast[a.split('=')[0]]?.outfits || { base: 1 })[0]] = a.split('=');
  const c = cast[name];
  if (!c) { console.error('Personnage inconnu : ' + name); process.exit(2); }
  const o = c.outfits[outfit];
  if (!o) { console.error(`Tenue inconnue pour ${name} : ${outfit} (choix : ${Object.keys(c.outfits).join(', ')})`); process.exit(2); }
  voice.push(`${name}=${c.voice}`);
  look.push(`# look: ${name} skin=${c.face.skin} hair=${c.face.hair} hoodie=${o.hoodie} glasses=${c.face.glasses} beard=${c.face.beard}`);
}
console.log(`# voice: ${voice.join(' ')}`);
console.log(look.join('\n'));
