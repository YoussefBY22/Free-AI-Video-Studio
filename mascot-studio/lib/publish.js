// File de publication : vidéos finies -> comptes, validation, calendrier, mode manuel, envoi YouTube (OAuth bureau, API v3).
// Rien ne part sans « Valider ». Aucun token Claude : que des fichiers et des appels aux API des plateformes.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, OUT } from './pipeline.js';
import { clipPublishables, PROJECTS as CLIP_PROJECTS } from './clip.js';

const DATA = path.join(ROOT, 'data');
const FILE = path.join(DATA, 'publish.json');
const TOKEN = path.join(DATA, 'youtube-token.json');
const CHANNELS = path.join(DATA, 'channels.json');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1)); };
const load = () => { const d = readJson(FILE, {}); d.items ||= []; d.settings = { minGapHours: 6, maxPerDay: 1, ...(d.settings || {}) }; d.google ||= {}; return d; };
const save = (d) => writeJson(FILE, d);
const WHEN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const URLRE = /^https:\/\/\S+$/i;
const SCOPE = 'https://www.googleapis.com/auth/youtube.upload';
export const YT_QUOTA = { daily: 10000, insert: 1600, thumb: 50 };   // un envoi coûte 1 600 unités : 6 envois par jour avec 10 000

// ---- vidéos finies ----
function projects() {
  const out = [];
  let dirs = []; try { dirs = fs.readdirSync(OUT); } catch {}
  for (const id of dirs) {
    const dir = path.join(OUT, id);
    let files; try { files = fs.readdirSync(dir); } catch { continue; }
    const final = files.find((f) => f.endsWith('_final.mp4'));
    if (!final) continue;
    const pub = readJson(path.join(dir, 'publication.json'), {});
    out.push({ id, file: final, dir, fileUrl: `/output/${id}/${final}`, coverUrl: `/output/${id}/cover.jpg`, coverFile: files.includes('cover.jpg') ? 'cover.jpg' : '', cover: files.includes('cover.jpg'), mtime: fs.statSync(path.join(dir, final)).mtimeMs, titles: Array.isArray(pub.titles) ? pub.titles : [], description: pub.description || '', hashtags: pub.hashtags || '', channel: pub.channel || '' });
  }
  for (const c of clipPublishables()) out.push({ ...c, cover: !!c.coverFile });   // clips du Clipping (cover = image du clip + accroche)
  return out.sort((a, b) => b.mtime - a.mtime);
}

// ---- calendrier : espacement et plafond ----
const dayOf = (w) => w.slice(0, 10);
function warnings(item, items, st) {
  const w = [];
  if (!item.when) return w;
  const same = items.filter((o) => o.id !== item.id && o.accountId === item.accountId && o.when && o.state !== 'error');
  const n = same.filter((o) => dayOf(o.when) === dayOf(item.when)).length + 1;
  if (n > st.maxPerDay) w.push(`Plafond : ${n} vidéos ce jour-là pour ce compte (maximum ${st.maxPerDay}).`);
  const t = new Date(item.when).getTime();
  const near = same.find((o) => Math.abs(new Date(o.when).getTime() - t) < st.minGapHours * 36e5);
  if (near) w.push(`Espacement : une autre vidéo de ce compte est prévue à moins de ${st.minGapHours} h (${near.when.replace('T', ' ')}).`);
  return w;
}

function view(d) {
  const ch = readJson(CHANNELS, { channels: [] }).channels;
  const hasClient = !!(d.google.clientId && d.google.clientSecret);
  const today = new Date().toISOString().slice(0, 10);
  return {
    settings: d.settings,
    accounts: ch.map((c) => ({ id: c.id, name: c.name, platform: c.platform, category: c.category || '' })),
    items: d.items.map((i) => ({ ...i, warnings: i.state === 'sent' ? [] : warnings(i, d.items, d.settings) })),
    google: { hasClient, clientId: d.google.clientId || '', connected: hasClient && fs.existsSync(TOKEN), quota: YT_QUOTA, sentToday: d.items.filter((i) => i.ytId && i.sentAt && i.sentAt.slice(0, 10) === today).length },
    now: new Date().toISOString(),
  };
}

// ---- YouTube ----
const nice = (m) => new Error(m);
const redirectOf = (host) => `http://${host}/api/pub/oauth/callback`;
const oauthStates = new Map();

