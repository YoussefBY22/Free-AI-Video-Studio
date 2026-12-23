// API des pages Son (favoris de la banque de sons) et Skills (lire et modifier les SKILL.md). Aucun token : que des fichiers.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './pipeline.js';

const BASE = path.resolve(ROOT, '..');
const FAV = path.join(ROOT, 'data', 'sons-favoris.json');
const TRASH = path.join(BASE, '_corbeille', 'skills');
// les deux seuls dossiers de skills autorises
const SCOPES = { projet: path.join(BASE, '.claude', 'skills'), global: path.join(os.homedir(), '.claude', 'skills') };

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

// chemin d'un SKILL.md, ou null si la demande sort des deux dossiers autorises
function skillFile(scope, name) {
  const dir = SCOPES[scope];
  if (!dir || !/^[a-z0-9][a-z0-9_.-]{0,60}$/i.test(String(name || '')) || name.includes('..')) return null;
  const f = path.join(dir, name, 'SKILL.md');
  if (path.dirname(path.dirname(f)) !== dir || !fs.existsSync(f)) return null;
  return f;
}
// nom et description tires de l'en-tete du fichier
function headOf(text) {
  const m = String(text).match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const get = (k) => {
    if (!m) return '';
    const r = m[1].match(new RegExp('^' + k + ':[ \\t]*(.*)((?:\\r?\\n[ \\t]+.*)*)', 'm'));
    if (!r) return '';
    // valeur sur une ligne, ou bloc YAML (> ou |) sur les lignes indentees qui suivent
    const v = /^[>|][-+]?$/.test(r[1].trim()) ? r[2] : r[1] + r[2];
    return v.replace(/\s+/g, ' ').trim().replace(/^["']|["']$/g, '');
  };
  return { name: get('name'), description: get('description') };
}

export async function handlePages(req, res, url, p, { send, readBody }) {
  if (p === '/api/sons/favoris') {
    if (req.method === 'POST') {
      const body = await readBody(req), file = String(body.file || '');
      if (!/^[\w ./-]{1,120}$/.test(file) || file.includes('..')) return send(res, 400, { error: 'Nom de son invalide' }), true;
      const set = new Set(readJson(FAV, []));
      body.on ? set.add(file) : set.delete(file);
      fs.mkdirSync(path.dirname(FAV), { recursive: true });
      fs.writeFileSync(FAV, JSON.stringify([...set].sort(), null, 1));
      return send(res, 200, { favoris: [...set] }), true;
    }
    return send(res, 200, { favoris: readJson(FAV, []) }), true;
  }
  // liste rapide des sons (sans les durees, mesurees ensuite par /api/clip/assets)
  if (p === '/api/sons/list') {
    const SND = path.join(BASE, 'sounds'), re = /\.(mp3|wav|ogg|m4a)$/i;
    const ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((x) => re.test(x)).sort() : []);
    return send(res, 200, { files: [...ls(SND), ...['sfx', 'music'].flatMap((d) => ls(path.join(SND, d)).map((x) => d + '/' + x))] }), true;
  }
  if (p === '/api/skills/list') {
    const out = [];
    for (const [scope, dir] of Object.entries(SCOPES)) {
      if (!fs.existsSync(dir)) continue;
      for (const d of fs.readdirSync(dir)) {
        const f = skillFile(scope, d); if (!f) continue;
        const h = headOf(fs.readFileSync(f, 'utf8')), st = fs.statSync(f);
        out.push({ scope, dir: d, name: h.name || d, description: h.description, size: st.size, mtime: st.mtimeMs });
      }
    }
    return send(res, 200, out), true;
  }
  if (p === '/api/skills/read') {
    const f = skillFile(url.searchParams.get('scope'), url.searchParams.get('dir'));
    if (!f) return send(res, 404, { error: 'Skill introuvable' }), true;
    return send(res, 200, { text: fs.readFileSync(f, 'utf8'), path: f }), true;
  }
  if (p === '/api/skills/save' && req.method === 'POST') {
    const body = await readBody(req), f = skillFile(body.scope, body.dir);
    if (!f) return send(res, 404, { error: 'Skill introuvable' }), true;
    const text = String(body.text ?? '');
    if (text.trim().length < 20) return send(res, 400, { error: 'Texte trop court : rien n\'a été enregistré.' }), true;
    fs.mkdirSync(TRASH, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    fs.copyFileSync(f, path.join(TRASH, `${body.scope}-${body.dir}-${stamp}.md`));   // copie de l'ancienne version
    fs.writeFileSync(f, text);
    return send(res, 200, { ok: true, mtime: fs.statSync(f).mtimeMs }), true;
  }
  return false;
}
