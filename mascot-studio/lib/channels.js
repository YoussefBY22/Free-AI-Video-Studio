// Page « Chaînes » : comptes, chiffres (yt-dlp, 0 token), historique, monétisation, conseils, point du jour parlé.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './pipeline.js';

// ---- Seuils de monétisation : à changer ici ----
export const THRESHOLDS = {
  youtube: { subs: 1000, views: 10_000_000, viewsDays: 90, viewsNew: 20_000_000, newFrom: '2027-02-01', hours: 4000 },
  tiktok: { subs: 10_000, views: 100_000, viewsDays: 30 },
};
const MAX_PER_ACCOUNT = 30;      // vidéos relues une par une
const DELAY_MS = 1500;           // pause entre deux requêtes
const DATA = path.join(ROOT, 'data');
const CHANNELS = path.join(DATA, 'channels.json');
const HISTORY = path.join(DATA, 'channels-history.json');
const AUDIO = path.join(ROOT, 'cache', 'channels');
const PLATFORMS = ['youtube', 'tiktok', 'instagram', 'facebook'];

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1)); };
const today = () => new Date().toISOString().slice(0, 10);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => (v === '' || v == null || isNaN(+v) ? null : Math.max(0, Math.round(+v)));
const dayDiff = (a, b) => Math.round((new Date(a) - new Date(b)) / 864e5);

const load = () => readJson(CHANNELS, { channels: [] });
const save = (d) => writeJson(CHANNELS, d);

function ytdlp(args, timeout = 150000) {
  return new Promise((resolve, reject) => {
    const p = spawn('yt-dlp', ['--no-warnings', '--ignore-no-formats-error', ...args], { windowsHide: true });
    let out = '', err = '';
    const t = setTimeout(() => { p.kill(); reject(new Error('Délai dépassé')); }, timeout);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(t); reject(e); });
    p.on('close', (code) => {
      clearTimeout(t);
      if (out.trim()) { try { return resolve(JSON.parse(out)); } catch {} }
      reject(new Error((err.trim().split('\n').pop() || `yt-dlp code ${code}`).slice(0, 220)));
    });
  });
}
const isoDate = (s) => (/^\d{8}$/.test(s || '') ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : (typeof s === 'number' ? new Date(s * 1000).toISOString().slice(0, 10) : null));

// Lit un compte public : liste plate, puis une passe par vidéo (les plus récentes) pour la date et les j'aime.
async function collect(ch) {
  const base = ch.url.replace(/\/+$/, '').replace(/\/(shorts|videos)$/, '');
  const tabs = ch.platform === 'youtube' ? [[base + '/shorts', true], [base + '/videos', false]] : [[base, false]];
  const map = new Map();
  let subs = null, lastErr = null;
  for (const [u, short] of tabs) {
    try {
      const j = await ytdlp(['--flat-playlist', '--playlist-end', '60', '-J', u]);
      if (j?.channel_follower_count != null) subs = j.channel_follower_count;
      for (const e of j?.entries || []) {
        if (!e?.id) continue;
        const o = map.get(e.id) || { id: e.id, url: e.url || e.webpage_url || (ch.platform === 'youtube' ? `https://www.youtube.com/watch?v=${e.id}` : null) };
        Object.assign(o, { title: e.title || o.title || e.id, views: e.view_count ?? o.views ?? null, date: isoDate(e.upload_date) || isoDate(e.timestamp) || o.date || null, likes: e.like_count ?? o.likes ?? null });
        if (short) o.short = true;
        map.set(e.id, o);
      }
    } catch (e) { lastErr = e; }
    await wait(DELAY_MS);
  }
  if (!map.size) throw new Error(lastErr ? lastErr.message : 'Aucune vidéo publique trouvée (connexion peut-être demandée : saisie à la main possible)');
  const vids = [...map.values()];
  for (const v of vids.slice(0, MAX_PER_ACCOUNT)) {
    if (!v.url || (v.date && v.likes != null && v.views != null && subs != null)) continue;
    try {
      const j = await ytdlp(['--skip-download', '--no-playlist', ...(ch.platform === 'youtube' ? ['--extractor-args', 'youtube:skip=dash,hls,translated_subs'] : []), '-J', v.url], 90000);
      v.views = j.view_count ?? v.views; v.likes = j.like_count ?? v.likes; v.title = j.title || v.title;
      v.date = isoDate(j.upload_date) || isoDate(j.timestamp) || v.date;
      if (j?.channel_follower_count != null) subs = j.channel_follower_count;
    } catch {}
    await wait(DELAY_MS);
  }
  vids.forEach((v) => delete v.url);
  vids.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return { subs, videos: vids };
}

