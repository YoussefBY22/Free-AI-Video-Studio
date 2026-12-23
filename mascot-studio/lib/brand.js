// Reglage d'une chaine : channels/<slug>.json (nom, couleurs, logo, personnage). Une nouvelle chaine = un fichier a ajouter.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'channels');

export function listBrands() {
  if (!fs.existsSync(DIR)) return [];
  const out = [];
  for (const f of fs.readdirSync(DIR)) { if (!f.endsWith('.json')) continue; try { out.push(JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))); } catch {} }
  return out;
}
export function loadBrand(slug) {
  const s = String(slug || '').trim().toLowerCase();
  return listBrands().find((b) => b.slug === s || (b.aliases || []).includes(s)) || null;
}