async function tokenCall(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw nice(`Google refuse la connexion : ${j.error_description || j.error || r.status}. Vérifie l'identifiant client et le secret (PUBLIER-AUTO.md, étape 5).`);
  return j;
}
async function accessToken(d) {
  if (!d.google.clientId || !d.google.clientSecret) throw nice('Identifiant client Google manquant : crée-le dans Google Cloud et colle-le dans « YouTube automatique » (voir PUBLIER-AUTO.md). En attendant, utilise le mode manuel.');
  const t = readJson(TOKEN, null);
  if (!t || !t.refresh_token) throw nice('Pas encore connecté à YouTube : clique « Se connecter à YouTube » dans la page.');
  if (t.access_token && t.expires_at > Date.now() + 60000) return t.access_token;
  const j = await tokenCall({ client_id: d.google.clientId, client_secret: d.google.clientSecret, refresh_token: t.refresh_token, grant_type: 'refresh_token' });
  writeJson(TOKEN, { ...t, access_token: j.access_token, expires_at: Date.now() + (j.expires_in || 3000) * 1000 });
  return j.access_token;
}

async function sendYoutube(d, item) {
  const token = await accessToken(d);   // échoue proprement sans identifiant
  const proj = projects().find((p) => p.id === item.project);
  if (!proj) throw nice('Vidéo introuvable dans output/.');
  const buf = fs.readFileSync(path.join(proj.dir, proj.file));
  let desc = item.description || '';
  if (!/#shorts/i.test(desc)) desc += (desc ? '\n\n' : '') + '#Shorts';
  const status = { selfDeclaredMadeForKids: false, privacyStatus: 'private' };
  const future = item.when && new Date(item.when).getTime() > Date.now() + 5 * 60000;
  if (future) status.publishAt = new Date(item.when).toISOString();   // programmé : privé jusqu'à l'heure prévue
  else status.privacyStatus = 'public';                               // YouTube le garde privé tant que l'application n'est pas auditée
  const meta = { snippet: { title: item.title.slice(0, 100), description: desc.slice(0, 4900), categoryId: '22' }, status };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(buf.length), 'X-Upload-Content-Type': 'video/mp4' },
    body: JSON.stringify(meta),
  });
  if (!init.ok) { const j = await init.json().catch(() => ({})); throw nice(`YouTube refuse l'envoi : ${j.error?.message || init.status}${init.status === 403 ? ' (le quota du jour est peut-être épuisé : environ 6 envois par jour)' : ''}`); }
  const loc = init.headers.get('location');
  if (!loc) throw nice("YouTube n'a pas donné d'adresse d'envoi.");
  let res, lastErr;
  for (let k = 0; k < 3 && !res; k++) {   // reprise simple : on renvoie le fichier si le réseau coupe
    try {
      const r = await fetch(loc, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(buf.length) }, body: buf });
      if (r.ok) res = await r.json(); else lastErr = nice(`Envoi interrompu (${r.status})`);
    } catch (e) { lastErr = e; }
  }
  if (!res) throw lastErr || nice('Envoi impossible.');
  item.ytId = res.id; item.url = `https://youtu.be/${res.id}`;
  item.note = future ? `Programmé sur YouTube pour le ${item.when.replace('T', ' ')} (privé jusqu'à l'heure).` : "Envoyé. Tant que Google n'a pas audité l'application, la vidéo reste privée : passe-la en public dans YouTube Studio.";
  if (proj.cover) {   // miniature : refusée si la chaîne n'est pas vérifiée, sans gravité
    try {
      const r = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${res.id}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' }, body: fs.readFileSync(path.join(proj.dir, proj.coverFile)) });
      if (!r.ok) item.note += ' Miniature non envoyée (chaîne à vérifier chez YouTube).';
    } catch { item.note += ' Miniature non envoyée.'; }
  }
}

async function send(item) {
  const d = load();
  const it = d.items.find((i) => i.id === item.id);
  if (!it) throw nice('Élément introuvable.');
  if (it.state !== 'validated' && it.state !== 'error') throw nice("Rien ne part tant que tu n'as pas cliqué « Valider ».");
  if (it.platform !== 'youtube') throw nice("Seul YouTube est automatique. Pour ce compte, utilise le mode manuel puis « Marquer comme publié ».");
  it.state = 'sending'; it.error = ''; save(d);
  try {
    await sendYoutube(d, it);
    it.state = 'sent'; it.sentAt = new Date().toISOString(); it.error = '';
    recordInChannel(it);
  } catch (e) { it.state = 'error'; it.error = e.message; }
  save(d);
  return it;
}