// ---- Relevé : un compte à la fois ----
const job = { running: false, queue: [], current: null, startedAt: null };
function snapshotWrite(ch, patch) {
  const h = readJson(HISTORY, {});
  const day = (h[ch.id] ||= {});
  day[today()] = { ...(day[today()] || {}), ...patch };
  writeJson(HISTORY, h);
}
async function runQueue() {
  if (job.running) return;
  job.running = true; job.startedAt = Date.now();
  try {
    while (job.queue.length) {
      const id = job.queue.shift();
      const d = load(); const ch = d.channels.find((c) => c.id === id);
      if (!ch) continue;
      job.current = ch.name;
      let status;
      try {
        const r = await collect(ch);
        const total = r.videos.some((v) => v.views != null) ? r.videos.reduce((s, v) => s + (v.views || 0), 0) : null;
        snapshotWrite(ch, { subs: r.subs, views: total, videos: r.videos, at: new Date().toISOString() });
        status = { at: new Date().toISOString(), ok: true, msg: `${r.videos.length} vidéos lues` };
      } catch (e) { status = { at: new Date().toISOString(), ok: false, msg: e.message }; }
      const d2 = load(); const c2 = d2.channels.find((c) => c.id === id);
      if (c2) { c2.status = status; save(d2); }
    }
  } finally { job.running = false; job.current = null; }
}
function enqueue(ids) {
  const cur = load().channels;
  for (const id of ids) if (!job.queue.includes(id) && job.current !== cur.find((c) => c.id === id)?.name) job.queue.push(id);
  runQueue();
}
function dailyCheck() {
  const due = load().channels.filter((c) => c.url && (c.status?.at || '').slice(0, 10) !== today()).map((c) => c.id);
  if (due.length && !job.running) enqueue(due);
}
if (!globalThis.__chanTimer) {
  globalThis.__chanTimer = setInterval(dailyCheck, 3600e3); globalThis.__chanTimer.unref?.();
  const t = setTimeout(dailyCheck, 60e3); t.unref?.();
}

