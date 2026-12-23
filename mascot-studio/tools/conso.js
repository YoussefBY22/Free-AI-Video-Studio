// Note la consommation Claude d'une vidéo dans output/<id>/usage.json (lu par l'Accueil et la bibliothèque).
// Usage : node tools/conso.js <id> --model sonnet --tokens 61234 --five 67:69 --week 42:43 [--label "Écriture du script"] [--secondes 300]
// --tokens = total de l'agent qui a fait la vidéo (ligne « subagent_tokens » du résultat), --five/--week = % avant:après (get_usage).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const [id, ...rest] = process.argv.slice(2);
if (!id) { console.error('Donne l\'id du dossier de output/.'); process.exit(1); }
const a = {}; for (let i = 0; i < rest.length; i += 2) a[rest[i].replace(/^--/, '')] = rest[i + 1];
const dir = path.join(root, 'output', id);
if (!fs.existsSync(dir)) { console.error('Dossier introuvable : ' + dir); process.exit(1); }
const win = (s) => { if (!s) return null; const [b, f] = s.split(':').map(Number); return { before: b, after: f }; };
const tokens = Number(a.tokens || 0);
const u = {
  by: 'claude', model: a.model || '?', at: new Date().toISOString(),
  tokens: { input: Math.round(tokens * 0.9), output: Math.round(tokens * 0.1), total: tokens, note: 'total mesuré ; partage lecture/écriture estimé 90/10' },
  five_hour: win(a.five), weekly: win(a.week),
  seconds: a.secondes ? Number(a.secondes) : null,
  activities: [{ label: a.label || 'Écriture du script, fabrication et contrôle par Claude', tokens }],
};
fs.writeFileSync(path.join(dir, 'usage.json'), JSON.stringify(u, null, 1));
console.log('usage.json écrit :', path.join('output', id, 'usage.json'));