// Garde l'adresse de la vidéo publiée dans la fiche du compte (page Chaînes).
function recordInChannel(it) {
  if (!it.url) return;
  const c = readJson(CHANNELS, null); if (!c) return;
  const ch = c.channels.find((x) => x.id === it.accountId); if (!ch) return;
  (ch.published ||= []).push({ url: it.url, title: it.title, date: (it.sentAt || new Date().toISOString()).slice(0, 10), project: it.project });
  writeJson(CHANNELS, c);
}

// Envoi automatique à l'heure prévue (serveur allumé) : uniquement des éléments déjà validés.
let busy = false;
setInterval(async () => {
  if (busy) return; busy = true;
  try {
    const d = load();
    if (!d.google.clientId || !fs.existsSync(TOKEN)) return;
    const due = d.items.find((i) => i.state === 'validated' && i.platform === 'youtube' && i.auto !== false && i.when && new Date(i.when).getTime() <= Date.now());
    if (due) await send(due);
  } catch {} finally { busy = false; }
}, 60000).unref();

function reveal(target) {
  if (!(target.startsWith(OUT) || target.startsWith(CLIP_PROJECTS)) || !fs.existsSync(target)) throw nice('Fichier introuvable.');
  spawn('explorer.exe', [`/select,"${target}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref();
}

export async function handlePublish(req, res, url, p, { send: reply, readBody }) {
  if (req.method === 'GET' && p === '/api/pub/state') { reply(res, 200, view(load())); return true; }
  if (req.method === 'GET' && p === '/api/pub/projects') { reply(res, 200, projects()); return true; }
  if (req.method === 'GET' && p === '/api/pub/oauth/callback') {
    const key = url.searchParams.get('state') || '';
    const st = oauthStates.get(key);
    const page = (m) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><meta charset="utf-8"><title>YouTube</title><body style="font-family:sans-serif;background:#0b0c1a;color:#eee;padding:40px"><h2>${m}</h2><p><a style="color:#f5c542" href="/publier">Retour à la page Publier</a></p>`); };
    if (!st) { page('Connexion expirée ou inconnue. Recommence depuis la page Publier.'); return true; }
    oauthStates.delete(key);
    if (url.searchParams.get('error')) { page('Google a refusé : ' + String(url.searchParams.get('error')).replace(/[<>&]/g, '')); return true; }
    try {
      const d = load();
      const j = await tokenCall({ code: url.searchParams.get('code') || '', client_id: d.google.clientId, client_secret: d.google.clientSecret, redirect_uri: st.redirect, grant_type: 'authorization_code', code_verifier: st.verifier });
      if (!j.refresh_token) throw nice("Google n'a pas donné de jeton durable. Retire l'accès dans ton compte Google puis recommence.");
      writeJson(TOKEN, { refresh_token: j.refresh_token, access_token: j.access_token, expires_at: Date.now() + (j.expires_in || 3000) * 1000 });
      page('Connecté à YouTube. Tu peux fermer cet onglet.');
    } catch (e) { page(String(e.message).replace(/[<>&]/g, '')); }
    return true;
  }
  if (req.method !== 'POST') return false;
  const body = await readBody(req);
  const fail = (m, c = 400) => { reply(res, c, { error: m }); return true; };
  try {
    const d = load();
    const item = body.id ? d.items.find((i) => i.id === body.id) : null;
    const needItem = () => { if (!item) throw nice('Élément introuvable.'); };
    const locked = () => { if (item.state === 'sent') throw nice('Déjà envoyé ou publié : plus modifiable.'); if (item.state === 'sending') throw nice('Envoi en cours.'); };

    if (p === '/api/pub/add') {
      const proj = projects().find((x) => x.id === body.project);
      if (!proj) return fail('Choisis une vidéo finie.');
      const ids = Array.isArray(body.accounts) ? body.accounts : [];
      const ch = readJson(CHANNELS, { channels: [] }).channels;
      const targets = ids.map((id) => ch.find((c) => c.id === id)).filter(Boolean);
      if (!targets.length) return fail('Choisis au moins un compte (page Chaînes pour en ajouter).');
      const title = String(body.title || '').trim().slice(0, 100);
      if (!title) return fail('Le titre est vide.');
      if (!WHEN.test(body.when || '')) return fail('Choisis une date et une heure.');
      for (const c of targets) d.items.push({ id: crypto.randomBytes(4).toString('hex'), project: proj.id, accountId: c.id, accountName: c.name, platform: c.platform, title, description: String(body.description || '').slice(0, 5000), when: body.when, state: 'draft', auto: true, created: new Date().toISOString() });
      save(d); reply(res, 200, view(d)); return true;
    }
    if (p === '/api/pub/update') {
      needItem(); locked();
      if (body.title !== undefined) { const t = String(body.title).trim().slice(0, 100); if (!t) return fail('Le titre est vide.'); item.title = t; }
      if (body.description !== undefined) item.description = String(body.description).slice(0, 5000);
      if (body.when !== undefined) { if (!WHEN.test(body.when)) return fail('Date ou heure invalide.'); item.when = body.when; }
      if (body.auto !== undefined) item.auto = !!body.auto;
      if (item.state === 'validated' || item.state === 'error') { item.state = 'draft'; item.error = ''; }   // toute modification demande une nouvelle validation
      save(d); reply(res, 200, view(d)); return true;
    }
    if (p === '/api/pub/validate') {
      needItem(); locked();
      const w = warnings(item, d.items, d.settings);
      if (w.length && !body.force) return fail(w.join(' ') + ' Clique « Valider quand même » pour passer outre.', 409);
      item.state = 'validated'; item.error = ''; item.validatedAt = new Date().toISOString();
      save(d); reply(res, 200, view(d)); return true;
    }
    if (p === '/api/pub/unvalidate') { needItem(); locked(); item.state = 'draft'; save(d); reply(res, 200, view(d)); return true; }
    if (p === '/api/pub/delete') { needItem(); if (item.state === 'sending') throw nice('Envoi en cours.'); d.items = d.items.filter((i) => i !== item); save(d); reply(res, 200, view(d)); return true; }
    if (p === '/api/pub/published') {
      needItem(); locked();
      const u = String(body.url || '').trim();
      if (u && !URLRE.test(u)) return fail("L'adresse de la vidéo publiée doit commencer par https://");
      item.state = 'sent'; item.manual = true; item.url = u; item.sentAt = new Date().toISOString(); item.error = ''; item.note = 'Publié à la main.';
      recordInChannel(item); save(d); reply(res, 200, view(d)); return true;
    }
    if (p === '/api/pub/send') { needItem(); const r = await send(item); reply(res, r.state === 'error' ? 502 : 200, r.state === 'error' ? { error: r.error } : view(load())); return true; }
    if (p === '/api/pub/reveal') {
      needItem();
      const proj = projects().find((x) => x.id === item.project);
      if (!proj) throw nice('Vidéo introuvable.');
      reveal(path.join(proj.dir, proj.file)); reply(res, 200, { ok: true }); return true;
    }
    if (p === '/api/pub/settings') {
      d.settings.minGapHours = Math.max(0, Math.min(72, +body.minGapHours || 0));
      d.settings.maxPerDay = Math.max(1, Math.min(20, Math.round(+body.maxPerDay || 1)));
      save(d); reply(res, 200, view(d)); return true;
    }
    if (p === '/api/pub/google/save') {
      const id = String(body.clientId || '').trim(), sec = String(body.clientSecret || '').trim();
      if (!/\.apps\.googleusercontent\.com$/.test(id)) return fail("L'identifiant client doit finir par .apps.googleusercontent.com (Google Cloud, étape 5 de PUBLIER-AUTO.md).");
      if (!sec) { if (!d.google.clientSecret) return fail('Colle aussi le code secret du client.'); } else d.google.clientSecret = sec;
      d.google.clientId = id; save(d); reply(res, 200, view(d)); return true;
    }
    if (p === '/api/pub/google/connect') {
      if (!d.google.clientId || !d.google.clientSecret) return fail("Colle d'abord l'identifiant client et le secret (PUBLIER-AUTO.md).");
      const state = crypto.randomBytes(12).toString('hex'), verifier = crypto.randomBytes(32).toString('base64url');
      const redirect = redirectOf(req.headers.host || '127.0.0.1:8800');
      oauthStates.set(state, { verifier, redirect }); setTimeout(() => oauthStates.delete(state), 600000).unref();
      const q = new URLSearchParams({ client_id: d.google.clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
      reply(res, 200, { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + q, redirect }); return true;
    }
    if (p === '/api/pub/google/disconnect') { try { fs.unlinkSync(TOKEN); } catch {} reply(res, 200, view(d)); return true; }
  } catch (e) { return fail(e.message); }
  return false;
}