// ---- Calculs ----
const fmt = (n) => (n == null ? '—' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.0', '') + ' M' : n >= 1e4 ? Math.round(n / 1e3) + ' k' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + ' k' : String(n));

function metrics(ch, hist) {
  const dates = Object.keys(hist || {}).sort();
  const autoDates = dates.filter((x) => hist[x].videos);
  const last = autoDates.length ? hist[autoDates[autoDates.length - 1]] : null;
  const vids = last?.videos || [];
  const m = ch.manual || {};
  const t = THRESHOLDS[ch.platform];
  const days = t?.viewsDays || 30;
  const now = today();
  const sumSince = (n) => vids.filter((v) => v.date && dayDiff(now, v.date) < n).reduce((s, v) => s + (v.views || 0), 0);
  const autoViews = vids.reduce((s, v) => s + (v.views || 0), 0);
  const likesKnown = vids.some((v) => v.likes != null);
  const views = m.views ?? (vids.length ? autoViews : null);
  const likes = m.likes ?? (likesKnown ? vids.reduce((s, v) => s + (v.likes || 0), 0) : null);
  const subs = m.subs ?? last?.subs ?? null;
  const viewsPeriod = m.vper ?? (vids.length ? sumSince(days) : null);
  // vues des 7 derniers jours : écart entre deux relevés si possible, sinon vidéos publiées dans la semaine
  let v7 = vids.length ? sumSince(7) : null;
  const old = [...dates].reverse().find((x) => dayDiff(now, x) >= 6 && hist[x].views != null);
  if (old && views != null) v7 = Math.max(0, views - hist[old].views);
  const series = dates.filter((x) => hist[x].views != null).map((x) => [x, hist[x].views]);
  if (views != null) { const i = series.findIndex((s) => s[0] === now); if (i >= 0) series[i][1] = views; else series.push([now, views]); }
  const best = vids.filter((v) => v.views != null).sort((a, b) => b.views - a.views)[0] || null;
  return { subs, views, likes, v7, viewsPeriod, periodDays: days, best, series, videos: vids, lastVideo: vids.find((v) => v.date)?.date || null, count: vids.length, updated: last?.at || null, hasData: !!vids.length || m.views != null || m.subs != null };
}
function advice(ch, m) {
  const out = [];
  if (m.lastVideo) {
    const gap = dayDiff(today(), m.lastVideo);
    if (gap >= 3) out.push({ k: 0, text: `Aucune vidéo depuis ${gap} jours sur ${ch.name}.` });
  }
  const withViews = m.videos.filter((v) => v.views != null);
  if (withViews.length >= 5 && m.best) {
    const others = withViews.filter((v) => v.id !== m.best.id);
    const avg = others.reduce((s, v) => s + v.views, 0) / others.length;
    if (avg > 0 && m.best.views >= 3 * avg) out.push({ k: 1, text: `« ${m.best.title.slice(0, 50)} » fait ${(m.best.views / avg).toFixed(1).replace('.0', '')}× la moyenne de ${ch.name} : refais ce format.` });
  }
  if (ch.platform === 'youtube' && m.viewsPeriod != null && m.videos.length) {
    const t = THRESHOLDS.youtube;
    const rate = m.videos.filter((v) => v.date && dayDiff(today(), v.date) < 30).reduce((s, v) => s + (v.views || 0), 0) / 30;
    const need = t.views - m.viewsPeriod;
    if (need <= 0) out.push({ k: 2, text: `${ch.name} a dépassé ${fmt(t.views)} vues en ${t.viewsDays} jours.` });
    else if (rate > 0 && rate * t.viewsDays >= t.views) {
      const d = new Date(Date.now() + (need / rate) * 864e5).toISOString().slice(0, 10);
      out.push({ k: 2, text: `${ch.name} : à ce rythme (${fmt(Math.round(rate))} vues/jour), objectif 90 jours atteint vers le ${d.split('-').reverse().join('/')}${d > t.newFrom ? ' (après le 1er février)' : ''}.` });
    } else out.push({ k: 2, text: `${ch.name} : à ce rythme (${fmt(Math.round(rate))} vues/jour), objectif 90 jours pas atteint avant le 1er février.` });
  }
  return out;
}

function fullState() {
  const d = load(); const h = readJson(HISTORY, {});
  const channels = d.channels.map((ch) => {
    const m = metrics(ch, h[ch.id]);
    return { ...ch, m, advice: advice(ch, m) };
  });
  const tips = channels.flatMap((c) => c.advice).sort((a, b) => a.k - b.k).slice(0, 3).map((t) => t.text);
  return { channels, advice: tips, thresholds: THRESHOLDS, today: today(), job: { running: job.running, current: job.current, waiting: job.queue.length }, platforms: PLATFORMS };
}

// ---- Point du jour ----
function briefing(lang, only) {
  const d = load(); const h = readJson(HISTORY, {});
  const fr = lang !== 'en';
  const list = d.channels.filter((c) => !only || only === c.id || only === c.category || only === c.platform);
  if (!list.length) return fr ? 'Aucun compte pour le moment. Ajoute un compte dans la page Chaînes.' : 'No account yet. Add one on the Channels page.';
  let gain = 0, subs = 0, known = 0, bestName = null, bestGain = -1, bestVid = null;
  for (const ch of list) {
    const hist = h[ch.id] || {}; const ds = Object.keys(hist).filter((x) => hist[x].views != null).sort();
    const m = metrics(ch, hist);
    subs += m.subs || 0;
    if (ds.length >= 2) { const g = Math.max(0, hist[ds[ds.length - 1]].views - hist[ds[ds.length - 2]].views); gain += g; known++; if (g > bestGain) { bestGain = g; bestName = ch.name; } }
    if (m.best && (!bestVid || m.best.views > bestVid.views)) bestVid = { ...m.best, ch: ch.name };
  }
  const days = Math.max(0, dayDiff('2027-02-01', today()));
  // nombres dits proprement : « 2,6 millions », « 12 400 » (et non 2640000)
  const n = (x) => { x = +x || 0; if (x >= 1e6) return fr ? `${(x / 1e6).toFixed(1).replace('.', ',').replace(',0', '')} millions` : `${(x / 1e6).toFixed(1).replace('.0', '')} million`; return x.toLocaleString(fr ? 'fr-FR' : 'en-US'); };
  const p = [];
  if (fr) {
    p.push(`Bonjour. Voici le point du jour sur ${list.length} compte${list.length > 1 ? 's' : ''}.`);
    p.push(known ? `Depuis le relevé précédent, tu as gagné ${n(gain)} vues, et le meilleur compte est ${bestName}, avec ${n(bestGain)}.` : `Il n'y a pas encore deux relevés, donc pas de comparaison.`);
    p.push(`Tu as ${n(subs)} abonnés au total.${bestVid ? ` Ta meilleure vidéo est « ${bestVid.title} » sur ${bestVid.ch}, avec ${n(bestVid.views)} vues.` : ''}`);
    p.push(`Il reste ${days} jours avant le premier février 2027.`);
  } else {
    p.push(`Good morning. Here is today's update across ${list.length} account${list.length > 1 ? 's' : ''}.`);
    p.push(known ? `Since the previous reading you gained ${n(gain)} views, and the best account is ${bestName}, with ${n(bestGain)}.` : `There are not two readings yet, so no comparison.`);
    p.push(`You have ${n(subs)} subscribers in total.${bestVid ? ` Your best video is "${bestVid.title}" on ${bestVid.ch}, with ${n(bestVid.views)} views.` : ''}`);
    p.push(`${days} days remain before February first, 2027.`);
  }
  return p.join(' ');
}
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true }); let err = '';
    p.stderr.on('data', (x) => { err += x; });
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(err.slice(-300) || 'code ' + c))));
  });
}
async function speak(lang, only) {
  const text = briefing(lang, only);
  fs.mkdirSync(AUDIO, { recursive: true });
  const voice = lang === 'en' ? 'en-US-AndrewNeural' : 'fr-FR-HenriNeural';
  const key = crypto.createHash('sha1').update(voice + text).digest('hex').slice(0, 12);
  const mp3 = path.join(AUDIO, `point-${key}.mp3`);
  if (!fs.existsSync(mp3) || fs.statSync(mp3).size < 500) {
    const jf = path.join(AUDIO, `job-${key}.json`), of = path.join(AUDIO, `out-${key}.json`);
    writeJson(jf, [{ i: 0, text, voice, rate: '+0%', pitch: '+0Hz', out: mp3 }]);
    await run('python', [path.join(ROOT, 'tts.py'), jf, of]);
    const r = readJson(of, {})['0'];
    for (const f of [jf, of]) { try { fs.unlinkSync(f); } catch {} }
    if (!r?.ok || !fs.existsSync(mp3)) throw new Error("La voix en ligne n'a pas répondu. Réessaie dans un instant.");
  }
  return { text, url: `/api/chan/audio/point-${key}.mp3` };
}

