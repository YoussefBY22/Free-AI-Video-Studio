// Mode automatique : les lots de scripts (dossier lots/), leur avancement, leur rapport, et leur lancement sans terminal.
// Aucun token : le lot est fabrique par batch.js, sur le PC.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './pipeline.js';
import { direct } from './director.js';
import { parse } from './parser.js';

const LOTS = path.join(ROOT, 'lots');
const TRASH = path.resolve(ROOT, '..', '_corbeille', 'lots');
const NAME = /^[a-z0-9][a-z0-9_-]{0,60}$/i;
const FILE = /^[\w-]{1,90}\.txt$/;
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';
const lotDir = (name) => { if (!NAME.test(String(name || ''))) throw new Error('Nom de lot invalide'); return path.join(LOTS, name); };
const scriptsOf = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.txt') && f !== 'rapport.txt').sort();

function runOf(dir) {
  const r = readJson(path.join(dir, 'run.json'));
  return r ? { ...r, running: !!r.pid && alive(r.pid) } : null;
}
function lotInfo(name) {
  const dir = path.join(LOTS, name);
  const report = readJson(path.join(dir, 'rapport.json'), { videos: {} });
  const run = runOf(dir);
  const scripts = scriptsOf(dir).map((file) => {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    const words = text.split('\n').filter((r) => /^[A-Za-z]\w*\s*(\([^)]*\))?\s*:/.test(r.trim())).join(' ').split(/\s+/).length;
    const v = report.videos?.[file] || null;
    return {
      file, title: (/^#\s*(?:title|titre)\s*:\s*(.+)$/im.exec(text) || [])[1]?.trim() || file,
      style: /^#\s*style\s*:\s*.*(silent\s*2|muet\s*2)/im.test(text) ? 'silent2' : /^#\s*style\s*:\s*.*stick/im.test(text) ? 'stick' : /^#\s*style\s*:\s*.*motion/im.test(text) ? 'motion' : /^#\s*style\s*:\s*.*(board|tableau)/im.test(text) ? 'board' : /^#\s*style\s*:\s*.*toon/im.test(text) ? 'toon' : /^#\s*style\s*:\s*.*(story|histo)/im.test(text) ? 'story' : /^#\s*style\s*:\s*.*(silent|muet)/im.test(text) ? 'silent' : /^#\s*style\s*:\s*.*(pixel|rpg)/im.test(text) ? 'pixel' : /^#\s*style\s*:\s*.*diorama/im.test(text) ? 'diorama' : /^#\s*style\s*:\s*.*cinema/im.test(text) ? 'cinema' : 'blocks',
      estimate: Math.round(words / 2.6),
      // vidéo fabriquée puis supprimée de la bibliothèque : le lot ne doit plus la montrer comme disponible
      ...(v?.id && !fs.existsSync(path.join(ROOT, 'output', v.id)) ? { state: 'supprimee', id: null, url: null } : { state: v?.state || 'attente', id: v?.id || null, url: v?.id && v.file ? `/output/${v.id}/${path.basename(v.file)}` : null }),
      duration: v?.duration ?? null, seconds: v?.total_seconds ?? null, problems: v?.problems || [], error: v?.error || null,
    };
  });
  let log = '';
  try { log = fs.readFileSync(path.join(dir, 'run.log'), 'utf8').split(/\r?\n/).filter(Boolean).slice(-6).join('\n'); } catch {}
  return {
    name, scripts, running: !!run?.running, stopped: !!run && !run.running, quality: run?.quality || null,
    current: run?.running ? report.current || null : null, started: report.started || null, finished: report.finished || null,
    by: fs.existsSync(path.join(dir, 'usage.json')) ? 'Claude' : 'toi', usage: readJson(path.join(dir, 'usage.json')),
    hasReport: fs.existsSync(path.join(dir, 'rapport.txt')), log,
    gone: !run?.running && scripts.length > 0 && scripts.every((x) => x.state === 'supprimee'),
  };
}
const lots = () => (fs.existsSync(LOTS) ? fs.readdirSync(LOTS).filter((n) => NAME.test(n) && fs.statSync(path.join(LOTS, n)).isDirectory()).sort().reverse().map(lotInfo) : []);

