// Serveur local du studio : interface + scene + API. Aucune dependance reseau hormis la voix.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, OUT, build, render, remix, edit, caption, sacredSign, cloneReady, makeCover, coverText, findMusic } from './lib/pipeline.js';
import { direct } from './lib/director.js';
import { catalog, sample, SAMPLE_DIR } from './lib/voices.js';
import { handleClip } from './lib/clip.js';
import { handleLibrary } from './lib/library.js';
import { handleAuto } from './lib/auto.js';
import { handleChannels } from './lib/channels.js';
import { handleBible } from './lib/bible.js';
import { handleVocaux } from './lib/vocal.js';
import { handleJeu } from './lib/jeu.js';
import { handlePublish } from './lib/publish.js';
import { handlePages } from './lib/pages.js';
import { handleScript } from './lib/script.js';
import { STYLES } from './lib/styles.js';

const PUBLIC = path.join(ROOT, 'public');
const VENDOR = path.join(ROOT, 'node_modules');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const jobs = new Map();
let busy = false;
globalThis.studioBusy = () => busy;

function send(res, code, body, type = 'application/json') {
  if (res.headersSent) { try { res.end(); } catch {} return; }
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}
// fichiers en cours d'envoi (lecteurs video des pages) : Windows interdit de supprimer un dossier dont un fichier est ouvert,
// la suppression les ferme d'abord (lib/library.js)
globalThis.__openStreams ||= new Set();
function track(st, file) { const e = { st, file }; globalThis.__openStreams.add(e); st.on('close', () => globalThis.__openStreams.delete(e)); return st; }
function serveFile(req, res, base, rel) {
  const file = path.resolve(base, '.' + path.posix.normalize('/' + rel));
  if (!file.startsWith(base) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Introuvable' });
  const size = fs.statSync(file).size;
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (range) {
    const start = range[1] ? parseInt(range[1], 10) : 0;
    const end = range[2] ? Math.min(parseInt(range[2], 10), size - 1) : size - 1;
    if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
    return track(fs.createReadStream(file, { start, end }), file).on('error', () => res.destroy()).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' });
  track(fs.createReadStream(file), file).on('error', () => res.destroy()).pipe(res);
}
const readBody = (req) => new Promise((resolve, reject) => {
  let b = '';
  req.on('data', (d) => { b += d; if (b.length > 15e6) reject(new Error('Trop long')); });
  req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
});

function listVideos() {
  if (!fs.existsSync(OUT)) return [];
  return fs.readdirSync(OUT).flatMap((id) => {
    const dir = path.join(OUT, id);
    if (!fs.statSync(dir).isDirectory()) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.mp4')).map((f) => ({ id, file: `/output/${id}/${f}`, name: f, time: fs.statSync(path.join(dir, f)).mtimeMs }));
  }).sort((a, b) => b.time - a.time).slice(0, 30);
}

export function start(port = 8800) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = decodeURIComponent(url.pathname);
    try {
      if (p.startsWith('/api/clip/') || p.startsWith('/clipfiles/') || p.startsWith('/sounds/') || p.startsWith('/images/')) {
        if (await handleClip(req, res, url, p, { send, serveFile, readBody })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (p === '/voix/jeu' || p.startsWith('/api/jeu') || p.startsWith('/banc/')) {
        if (await handleJeu(req, res, url, p, { send, readBody, serveFile })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (p === '/voix/creer' || p.startsWith('/api/vocaux') || p.startsWith('/vocaux/') || p.startsWith('/api/voix/')) {
        if (await handleVocaux(req, res, url, p, { send, readBody, serveFile })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (p.startsWith('/api/auto/')) {
        if (await handleAuto(req, res, url, p, { send, readBody })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (p.startsWith('/api/script/')) {
        if (await handleScript(req, res, url, p, { send, readBody })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (p.startsWith('/api/sons/') || p.startsWith('/api/skills/')) {
        if (await handlePages(req, res, url, p, { send, readBody })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (p.startsWith('/api/pub/')) {
        if (await handlePublish(req, res, url, p, { send, readBody })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (p.startsWith('/api/bible/')) {
        if (await handleBible(req, res, url, p, { send, readBody, serveFile })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (p.startsWith('/api/chan/')) {
        if (await handleChannels(req, res, url, p, { send, readBody })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (p.startsWith('/api/lib/')) {
        if (await handleLibrary(req, res, url, p, { send, readBody, serveFile })) return;
        return send(res, 404, { error: 'Introuvable' });
      }
      if (req.method === 'GET') {
        if (p === '/') return serveFile(req, res, PUBLIC, 'home.html');
        if (p === '/mascotte') return serveFile(req, res, PUBLIC, 'ui.html');
        // l'editeur a ete retire (trop lourd pour le PC) : on ouvre la fiche de la video a la place
        if (p === '/modifier') { const id = url.searchParams.get('id'); res.writeHead(302, { Location: '/mascotte' + (id ? '?v=' + encodeURIComponent(id) : '') }); return res.end(); }
        if (p === '/voix/son') return serveFile(req, res, PUBLIC, 'sons.html');
        if (p === '/skills') return serveFile(req, res, PUBLIC, 'skills.html');
        if (p === '/clipping') return serveFile(req, res, PUBLIC, 'clip.html');
        if (p === '/assemblage') return serveFile(req, res, PUBLIC, 'assemble.html');
        if (p === '/auto') return serveFile(req, res, PUBLIC, 'auto.html');
        if (p === '/publier') return serveFile(req, res, PUBLIC, 'publish.html');
        if (p === '/chaines') return serveFile(req, res, PUBLIC, 'channels.html');
        if (p.startsWith('/chaines/') && /^[a-z0-9-]+$/i.test(p.slice(9))) return serveFile(req, res, PUBLIC, 'bible.html');
        if (p === '/voix') return serveFile(req, res, PUBLIC, 'voices.html');
        if (p.startsWith('/cache/voices/')) return serveFile(req, res, SAMPLE_DIR, p.slice('/cache/voices/'.length));
        if (p === '/styles') return serveFile(req, res, PUBLIC, 'styles.html');
        if (p.startsWith('/vendor/three/')) return serveFile(req, res, path.join(VENDOR, 'three'), p.slice('/vendor/three/'.length));
        if (p.startsWith('/output/')) return serveFile(req, res, OUT, p.slice('/output/'.length));
        if (p.startsWith('/scripts/')) return serveFile(req, res, path.join(ROOT, 'scripts'), p.slice('/scripts/'.length));
        // toutes les demandes et notes en attente pour Claude, projet par projet
        if (p === '/api/requests/pending') {
          const videos = [];
          for (const id of fs.existsSync(OUT) ? fs.readdirSync(OUT) : []) {
            const f = path.join(OUT, id, 'demandes.json'); if (!fs.existsSync(f)) continue;
            let list = []; try { list = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
            const items = list.map((r, i) => ({ i, ...r })).filter((r) => r.state === 'en attente');
            if (items.length) { let title = id; try { title = JSON.parse(fs.readFileSync(path.join(OUT, id, 'storyboard.json'), 'utf8')).title || id; } catch {} videos.push({ id, title, count: items.length, items }); }
          }
          return send(res, 200, { total: videos.reduce((n, v) => n + v.count, 0), videos });
        }
        if (p === '/api/styles') return send(res, 200, STYLES);
        if (p === '/api/videos') return send(res, 200, listVideos());
        if (p === '/api/voices') return send(res, 200, catalog());   // 09/12 : sa voix clonée est retirée (décision de Youssef)
        if (p.startsWith('/api/job/')) return send(res, 200, jobs.get(p.slice(9)) || { state: 'unknown' });
        return serveFile(req, res, PUBLIC, p.slice(1));
      }
      // enregistrement de voix envoye par l'editeur (micro ou fichier) : le son brut, garde dans le dossier du projet
      if (req.method === 'POST' && p === '/api/project/upload') {
        const id = String(url.searchParams.get('id') || ''), ext = String(url.searchParams.get('ext') || '').toLowerCase();
        if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(path.join(OUT, id, 'storyboard.json'))) return send(res, 404, { error: 'Projet introuvable' });
        if (!['webm', 'ogg', 'opus', 'mp3', 'wav', 'm4a', 'mp4', 'aac'].includes(ext)) return send(res, 400, { error: 'Format audio non reconnu (mp3, wav, m4a, webm, ogg).' });
        const chunks = []; let size = 0;
        for await (const c of req) { size += c.length; if (size > 80e6) return send(res, 413, { error: 'Enregistrement trop lourd (80 Mo au plus).' }); chunks.push(c); }
        if (size < 2000) return send(res, 400, { error: 'Enregistrement vide.' });
        for (const f of fs.readdirSync(path.join(OUT, id))) if (/^rec_\d+\.\w+$/.test(f)) { try { fs.unlinkSync(path.join(OUT, id, f)); } catch {} }   // un seul enregistrement garde : le disque est presque plein
        const file = `rec_${Date.now()}.${ext}`;
        fs.writeFileSync(path.join(OUT, id, file), Buffer.concat(chunks));
        return send(res, 200, { file, size });
      }
      // dictee vocale : le son brut du micro est transcrit par Whisper sur le PC (0 token, rien ne sort du PC)
      if (req.method === 'POST' && p === '/api/dictee') {
        const chunks = []; let size = 0;
        for await (const c of req) { size += c.length; if (size > 30e6) return send(res, 413, { error: 'Enregistrement trop long.' }); chunks.push(c); }
        if (size < 1500) return send(res, 400, { error: 'Enregistrement vide : parle un peu plus longtemps.' });
        const ext = String(url.searchParams.get('ext') || 'webm').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'webm';
        const dd = path.join(ROOT, 'cache', 'dictee'); fs.mkdirSync(dd, { recursive: true });
        const base = path.join(dd, `d_${Date.now()}`), inF = `${base}.${ext}`, outF = `${base}.json`;
        fs.writeFileSync(inF, Buffer.concat(chunks));
        try {
          await new Promise((ok, ko) => { const ch = spawn('python', [path.join(ROOT, 'dictee.py'), inF, outF], { windowsHide: true }); let err = ''; ch.stderr.on('data', (d) => (err += d)); ch.on('error', ko); ch.on('close', (c) => (c === 0 ? ok() : ko(new Error('Transcription impossible : ' + err.trim().split(/\r?\n/).pop())))); });
          return send(res, 200, JSON.parse(fs.readFileSync(outF, 'utf8')));
        } catch (e) { return send(res, 500, { error: e.message }); }
        finally { for (const f of [inF, outF]) { try { fs.unlinkSync(f); } catch {} } }
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        if (p === '/api/voices/sample') { try { return send(res, 200, await sample(String(body.id || ''))); } catch (e) { return send(res, 400, { error: e.message }); } }
        if (p === '/api/direct') return send(res, 200, { script: direct(String(body.text || ''), ['stick', 'motion', 'board', 'toon', 'tooncolor', 'story', 'silent', 'silent2', 'pixel', 'diorama', 'cinema'].includes(body.style) ? body.style : 'blocks') });
        if (p === '/api/build') return send(res, 200, await build(String(body.script || ''), () => {}, { by: body.by === 'auto' ? 'auto' : 'toi', free: String(body.free || '').slice(0, 20000), vocal: body.vocal ? String(body.vocal) : '' }));
        if (p === '/api/project/save') {
          const id = String(body.id || '');
          const file = path.join(OUT, id, 'storyboard.json');
          if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(file)) return send(res, 404, { error: 'Projet introuvable' });
          const sb = JSON.parse(fs.readFileSync(file, 'utf8'));
          sb.sfxUser = (Array.isArray(body.sfxUser) ? body.sfxUser : []).slice(0, 60).map((s) => ({ file: String(s.file).replace(/\\/g, '/').replace(/\.\.+/g, '').replace(/^\/+/, ''), at: Math.max(0, +s.at || 0), volume: Math.max(0, Math.min(2, +s.volume || 0.8)), dur: Math.max(0, +s.dur || 0) }));
          sb.cuts = (Array.isArray(body.cuts) ? body.cuts : []).map((c) => [Math.max(0, +c[0] || 0), Math.min(sb.duration, +c[1] || 0)]).filter((c) => c[1] - c[0] > 0.03).sort((a, b) => a[0] - b[0]);
          for (const fx of Array.isArray(body.fixes) ? body.fixes : []) {
            const w = sb.lines[fx.line]?.words?.[fx.word];
            if (w) w.w = String(fx.w ?? '').slice(0, 40);
          }
          // sous-titres libres : du texte affiche sans voix, entre deux instants
          if (Array.isArray(body.captions)) sb.captions = body.captions.slice(0, 80).filter((c) => String(c.text || '').trim()).map((c) => caption(c.text, Math.min(sb.duration, +c.s || 0), Math.min(sb.duration, +c.e || 0))).sort((a, b) => a.s - b.s);
          // musique de fond : { name, volume 0-100 } ou null pour l'enlever (appliquee par le remixage, sans refaire la voix)
          if (body.music !== undefined) {
            if (body.music && findMusic(body.music.name)) sb.music = { name: String(body.music.name), volume: Math.max(0, Math.min(100, +body.music.volume || 25)) };
            else delete sb.music;
          }
          fs.writeFileSync(file, JSON.stringify(sb, null, 1));
          await remix(id);
          return send(res, 200, { ok: true });
        }
        // couverture : texte d'accroche, case « au debut de la video », et « refaire » l'image cover.jpg (navigateur sans fenetre + ffmpeg, 0 token)
        if (p === '/api/project/cover') {
          const id = String(body.id || ''), file = path.join(OUT, id, 'storyboard.json');
          if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(file)) return send(res, 404, { error: 'Projet introuvable' });
          const sb = JSON.parse(fs.readFileSync(file, 'utf8'));
          if (body.text !== undefined) { const t = String(body.text).replace(/\s+/g, ' ').trim().slice(0, 80); if (t) sb.cover = t; else delete sb.cover; }
          if (body.start !== undefined) sb.coverStart = !!body.start;
          fs.writeFileSync(file, JSON.stringify(sb, null, 1));
          if (body.make) { try { await makeCover(id); } catch (e) { return send(res, 400, { error: e.message }); } }
          return send(res, 200, { ok: true, text: coverText(sb), start: sb.coverStart ?? null, exists: fs.existsSync(path.join(OUT, id, 'cover.jpg')) });
        }
        // « relu par moi » : obligatoire avant le rendu final d'une video qui contient un verset ou un hadith
        if (p === '/api/project/review') {
          const id = String(body.id || ''), file = path.join(OUT, id, 'storyboard.json');
          if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(file)) return send(res, 404, { error: 'Projet introuvable' });
          const sb = JSON.parse(fs.readFileSync(file, 'utf8'));
          if (body.ok) sb.reviewed = sacredSign(sb); else delete sb.reviewed;
          fs.writeFileSync(file, JSON.stringify(sb, null, 1));
          return send(res, 200, { ok: true, reviewed: !!sb.reviewed });
        }
        // demandes de modification a Claude : rangees dans le projet, traitees a la session suivante (l'interface ne consomme aucun token)
        if (p === '/api/project/request') {
          const id = String(body.id || ''), dir = path.join(OUT, id), f = path.join(dir, 'demandes.json');
          if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(dir)) return send(res, 404, { error: 'Projet introuvable' });
          const list = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
          if (body.remove !== undefined) list.splice(body.remove | 0, 1);
          else if (body.text) {
            const note = body.kind === 'note', has = (v) => v !== undefined && v !== null && v !== '';
            list.push({ ...(note ? { kind: 'note' } : {}), ...(!note || has(body.from) ? { from: +body.from || 0 } : {}), ...(!note || has(body.to) ? { to: +body.to || 0 } : {}), text: String(body.text).slice(0, 2000), date: new Date().toISOString(), state: 'en attente' });
          }
          fs.writeFileSync(f, JSON.stringify(list, null, 1));
          return send(res, 200, { list });
        }
        // dossier pour le montage dans un autre logiciel (OpenShot, CapCut, DaVinci) : video, voix + sons, sous-titres .srt
        if (p === '/api/project/export') {
          const id = String(body.id || ''), dir = path.join(OUT, id), sbf = path.join(dir, 'storyboard.json');
          if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(sbf)) return send(res, 404, { error: 'Projet introuvable' });
          const sb = JSON.parse(fs.readFileSync(sbf, 'utf8')), ex = path.join(dir, 'pour-montage');
          fs.mkdirSync(ex, { recursive: true });
          const vids = fs.readdirSync(dir).filter((f) => f.endsWith('.mp4')).sort((a, b) => (/_final/.test(b) - /_final/.test(a)));
          if (vids[0]) fs.copyFileSync(path.join(dir, vids[0]), path.join(ex, 'video.mp4'));
          if (fs.existsSync(path.join(dir, 'cover.jpg'))) fs.copyFileSync(path.join(dir, 'cover.jpg'), path.join(ex, 'cover.jpg'));
          if (fs.existsSync(path.join(dir, 'audio.m4a'))) fs.copyFileSync(path.join(dir, 'audio.m4a'), path.join(ex, 'voix-et-sons.m4a'));
          const ts = (t) => { const ms = Math.round(t * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s2 = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s2).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
          const srt = sb.lines.filter((l) => l.text && !/^\*.*\*$/.test(l.text)).map((l, i) => `${i + 1}\n${ts(l.start)} --> ${ts(l.end)}\n${l.text}\n`).join('\n');
          fs.writeFileSync(path.join(ex, 'sous-titres.srt'), srt);
          fs.writeFileSync(path.join(ex, 'LISEZ-MOI.txt'), [
            'Pour monter cette video dans OpenShot (gratuit, openshot.org), CapCut ou DaVinci Resolve :',
            '1. Importe video.mp4 (image + sous-titres incrustes).',
            '2. voix-et-sons.m4a contient la voix et les bruitages seuls, pour regler leur volume ou ajouter une musique dessous.',
            '3. sous-titres.srt contient les repliques avec leur minutage.',
            'La video finale reste a sa place ; ce dossier est une copie.', ''].join('\r\n'));
          return send(res, 200, { dir: ex, files: fs.readdirSync(ex), note: vids[0] ? '' : 'pas encore de video rendue : lance un rendu puis exporte a nouveau' });
        }
        // retouches de structure : supprimer ou inserer un plan, ajouter ou refaire une voix (sur le PC, 0 token)
        if (p === '/api/project/edit') {
          const id = String(body.id || '');
          if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(path.join(OUT, id, 'storyboard.json'))) return send(res, 404, { error: 'Projet introuvable' });
          if (busy) return send(res, 409, { error: 'Un rendu ou une retouche est deja en cours.' });
          busy = true;
          try { return send(res, 200, await edit(id, body)); } finally { busy = false; }
        }
        if (p === '/api/render') {
          if (busy) return send(res, 409, { error: 'Un rendu est deja en cours.' });
          const id = String(body.id || '');
          if (!fs.existsSync(path.join(OUT, id, 'storyboard.json'))) return send(res, 404, { error: 'Projet introuvable' });
          const job = { state: 'running', progress: 0 };
          const jid = id + '-' + Date.now();
          jobs.set(jid, job);
          busy = true;
          render(id, { quality: body.quality === 'final' ? 'final' : 'draft', ...(body.cover !== undefined ? { cover: !!body.cover } : {}), port: server.address().port, onProgress: (k) => (job.progress = k) })
            .then((r) => Object.assign(job, { state: 'done', progress: 1, url: `/output/${id}/${path.basename(r.file)}`, seconds: r.seconds, encoder: r.encoder, note: r.note }))
            .catch((e) => Object.assign(job, { state: 'error', error: e.message }))
            .finally(() => (busy = false));
          return send(res, 200, { job: jid });
        }
      }
      send(res, 404, { error: 'Introuvable' });
    } catch (e) {
      send(res, 500, { error: e.message });
    }
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = parseInt(process.env.PORT || '8800', 10);
  start(port).then(() => console.log(`Mascot Studio : http://localhost:${port}`));
}