// ---- Routes ----
const URLRE = /^https?:\/\/\S+$/i;
export async function handleChannels(req, res, url, p, { send, readBody }) {
  if (req.method === 'GET' && p === '/api/chan/state') { send(res, 200, fullState()); return true; }
  if (req.method === 'GET' && p === '/api/chan/briefing') { send(res, 200, { text: briefing(url.searchParams.get('lang') === 'en' ? 'en' : 'fr', url.searchParams.get('only') || null) }); return true; }
  if (req.method === 'GET' && p.startsWith('/api/chan/audio/')) {
    const name = path.basename(p);
    const f = path.join(AUDIO, name);
    if (!/^point-[0-9a-f]{12}\.mp3$/.test(name) || !fs.existsSync(f)) { send(res, 404, { error: 'Introuvable' }); return true; }
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': fs.statSync(f).size, 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
    return true;
  }
  if (req.method !== 'POST') return false;
  const body = await readBody(req);
  try {
    if (p === '/api/chan/save') {
      const name = String(body.name || '').trim().slice(0, 60);
      if (!name) { send(res, 400, { error: 'Donne un nom au compte.' }); return true; }
      if (!PLATFORMS.includes(body.platform)) { send(res, 400, { error: 'Plateforme inconnue.' }); return true; }
      const u = String(body.url || '').trim();
      if (u && !URLRE.test(u)) { send(res, 400, { error: "L'adresse doit commencer par https://" }); return true; }
      const d = load();
      let ch = body.id ? d.channels.find((c) => c.id === body.id) : null;
      if (!ch) { ch = { id: crypto.randomBytes(4).toString('hex') }; d.channels.push(ch); }
      Object.assign(ch, { name, platform: body.platform, url: u, category: String(body.category || '').trim().slice(0, 50), created: /^\d{4}-\d{2}-\d{2}$/.test(body.created || '') ? body.created : (ch.created || today()) });
      save(d);
      send(res, 200, { ok: true, id: ch.id }); return true;
    }
    if (p === '/api/chan/delete') {
      const d = load(); d.channels = d.channels.filter((c) => c.id !== body.id); save(d);
      const h = readJson(HISTORY, {}); delete h[body.id]; writeJson(HISTORY, h);
      send(res, 200, { ok: true }); return true;
    }
    if (p === '/api/chan/manual') {
      const d = load(); const ch = d.channels.find((c) => c.id === body.id);
      if (!ch) { send(res, 404, { error: 'Compte introuvable' }); return true; }
      ch.manual = { subs: num(body.subs), views: num(body.views), likes: num(body.likes), vper: num(body.vper), hours: num(body.hours), at: today() };
      save(d);
      const m = metrics(ch, readJson(HISTORY, {})[ch.id]);
      snapshotWrite(ch, { views: m.views, subs: m.subs, manual: true });
      send(res, 200, { ok: true }); return true;
    }
    if (p === '/api/chan/refresh') {
      const d = load();
      const ids = body.id ? [body.id] : d.channels.filter((c) => c.url).map((c) => c.id);
      enqueue(ids);
      send(res, 200, { ok: true, queued: ids.length }); return true;
    }
    if (p === '/api/chan/speak') { send(res, 200, await speak(body.lang === 'en' ? 'en' : 'fr', body.only || null)); return true; }
  } catch (e) { send(res, 500, { error: e.message }); return true; }
  return false;
}