// Ajoute une ou plusieurs videos a un lot. Plusieurs videos dans le meme texte : une ligne "---" entre elles.
function add(body) {
  const name = String(body.lot || '').trim() || new Date().toLocaleDateString('fr-CA');
  const dir = lotDir(name);
  if (runOf(dir)?.running) throw new Error('Ce lot est en cours : attends la fin ou arrête-le.');
  const [styleBase, styleVar] = String(body.style || '').split(' ');   // « stick paper » = stickman, variante papier
  const style = ['stick', 'motion', 'board', 'toon', 'tooncolor', 'story', 'silent', 'silent2', 'pixel', 'diorama', 'cinema'].includes(styleBase) ? styleBase : 'blocks';
  const parts = String(body.text || '').replace(/\r/g, '').split(/^\s*-{3,}\s*$/m).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Écris au moins un texte.');
  const ready = parts.map((t, i) => {
    let script = body.mode === 'free' ? direct(t, style) : t + '\n';
    if (body.mode === 'free' && style === 'stick' && ['paper', 'tv', 'dark', 'meme'].includes(styleVar)) script = script.replace(/^# style: stick\s*$/m, '# style: stick ' + styleVar);
    const { sb } = parse(script);
    if (!sb.lines.length) throw new Error(`Vidéo ${i + 1} : aucune réplique trouvée. En script balisé, écris des lignes du type « NARRATOR: Hello. », ou choisis « Texte libre ».`);
    return { script, title: sb.title };
  });
  fs.mkdirSync(dir, { recursive: true });
  let n = scriptsOf(dir).reduce((m, f) => Math.max(m, parseInt(f, 10) || 0), 0);
  const files = ready.map(({ script, title }) => { const f = `${String(++n).padStart(2, '0')}_${slug(title)}.txt`; fs.writeFileSync(path.join(dir, f), script); return f; });
  return { lot: name, files };
}

function startLot(name, quality) {
  const dir = lotDir(name);
  if (!fs.existsSync(dir)) throw new Error('Lot introuvable');
  const busy = lots().find((l) => l.running);
  if (busy) throw new Error(`Le lot ${busy.name} est déjà en cours. Un seul lot à la fois.`);
  if (!scriptsOf(dir).length) throw new Error('Ce lot ne contient aucun script.');
  const log = fs.openSync(path.join(dir, 'run.log'), 'w');
  // processus detache : le lot continue meme si cette page ou ce serveur est ferme
  const child = spawn(process.execPath, ['batch.js', dir, ...(quality === 'draft' ? ['--draft'] : [])], { cwd: ROOT, detached: true, stdio: ['ignore', log, log], windowsHide: true });
  child.unref();
  fs.closeSync(log);
  fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ pid: child.pid, quality: quality === 'draft' ? 'draft' : 'final', started: Date.now() }));
  return { ok: true };
}
function stopLot(name) {
  const dir = lotDir(name), run = runOf(dir);
  if (run?.running) spawnSync('taskkill', ['/PID', String(run.pid), '/T', '/F'], { windowsHide: true });
  if (run) fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ ...run, pid: 0, running: undefined, stoppedAt: Date.now() }));
  return { ok: true };
}

export async function handleAuto(req, res, url, p, { send, readBody }) {
  if (req.method === 'GET') {
    if (p === '/api/auto/lots') return send(res, 200, lots()), true;
    const dir = lotDir(url.searchParams.get('lot'));
    if (p === '/api/auto/report') return send(res, 200, { text: fs.existsSync(path.join(dir, 'rapport.txt')) ? fs.readFileSync(path.join(dir, 'rapport.txt'), 'utf8') : '' }), true;
    if (p === '/api/auto/script') {
      const f = String(url.searchParams.get('file') || '');
      if (!FILE.test(f) || !fs.existsSync(path.join(dir, f))) throw new Error('Script introuvable');
      return send(res, 200, { text: fs.readFileSync(path.join(dir, f), 'utf8') }), true;
    }
    return false;
  }
  if (req.method !== 'POST') return false;
  const body = await readBody(req);
  if (p === '/api/auto/add') return send(res, 200, add(body)), true;
  const dir = lotDir(body.lot);
  if (!fs.existsSync(dir)) throw new Error('Lot introuvable');
  if (p === '/api/auto/start') return send(res, 200, startLot(body.lot, body.quality)), true;
  if (p === '/api/auto/stop') return send(res, 200, stopLot(body.lot)), true;
  if (p === '/api/auto/reveal') { spawn('explorer.exe', [`"${dir}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref(); return send(res, 200, { ok: true }), true; }
  if (runOf(dir)?.running) throw new Error('Ce lot est en cours : arrête-le d\'abord.');
  if (p === '/api/auto/save-script' || p === '/api/auto/remove-script') {
    const f = String(body.file || '');
    if (!FILE.test(f) || !fs.existsSync(path.join(dir, f))) throw new Error('Script introuvable');
    const report = readJson(path.join(dir, 'rapport.json'));
    if (report?.videos?.[f]) { delete report.videos[f]; fs.writeFileSync(path.join(dir, 'rapport.json'), JSON.stringify(report, null, 1)); }   // le script change : la video sera refaite
    if (p === '/api/auto/save-script') {
      const text = String(body.text || '');
      if (!parse(text).sb.lines.length) throw new Error('Aucune réplique trouvée dans ce script.');
      fs.writeFileSync(path.join(dir, f), text);
    } else {
      fs.mkdirSync(TRASH, { recursive: true });
      fs.renameSync(path.join(dir, f), path.join(TRASH, `${body.lot}_${Date.now()}_${f}`));
    }
    return send(res, 200, { ok: true }), true;
  }
  if (p === '/api/auto/delete') {
    fs.mkdirSync(TRASH, { recursive: true });
    fs.renameSync(dir, path.join(TRASH, `${body.lot}_${Date.now()}`));
    return send(res, 200, { ok: true }), true;
  }
  return false;
}
