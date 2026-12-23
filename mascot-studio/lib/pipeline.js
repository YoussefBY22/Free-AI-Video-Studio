// Script -> voix -> minutage -> piste audio -> rendu video. Tout tourne en local.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from './parser.js';
import { findVoice, unknownVoiceMessage } from './voices.js';
import { direct } from './director.js';
import { isS2, buildSilent2 } from './silent2.js';
import { isCine, buildCine } from './cine.js';
import { parseLigne, jouer, recoller, sansBalises, pourEmotion } from './jeu.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = path.join(ROOT, 'output');
export const SOUNDS = path.resolve(ROOT, '..', 'sounds');
// voix clonee : environnement Python separe (voice-env) + echantillon voice/moi.wav
const CLONE_PY = path.join(ROOT, 'voice-env', 'Scripts', 'python.exe');
const CLONE_REF = path.join(ROOT, 'voice', 'moi.wav');
export const cloneReady = () => fs.existsSync(CLONE_PY) && fs.existsSync(CLONE_REF);
// voix Voicebox (Chatterbox Turbo) : memes Python que la voix clonee + poids dans _outils/voicebox_models
export const voiceboxReady = () => fs.existsSync(CLONE_PY) && fs.existsSync(path.join(ROOT, '..', '_outils', 'voicebox_models', 'chatterbox-turbo', 't3_turbo_v1.safetensors'));
// retire les balises [laugh] [sigh] [angry]... du texte affiche (sous-titres)
const sansTags = (t) => String(t || '').replace(/\[[a-z ]{3,16}\]/gi, ' ').replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').trim();
// sons : dossier sounds (tes mp3), sounds/sfx (bruitages importes) et sounds/music (musiques de fond)
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const lookup = (dirs, name) => {
  name = String(name || '').replace(/\\/g, '/').replace(/\.\.+/g, '').replace(/^\/+/, '');
  for (const d of dirs) for (const x of ['', '.mp3', '.wav', '.ogg', '.m4a']) { const f = path.join(d, name + x); if (name && isFile(f)) return f; }
};
const findSound = (name) => lookup([SOUNDS, path.join(SOUNDS, 'sfx')], name);
export const findMusic = (name) => lookup([path.join(SOUNDS, 'music')], name);
const soundRel = (f) => path.relative(SOUNDS, f).replace(/\\/g, '/');
export function soundCredits() { try { return JSON.parse(fs.readFileSync(path.join(SOUNDS, 'CREDITS.json'), 'utf8')); } catch { return {}; } }

const PROSODY = {
  neutral: ['+0%', '+0Hz'], happy: ['+6%', '+4Hz'], tired: ['-12%', '-6Hz'], surprised: ['+8%', '+10Hz'],
  angry: ['+4%', '-3Hz'], thinking: ['-6%', '+0Hz'], sad: ['-10%', '-5Hz'],
};
export const QUALITY = { draft: [540, 960], final: [1080, 1920] };

function run(cmd, args, { input } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} a echoue (${code}) : ${err.slice(-600)}`))));
    if (input) p.stdin.end(input);
  });
}

async function duration(file) {
  return parseFloat(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));
}

// Raison lisible d'un echec de voix (erreur renvoyee par tts.py ou kokoro_tts.py)
function why(err) {
  const e = String(err || 'raison inconnue');
  if (/ClientConnector|ConnectionError|Cannot connect|getaddrinfo|Network|WSServerHandshake|SSL|TimeoutError|timed out|ServerDisconnected|No audio was received/i.test(e)) return `réseau indisponible ou service en ligne saturé (${e})`;
  if (/No voice|voice.*not|Invalid voice|voice.*invalid/i.test(e)) return `voix inconnue du service (${e})`;
  return e;
}

function spreadWords(text, dur) {
  const ws = text.split(/\s+/).filter(Boolean);
  const total = ws.reduce((n, w) => n + w.length + 1, 0);
  let t = 0.05;
  const usable = Math.max(0.2, dur - 0.15);
  return ws.map((w) => { const d = (usable * (w.length + 1)) / total; const o = { w, s: t, e: t + d * 0.92 }; t += d; return o; });
}

const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';

// Donne une voix a des repliques (l.file, l.dur, l.rel). Sert a la creation et aux retouches de l'editeur.
async function speak(dir, sb, lines, warnings, prefix = 'l') {
  const t0 = Date.now();
  for (const l of lines) {
    if (!l.sound) continue;
    const f = findSound(l.sound);
    if (f) l.soundFile = f; else { warnings.push(`Son "${l.sound}" introuvable dans le dossier sounds : le mot sera lu par la voix.`); l.text = l.sound; delete l.sound; }
  }
  const jobs = lines.map((l, i) => {
    if (l.soundFile) return null;
    const voiceKey = l.voice || (l.speaker === 'NARRATOR' ? sb.narratorVoice : sb.cast[l.speaker]?.voice) || 'andrew';
    const fv = findVoice(voiceKey);
    if (!fv) throw new Error(unknownVoiceMessage(voiceKey));
    const [rate, pitch] = PROSODY[l.emotion] || PROSODY.neutral;
    const buddy = sb.cast[l.speaker]?.type === 'buddy';
    // les points de suspension font echouer la voix en ligne : on les dit comme une virgule
    const spoken = l.text.replace(/\s*(\.{2,}|…)\s*/g, ', ').replace(/^[,\s]+|[,\s]+$/g, '') || l.text;
    // jeu d'acteur : personnage marque « +jeu », ou replique avec des mots balises {cri: ...}
    const jeu = (l.speaker === 'NARRATOR' ? sb.narratorJeu : sb.cast[l.speaker]?.jeu) || /\{[^{}]*\}/.test(l.jeuSrc || l.text);
    if (jeu) {
      l.jeuSrc = l.jeuSrc || l.text; l.text = sansBalises(l.jeuSrc) || l.text;
      return { i, jeu: true, src: l.jeuSrc, base: l.voix || pourEmotion(l.emotion), voiceKey, out: path.join(dir, `${prefix}${i}.wav`) };
    }
    if (voiceKey === 'moi') {
      if (cloneReady()) return { i, text: spoken, clone: true, exaggeration: { happy: 0.7, surprised: 0.75, angry: 0.7, tired: 0.35, sad: 0.35 }[l.emotion] || 0.5, out: path.join(dir, `${prefix}${i}.wav`) };
      throw new Error("La voix clonée « moi » n'est pas installée sur ce PC (dossier voice-env ou voice/moi.wav absent). Choisis une autre voix.");
    }
    if (fv.engine === 'voicebox') {
      // Voicebox (Chatterbox Turbo) : les balises [laugh], [sigh], [angry]... restent dans le texte dit ; les sous-titres n'affichent que les mots
      if (!voiceboxReady()) throw new Error("Voicebox n'est pas installé sur ce PC (dossier _outils/voicebox_models ou voice-env absent). Choisis une autre voix.");
      l.vbSrc = l.vbSrc || l.text.replace(/\s+/g, ' ').trim(); l.text = sansTags(l.vbSrc) || l.text;
      return { i, voicebox: true, text: l.vbSrc, voice: fv.shortName, emotion: l.emotion, out: path.join(dir, `${prefix}${i}.wav`) };
    }
    if (fv.engine === 'kokoro') return { i, text: spoken, kokoro: true, voice: fv.shortName, speed: +(1 + parseFloat(rate) / 100).toFixed(2), out: path.join(dir, `${prefix}${i}.wav`) };
    return { i, text: spoken, voice: fv.shortName, rate, pitch: buddy ? '+12Hz' : pitch, out: path.join(dir, `${prefix}${i}.mp3`) };
  }).filter(Boolean);
  let res = {};
  const jeuJobs = jobs.filter((j) => j.jeu), cloneJobs = jobs.filter((j) => j.clone), kokoroJobs = jobs.filter((j) => j.kokoro), vbJobs = jobs.filter((j) => j.voicebox), edgeJobs = jobs.filter((j) => !j.clone && !j.kokoro && !j.jeu && !j.voicebox);
  const runErr = {};   // raison globale d'echec par moteur (le script Python n'a meme pas rendu de resultat)
  if (cloneJobs.length) {
    // ta voix : Chatterbox dit chaque replique (lent : plusieurs fois la duree du texte), puis Whisper retrouve l'instant de chaque mot
    const threads = { eco: 3, balanced: 6, max: 12 }[powerModes().mode] || 6;
    const jf = path.join(dir, 'clone_jobs.json'), of = path.join(dir, 'clone_out.json'), af = path.join(dir, 'clone_align.json');
    fs.writeFileSync(jf, JSON.stringify(cloneJobs));
    try {
      await run(CLONE_PY, [path.join(ROOT, 'clone.py'), jf, of, String(threads)]);
      Object.assign(res, JSON.parse(fs.readFileSync(of, 'utf8')));
      const okJobs = cloneJobs.filter((j) => res[String(j.i)]?.ok);
      if (okJobs.length) {
        fs.writeFileSync(jf, JSON.stringify(okJobs.map((j) => ({ i: j.i, wav: j.out, text: j.text }))));
        await run('python', [path.join(ROOT, 'align.py'), '--batch', jf, af, String(Math.min(threads, 4))]);
        const heard = JSON.parse(fs.readFileSync(af, 'utf8'));
        for (const j of okJobs) res[String(j.i)].words = heard[String(j.i)] || [];
      }
    } catch (e) { runErr.clone = 'voix clonée indisponible : ' + e.message.slice(-160); }
    for (const f of [jf, of, af]) { try { fs.unlinkSync(f); } catch {} }
  }
  if (jeuJobs.length) {
    // jeu d'acteur : Chatterbox rejoue chaque morceau avec son expression (une seule fois par voix), on recolle, puis Whisper minute les mots
    const tmp = path.join(dir, '_jeu'); fs.mkdirSync(tmp, { recursive: true });
    const af = path.join(tmp, 'align.json'), jf = path.join(tmp, 'align_jobs.json');
    try {
      for (const vk of [...new Set(jeuJobs.map((j) => j.voiceKey))]) {
        const mine = jeuJobs.filter((j) => j.voiceKey === vk);
        const parts = mine.map((j) => ({ j, ...parseLigne(j.src, j.base) }));
        for (const x of parts) for (const w of x.warns) warnings.push(`Réplique « ${x.j.src.slice(0, 30)}… » : ${w}`);
        const files = await jouer(vk, parts.flatMap((x) => x.segs), tmp);
        let n = 0;
        for (const x of parts) { await recoller(files.slice(n, n + x.segs.length), x.j.out); n += x.segs.length; res[String(x.j.i)] = { ok: true }; }
      }
      fs.writeFileSync(jf, JSON.stringify(jeuJobs.map((j) => ({ i: j.i, wav: j.out, text: sansBalises(j.src) }))));
      try {
        await run('python', [path.join(ROOT, 'align.py'), '--batch', jf, af, '4']);
        const heard = JSON.parse(fs.readFileSync(af, 'utf8'));
        for (const j of jeuJobs) if (res[String(j.i)]) res[String(j.i)].words = heard[String(j.i)] || [];
      } catch {}
    } catch (e) { runErr.jeu = "jeu d'acteur indisponible : " + e.message.slice(-200); }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (vbJobs.length) {
    // Voicebox : Chatterbox Turbo dit chaque replique (balises comprises), puis Whisper retrouve l'instant de chaque mot
    const threads = { eco: 3, balanced: 6, max: 12 }[powerModes().mode] || 6;
    const jf = path.join(dir, 'vb_jobs.json'), of = path.join(dir, 'vb_out.json'), af = path.join(dir, 'vb_align.json');
    fs.writeFileSync(jf, JSON.stringify(vbJobs));
    try {
      await run(CLONE_PY, [path.join(ROOT, 'voicebox_tts.py'), jf, of, String(threads)]);
      Object.assign(res, JSON.parse(fs.readFileSync(of, 'utf8')));
      const okJobs = vbJobs.filter((j) => res[String(j.i)]?.ok);
      if (okJobs.length) {
        fs.writeFileSync(jf, JSON.stringify(okJobs.map((j) => ({ i: j.i, wav: j.out, text: sansTags(j.text) }))));
        await run('python', [path.join(ROOT, 'align.py'), '--batch', jf, af, String(Math.min(threads, 4))]);
        const heard = JSON.parse(fs.readFileSync(af, 'utf8'));
        for (const j of okJobs) res[String(j.i)].words = heard[String(j.i)] || [];
      }
    } catch (e) { runErr.voicebox = 'voix Voicebox indisponible : ' + e.message.slice(-200); }
    for (const f of [jf, of, af]) { try { fs.unlinkSync(f); } catch {} }
  }
  if (edgeJobs.length) {
    fs.writeFileSync(path.join(dir, 'tts_jobs.json'), JSON.stringify(edgeJobs));
    try {
      await run('python', [path.join(ROOT, 'tts.py'), path.join(dir, 'tts_jobs.json'), path.join(dir, 'tts_out.json')]);
      Object.assign(res, JSON.parse(fs.readFileSync(path.join(dir, 'tts_out.json'), 'utf8')));
    } catch (e) { runErr.edge = e.message.slice(-300); }
    try { fs.unlinkSync(path.join(dir, 'tts_jobs.json')); } catch {}
  }
  if (kokoroJobs.length) {
    // Kokoro : voix locale (CPU), un wav par replique, instants des mots repartis par spreadWords
    fs.writeFileSync(path.join(dir, 'kokoro_jobs.json'), JSON.stringify(kokoroJobs));
    try {
      await run('python', [path.join(ROOT, 'kokoro_tts.py'), path.join(dir, 'kokoro_jobs.json'), path.join(dir, 'kokoro_out.json')]);
      Object.assign(res, JSON.parse(fs.readFileSync(path.join(dir, 'kokoro_out.json'), 'utf8')));
    } catch (e) { runErr.kokoro = e.message.slice(-300); }
    for (const f of ['kokoro_jobs.json', 'kokoro_out.json']) { try { fs.unlinkSync(path.join(dir, f)); } catch {} }
  }
  for (const l of lines) if (l.soundFile) { l.file = l.soundFile; l.dur = await duration(l.file); l.rel = []; }
  // Plus de voix de secours : une replique sans voix fait echouer la fabrication, avec la raison.
  const failed = [];
  for (const job of jobs) {
    const l = lines[job.i];
    const r = res[String(job.i)];
    l.file = job.out;
    if (!r?.ok || !fs.existsSync(job.out) || fs.statSync(job.out).size < 200) {
      const reason = r?.error || runErr[job.jeu ? 'jeu' : job.clone ? 'clone' : job.kokoro ? 'kokoro' : job.voicebox ? 'voicebox' : 'edge'] || 'aucun son produit';
      failed.push(`réplique « ${l.text.slice(0, 40)}${l.text.length > 40 ? '…' : ''} » (voix ${job.clone ? 'moi' : job.jeu ? job.voiceKey + ' jouée' : job.voicebox ? 'voicebox-' + job.voice : job.voice}) : ${why(reason)}`);
      continue;
    }
    l.dur = await duration(l.file);
    if (job.voicebox && r.words?.length) {   // Voicebox repete parfois la fin de la phrase (« friendly firm » dit deux fois) : on coupe apres le dernier mot du script
      const nOrig = l.text.replace(/\[[a-z ]+\]/gi, ' ').split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x)).length, ws = r.words;
      let endAt = null;
      if (ws.length > nOrig && nOrig > 0) { const norm = (x) => String(x.w || x).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); const extra = ws.slice(nOrig).map(norm), tail = ws.slice(0, nOrig).slice(-extra.length - 2).map(norm); if (extra.every((x) => tail.includes(x))) { endAt = ws[nOrig - 1].e; r.words = ws.slice(0, nOrig); } }
      else if (l.dur > ws[ws.length - 1].e + 1.0) endAt = ws[ws.length - 1].e;
      if (endAt != null) { const tmp = job.out.replace(/\.wav$/i, '.cut.wav'); try { await run('ffmpeg', ['-y', '-v', 'error', '-i', job.out, '-t', (endAt + 0.3).toFixed(3), '-af', `afade=t=out:st=${(endAt + 0.15).toFixed(3)}:d=0.15`, tmp]); fs.renameSync(tmp, job.out); l.dur = await duration(job.out); l.tailCut = true; } catch {} }
    }
    l.rel = r.words?.length ? r.words : spreadWords(l.text, l.dur);
    if (job.clone || job.jeu || job.voicebox) { l.cloned = !!job.clone; if (job.jeu) l.joue = true; if (l.rel.length !== l.text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length) l.rel = spreadWords(l.text, l.dur); }   // mots entendus differents du script : on repartit
    // on reprend l'orthographe du script (ponctuation, majuscules) quand le decoupage en mots coincide
    const orig = l.text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
    if (orig.length === l.rel.length) l.rel = l.rel.map((w, k) => ({ ...w, w: orig[k] }));
  }
  if (failed.length) throw new Error(`Voix impossible pour ${failed.length} réplique(s) sur ${jobs.length} : ${failed.slice(0, 4).join(' ; ')}${failed.length > 4 ? ` ; … (+${failed.length - 4})` : ''}. Rien n'a été fabriqué avec une voix de remplacement : relance quand le problème est réglé.`);
  const fallback = 0;
  return { jobs, res, fallback, cloned: cloneJobs.filter((j) => res[String(j.i)]?.ok).length, seconds: (Date.now() - t0) / 1000 };
}

// Controles automatiques du texte dit : mots repetes par erreur, phrase coupee en deux repliques, silence au milieu d'une phrase
function speechChecks(sb, warnings) {
  const norm = (t) => String(t).toLowerCase().replace(/\[[a-z ]+\]/g, ' ').replace(/[^\p{L}\p{N}'\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const L = sb.lines;
  for (let i = 0; i < L.length; i++) {
    const a = norm(L[i].text);
    for (let n = 2; n <= 4 && 2 * n <= a.length; n++) for (let k = 0; k + 2 * n <= a.length; k++) if (a.slice(k, k + n).join(' ') === a.slice(k + n, k + 2 * n).join(' ') && n > 1) { warnings.push(`REPETITION dans une replique : « ${a.slice(k, k + n).join(' ')} » dit deux fois de suite (${L[i].text.slice(0, 50)}).`); k = a.length; n = 9; }
    if (i + 1 < L.length) {
      const b = norm(L[i + 1].text);
      for (let n = Math.min(4, a.length, b.length); n >= 2; n--) if (a.slice(-n).join(' ') === b.slice(0, n).join(' ')) { warnings.push(`REPETITION entre deux repliques : « ${b.slice(0, n).join(' ')} » est dit a la fin de la replique ${i + 1} puis au debut de la suivante${L[i + 1].check != null ? ' (ligne automatique de liste)' : ''}.`); break; }
    }
    const rel = L[i].rel || [];
    for (let k = 1; k < rel.length; k++) if (rel[k].s - rel[k - 1].e > 0.55 && !/[.!?,;:]$/.test(String(rel[k - 1].w))) { warnings.push(`SILENCE au milieu d'une phrase (${(rel[k].s - rel[k - 1].e).toFixed(1)} s) apres « ${rel[k - 1].w} » dans : ${L[i].text.slice(0, 50)}.`); break; }
  }
}

// Minutage : place chaque replique (qui a deja l.dur et l.rel), chaque plan et les bruitages automatiques.
function timeline(sb, warnings) {
  let t = sb.brand ? 0.62 : 0.25, prevShot = sb.lines[0]?.shot;   // chaine : la 1re replique part apres le son du titre
  for (const l of sb.lines) {
    if (l.shot !== prevShot) { t += 0.14; prevShot = l.shot; }
    if (l.pauseBefore) t += l.pauseBefore;   // balise [pause X]
    l.start = +t.toFixed(3); l.end = +(t + l.dur).toFixed(3);
    l.words = l.rel.map((w) => ({ w: w.w, s: +(l.start + w.s).toFixed(3), e: +(l.start + w.e).toFixed(3) }));
    t = l.end + 0.16;
  }
  // les plans sans replique decalent tout ce qui suit
  let shift = 0;
  sb.shots.forEach((s, i) => {
    const mine = sb.lines.filter((l) => l.shot === i);
    if (shift) { for (const l of mine) { l.start += shift; l.end += shift; for (const w of l.words) { w.s += shift; w.e += shift; } } }
    if (!mine.length) shift += s.hold || 1.5;
  });
  let cursor = 0;
  sb.shots.forEach((s, i) => {
    const mine = sb.lines.filter((l) => l.shot === i);
    s.start = +cursor.toFixed(3);
    s.end = +(mine.length ? mine[mine.length - 1].end + 0.1 : cursor + (s.hold || 1.5)).toFixed(3);
    cursor = s.end;
  });
  sb.duration = +(cursor + 0.6).toFixed(3);
  sb.shots[sb.shots.length - 1].end = sb.duration;

  // bruitages : ceux du script, plus un clic par element coche, un ding par notification, une piece par compteur
  const sfx = [];
  const addSfx = (name, at, volume = 0.55) => {
    const file = findSound(name === 'riser' ? 'jeu-high-up' : name);
    if (file) sfx.push({ file, at: Math.max(0, at), volume });
    else if (!warnings.some((w) => w.includes(`"${name}"`))) warnings.push(`Bruitage "${name}" introuvable dans le dossier sounds.`);
  };
  let lastImpact = null;
  sb.shots.forEach((s, i) => {
    if (s.window && (s.window.heliWord || s.window.heliAt != null)) {   // window chaos heli@mot : l'impact tombe sur ce mot (dans ce plan ou les deux suivants) ; heli@secondes : secondes depuis le debut du plan
      if (s.window.heliWord) {
        const w = sb.lines.filter((l) => l.shot >= i && l.shot <= i + 2).flatMap((l) => l.words || []).find((x) => x.w.toLowerCase().replace(/[^a-z0-9']/g, '') === s.window.heliWord);
        if (w) s.window.impact = +w.s.toFixed(3); else warnings.push(`"heli@${s.window.heliWord}" : ce mot n'est dit ni dans ce plan ni dans les deux suivants.`);
      } else s.window.impact = +(s.start + s.window.heliAt).toFixed(3);
      if (s.window.impact != null) lastImpact = s.window.impact;
    }
    const LEAD = { 'apoc-heli': 3.0, 'apoc-boom': 0.05 };   // secondes avant le moment fort du son : "apoc-heli@impact" cale l'impact du son sur celui de la fenetre
    (s.sfx || []).forEach((n, k) => { const [nm, at] = n.split('@'); if (at === 'impact') { if (lastImpact != null) addSfx(nm, lastImpact - (LEAD[nm] || 0), 0.8); else warnings.push(`"${n}" : pas de "window chaos heli@..." avant ce plan.`); return; } addSfx(nm, s.start + (at != null && !isNaN(+at) ? +at : 0.05 + k * 0.25), 0.8); });   // nom@secondes : bruitage a cet instant du plan
    if (s.jumpout) {   // plan jumpout : instants de la sortie (out) et du coup (hit), + bruitages de l'effet
      const fl = sb.lines.find((l) => l.shot === i && l.gesture === 'fall'), hit = fl ? fl.start : s.start + 0.6 * (s.end - s.start), out = Math.max(s.start + 0.2, hit - 1.15);
      s.jt = { out: +out.toFixed(3), hit: +hit.toFixed(3) };
      if (s.crack) addSfx('coup-impact-glass-heavy-001', out + 0.1, 1);
      if (fl) addSfx('coup-impact-punch-heavy-001', hit, 1);
      if (s.pixelate) addSfx('jeu-phaser-down1', hit + 0.55, 0.7);
    }
    if (s.doorOpen && !(sb.shots[i - 1] && sb.shots[i - 1].doorOpen)) { addSfx('porte-creak1', s.start + 0.05, 0.8); addSfx('zombie-groan', s.start + 1.0, 0.9); }   // la porte grince, puis le zombie grogne
    for (const o of s.overlays || []) {
      if (o.type === 'notif') addSfx('ding', s.start + 0.3);
      if (o.type === 'counter') addSfx('coin', s.start + 0.4);
      if (o.type === 'checklist' && o.read) {
        o.times = sb.lines.filter((l) => l.shot === i && l.check != null).map((l) => l.start);
        o.times.forEach((t) => addSfx('click', t - 0.02, 0.9));
      }
    }
  });
  if (sb.brand && !sb.sfxOff) proSounds(sb, addSfx);   // chaine : sons discrets (whoosh, pop, ding)
  if (sb.brand) for (const f of sfx) if (f.volume <= 0.6 && sb.lines.some((l) => f.at < l.end && f.at + 0.7 > l.start)) f.volume = +(f.volume * 0.25).toFixed(3);   // sons automatiques : -12 dB quand la voix parle
  sb.sfxAuto = sfx;
}

// Sons automatiques du style "stick pro" : whoosh a chaque changement de plan, pop quand un element apparait, ding sur un chiffre. Volumes bas.
function proSounds(sb, addSfx) {
  const parts = (a) => String(a || '').split(';').map((x) => x.trim()).filter(Boolean);
  sb.shots.forEach((s, i) => {
    const dur = s.end - s.start, n = parts(s.sceneArg).length, a = s.start;
    if (s.scene === 'outro') {
      addSfx('whoosh', a + 0.02, 0.4); addSfx('pop', a + 0.2, 0.5); addSfx('pop', a + 0.95, 0.45); addSfx('click', a + 1.6, 0.5); addSfx('ding-confirmation-002', a + 1.75, 0.45);
      return;
    }
    if (i > 0) addSfx('whoosh', a + 0.02, 0.3);
    if (s.scene === 'stat' || s.scene === 'ring') addSfx('ding-confirmation-001', a + 0.25 + Math.max(0.8, Math.min(1.7, dur - 1)) * 0.95, 0.45);
    else if (s.scene === 'bars') for (let k = 0; k < Math.min(5, n); k++) addSfx('pop', a + 0.3 + k * 0.22, 0.4);
    else if (s.scene === 'list' || s.scene === 'icons' || s.scene === 'flow' || s.scene === 'cycle' || s.scene === 'mix') { const st = Math.max(0.3, (dur - 0.8) / (n + 0.3)); for (let k = 0; k < Math.min(6, n); k++) addSfx('pop', a + 0.2 + k * st, 0.4); }
    else if (s.scene === 'versus') { addSfx('pop', a + 0.15, 0.4); addSfx('pop', a + Math.min(1.2, dur * 0.35) + 0.15, 0.4); }
    else if (s.scene === 'headline' || s.scene === 'big' || s.scene === 'redflag') addSfx('pop', a + 0.25, 0.4);
  });
}

// Avant d'ecrire le plan de tournage : on ne garde que le chemin du fichier audio de chaque replique.
function settle(dir, sb) {
  for (const l of sb.lines) {
    const rel = path.relative(dir, l.file);
    l.audio = rel.startsWith('..') || path.isAbsolute(rel) ? l.file : rel;
    delete l.file; delete l.rel; delete l.dur; delete l.soundFile;
  }
}

// Sous-titre libre (sans voix) : le texte est reparti sur sa duree pour s'afficher comme les autres.
export function caption(text, s, e) {
  text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  s = Math.max(0, +s || 0); e = Math.max(s + 0.3, +e || 0);
  return { text, s: +s.toFixed(3), e: +e.toFixed(3), words: spreadWords(text, e - s).map((w) => ({ w: w.w, s: +(s + w.s).toFixed(3), e: +(s + w.e).toFixed(3) })) };
}

// Decoupe un enregistrement (wav + mots entendus [{w,s,e}]) en une tranche par replique : plus longue suite commune entre script et mots.
// Sert a "ta voix" (ownVoice) et aux vocaux deja faits (fill = true : une replique non retrouvee recoit quand meme sa part de l'audio).
async function sliceByScript({ wav, heardWords, total, targets, dir, prefix, warnings, tag = 'own', fill = false, noMatch = '' }) {
  const norm = (w) => String(w).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
  const heard = heardWords.map((w) => ({ ...w, n: norm(w.w) })).filter((w) => w.n);
  const toks = targets.flatMap((l, k) => l.text.split(/\s+/).filter((w) => norm(w)).map((w) => ({ k, w, n: norm(w), h: -1 })));
  const same = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
  // plus longue suite commune entre les mots du script et les mots entendus
  const N = toks.length, M = heard.length, W = M + 1, lcs = new Uint16Array((N + 1) * W);
  for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) lcs[i * W + j] = same(toks[i].n, heard[j].n) ? lcs[(i + 1) * W + j + 1] + 1 : Math.max(lcs[(i + 1) * W + j], lcs[i * W + j + 1]);
  for (let i = 0, j = 0; i < N && j < M;) {
    if (same(toks[i].n, heard[j].n)) { toks[i].h = j; i++; j++; } else if (lcs[(i + 1) * W + j] >= lcs[i * W + j + 1]) i++; else j++;
  }
  const spans = targets.map((l, k) => {
    const mine = toks.filter((t) => t.k === k), hit = mine.filter((t) => t.h >= 0);
    if (!mine.length || hit.length / mine.length < 0.5) return null;
    return { l, mine, s: heard[hit[0].h].s, e: heard[hit[hit.length - 1].h].e };
  });
  if (fill) {   // repliques non retrouvees : on leur donne les mots entendus entre leurs voisines (ou un decoupage proportionnel)
    let k = 0;
    while (k < targets.length) {
      if (spans[k]) { k++; continue; }
      let k2 = k; while (k2 < targets.length && !spans[k2]) k2++;
      const prev = k ? spans[k - 1] : null, next = k2 < targets.length ? spans[k2] : null;
      const lastH = (sp) => sp.mine.filter((t) => t.h >= 0).pop().h, firstH = (sp) => sp.mine.find((t) => t.h >= 0).h;
      const lo = prev ? lastH(prev) + 1 : 0, hi = next ? firstH(next) : M;   // mots entendus [lo, hi[
      const group = []; for (let q = k; q < k2; q++) group.push({ l: targets[q], mine: toks.filter((t) => t.k === q) });
      const tot = group.reduce((n, g) => n + g.mine.length, 0) || 1; let used = 0;
      for (const g of group) {
        const a = lo + Math.floor(((hi - lo) * used) / tot); used += g.mine.length; const z = lo + Math.floor(((hi - lo) * used) / tot);
        const bound = (z > a) ? [heard[a].s, heard[z - 1].e] : (heard[Math.min(a, M - 1)] ? [heard[Math.min(a, M - 1)].s, heard[Math.min(a, M - 1)].s + 0.3] : [0, 0.3]);
        g.mine.forEach((t, i) => { t.h = z > a ? Math.min(z - 1, a + Math.floor((i * (z - a)) / g.mine.length)) : -1; });
        spans[targets.indexOf(g.l)] = { l: g.l, mine: g.mine, s: bound[0], e: bound[1], filled: true };
      }
      k = k2;
    }
  }
  const okSpans = spans.filter(Boolean);
  if (!okSpans.length) throw new Error(noMatch || "Je n'ai pas reconnu le texte dans l'enregistrement. Lis les répliques telles qu'elles sont écrites, en anglais, près du micro.");
  let cut = 0;
  for (let x = 0; x < okSpans.length; x++) {
    const sp = okSpans[x], lo = x ? okSpans[x - 1].e : 0, hi = okSpans[x + 1] ? okSpans[x + 1].s : total;
    const a = Math.max(x ? (lo + sp.s) / 2 : 0, sp.s - 0.15), b = Math.min((sp.e + hi) / 2, sp.e + 0.25), d = +(b - a).toFixed(3);
    const out = path.join(dir, `${prefix}${tag}${x}.mp3`);
    await run('ffmpeg', ['-y', '-v', 'error', '-ss', a.toFixed(3), '-t', String(d), '-i', wav, '-af', `afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, d - 0.04).toFixed(3)}:d=0.04`, '-c:a', 'libmp3lame', '-q:a', '3', out]);
    // minutage des mots : ceux reconnus gardent leur instant, les autres sont repartis entre leurs voisins
    const rel = sp.mine.map((t) => (t.h >= 0 ? { w: t.w, s: heard[t.h].s - a, e: heard[t.h].e - a } : { w: t.w, s: null, e: null }));
    for (let i = 0; i < rel.length; i++) {
      if (rel[i].s != null) continue;
      let j = i; while (j < rel.length && rel[j].s == null) j++;
      const from = i ? rel[i - 1].e : 0.03, to = j < rel.length ? rel[j].s : d - 0.05, step = Math.max(0.02, (to - from) / (j - i));
      for (let q = i; q < j; q++) { rel[q].s = from + step * (q - i); rel[q].e = rel[q].s + step * 0.9; }
      i = j - 1;
    }
    Object.assign(sp.l, { file: out, dur: d, own: true, vocal: tag === 'voc', rel: rel.map((w) => ({ w: w.w, s: +Math.max(0, w.s).toFixed(3), e: +Math.min(d, Math.max(w.s + 0.02, w.e)).toFixed(3) })) });
    cut++;
  }
  spans.forEach((sp, k) => { if (!sp) warnings.push(`Réplique non reconnue dans ton enregistrement, voix d'origine gardée : « ${targets[k].text.slice(0, 50)} »`); });
  return { cut, spans };

}

const VOCAUX = path.join(ROOT, 'vocaux');
export function loadVocal(id) {
  id = String(id || '');
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Vocal introuvable.');
  try { return { ...JSON.parse(fs.readFileSync(path.join(VOCAUX, id, 'vocal.json'), 'utf8')), wav: path.join(VOCAUX, id, 'vocal.wav') }; }
  catch { throw new Error('Vocal introuvable : il a peut-être été supprimé. Choisis-en un autre dans la liste.'); }
}

// Donne aux repliques le son d'un vocal deja fait (rien n'est synthetise) : chaque replique prend sa tranche du vocal.
async function useVocal(dir, sb, vocal, warnings) {
  const t0 = Date.now();
  if (!fs.existsSync(vocal.wav) || !vocal.words?.length) throw new Error('Ce vocal n a pas de son ou de minutage des mots : refais-le dans la page Voix.');
  const total = await duration(vocal.wav);
  for (const l of sb.lines) {
    if (!l.sound) continue;
    const f = findSound(l.sound);
    if (f) l.soundFile = f; else { warnings.push(`Son "${l.sound}" introuvable dans le dossier sounds : le mot sera lu par le vocal.`); l.text = l.sound; delete l.sound; }
  }
  const targets = sb.lines.filter((l) => !l.soundFile && l.text);
  const { spans } = await sliceByScript({ wav: vocal.wav, heardWords: vocal.words, total, targets, dir, prefix: 'v', warnings, tag: 'voc', fill: true, noMatch: 'Le texte du script ne ressemble pas du tout au vocal choisi. Utilise le texte du vocal, ou choisis un autre vocal.' });
  const bad = spans.filter((sp) => sp.filled).length;
  if (bad) warnings.push(`Le texte du script ne correspond pas bien au vocal « ${vocal.name} » : ${bad} réplique(s) sur ${targets.length} n'ont pas été retrouvées dans le son. Elles ont reçu une part du vocal au mieux, le minutage peut être décalé. Mets le texte du vocal dans le script pour un minutage exact.`);
  for (const l of sb.lines) if (l.soundFile) { l.file = l.soundFile; l.dur = await duration(l.file); l.rel = []; }
  fs.writeFileSync(path.join(dir, 'vocal_source.json'), JSON.stringify({ id: vocal.id, name: vocal.name, voice: vocal.voice, seconds: vocal.seconds }, null, 1));
  return { jobs: [], res: {}, fallback: 0, cloned: 0, seconds: (Date.now() - t0) / 1000 };
}

export async function build(script, log = () => {}, opts = {}) {
  if (isS2(script)) return buildSilent2(script, OUT, ROOT, log);
  if (isCine(script)) return buildCine(script, OUT, ROOT, log);   // style cine : plateau 3D, camera de cinema, bande-son generee
  const tBuild = Date.now();
  const { sb, warnings } = parse(script);
  if (sb.music && !findMusic(sb.music.name)) { warnings.push(`Musique "${sb.music.name}" introuvable dans sounds/music : la video sera sans musique.`); delete sb.music; }
  if (!sb.lines.length) throw new Error('Aucune replique trouvee. Ecris au moins une ligne du type "MAX: Hello."');
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(2, 14);
  const id = `${slug(sb.title)}-${stamp}`;
  const dir = path.join(OUT, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'script.txt'), script);
  if (opts.free) fs.writeFileSync(path.join(dir, 'free.txt'), opts.free);

  log('Voix...');
  let voiced, vocal = null;
  try {
    if (opts.vocal) { vocal = loadVocal(opts.vocal); voiced = await useVocal(dir, sb, vocal, warnings); }
    else voiced = await speak(dir, sb, sb.lines, warnings);
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }   // pas de projet a moitie fait
  const { jobs, res, fallback, cloned, seconds: voiceSeconds } = voiced;
  timeline(sb, warnings); speechChecks(sb, warnings);

  log('Montage audio...');
  settle(dir, sb);
  sb.id = id;
  fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(sb, null, 1));
  await remix(id);
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({
    id, title: sb.title, style: sb.style || 'blocks', created: Date.now(), duration: sb.duration, lines: sb.lines.length, shots: sb.shots.length,
    script_by: opts.by || 'toi',
    voice: vocal ? { by: `vocal déjà fait « ${vocal.name} » (voix ${vocal.voice}), rien synthétisé`, seconds: 0, lines: sb.lines.length, cached: 0, fallback: 0, vocal: vocal.id, vocalName: vocal.name, vocalVoice: vocal.voice } : { by: cloned ? `ta voix clonée (Chatterbox, sur ton PC) pour ${cloned} réplique(s) sur ${jobs.length}` : jobs.length && jobs.every((j) => j.voicebox) ? 'Voicebox (Chatterbox Turbo, sur ton PC)' : jobs.some((j) => j.voicebox) ? 'Voicebox (sur ton PC) et autres voix' : jobs.length && jobs.every((j) => j.kokoro) ? 'Kokoro (voix locale, sur ton PC)' : jobs.some((j) => j.kokoro) ? 'edge-tts (en ligne) et Kokoro (sur ton PC)' : 'edge-tts (service en ligne gratuit)', seconds: +voiceSeconds.toFixed(1), lines: jobs.length, cached: Object.values(res).filter((r) => r.cached).length, fallback },
    build_seconds: +((Date.now() - tBuild) / 1000).toFixed(1), renders: [],
  }, null, 1));
  return { id, duration: sb.duration, warnings, lines: sb.lines.length, shots: sb.shots.length };
}

// Retouches de structure faites dans l'editeur, sans IA : supprimer ou inserer un plan, ajouter ou refaire une voix.
// Seules les repliques nouvelles passent par la voix ; tout le reste est recale, puis la piste audio est refaite.
export async function edit(id, op = {}) {
  const t0 = Date.now();
  const dir = path.join(OUT, id), file = path.join(dir, 'storyboard.json');
  const sb = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (sb.lines.some((l) => !l.audio)) throw new Error("Ce projet date d'avant l'editeur : relance l'apercu pour le recreer.");
  const warnings = [], oldDuration = sb.duration, prefix = 'e' + Date.now().toString(36) + '_';
  for (const l of sb.lines) {
    l.file = path.isAbsolute(l.audio) ? l.audio : path.join(dir, l.audio);
    l.dur = +(l.end - l.start).toFixed(3);
    l.rel = (l.words || []).map((w) => ({ w: w.w, s: +(w.s - l.start).toFixed(3), e: +(w.e - l.start).toFixed(3) }));
  }
  for (const s of sb.shots) s._o = [s.start, s.end];
  const cleanText = (x) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);
  const setVoice = (l, v) => { if (v === undefined) return; if (v && findVoice(v)) l.voice = findVoice(v).id; else if (v) throw new Error(unknownVoiceMessage(v)); else delete l.voice; };
  const setSound = (l) => { const m = /^\*([a-z0-9_-]+)\*$/i.exec(l.text); if (m) l.sound = m[1].toLowerCase(); else delete l.sound; };
  let pivot = null, voiced = { jobs: [], seconds: 0 }, done = '', byWho = '';

  // remplacer une plage de temps : les plans qui la touchent sont retires, puis la nouvelle mise en scene est inseree a leur place
  if (op.op === 'replaceRange') {
    const from = +op.from || 0, to = +op.to || 0;
    if (!(to > from)) throw new Error('La fin de la plage doit etre apres le debut.');
    const hit = sb.shots.map((s, i) => (s.start < to - 0.05 && s.end > from + 0.05 ? i : -1)).filter((i) => i >= 0);
    if (!hit.length) throw new Error('Aucun plan dans cette plage.');
    if (hit.length === sb.shots.length && !String(op.script || '').trim()) throw new Error('Impossible de vider toute la video.');
    for (const i of hit.slice().reverse()) {
      sb.shots.splice(i, 1);
      sb.lines = sb.lines.filter((l) => l.shot !== i);
      for (const l of sb.lines) if (l.shot > i) l.shot--;
    }
    op = { op: 'addShot', at: hit[0], script: op.script, replaced: hit.length };
  }
  if (op.op === 'delShot') {
    const i = op.shot | 0;
    if (!sb.shots[i]) throw new Error('Plan introuvable.');
    if (sb.shots.length < 2) throw new Error('Impossible de supprimer le seul plan de la vidéo.');
    sb.shots.splice(i, 1);
    sb.lines = sb.lines.filter((l) => l.shot !== i);
    for (const l of sb.lines) if (l.shot > i) l.shot--;
    done = `Plan ${i + 1} supprimé`;
  } else if (op.op === 'addShot') {
    const at = Math.max(0, Math.min(sb.shots.length, op.at | 0));
    let mini = String(op.script || '').replace(/\r/g, '').trim().slice(0, 4000);
    if (!mini) throw new Error('Écris le texte ou le petit script du plan à insérer.');
    const style = sb.style || 'blocks';
    // sans [plan] : mise en scene automatique par regles locales, comme l'onglet « Texte libre »
    if (!/^\s*\[/m.test(mini)) mini = direct(mini, style).split('\n').filter((r) => !r.startsWith('#')).join('\n').replace(/\[(office-night|office-day|studio) \| /g, '[');
    let head = '';
    try { head = fs.readFileSync(path.join(dir, 'script.txt'), 'utf8').replace(/\r/g, '').split('\n').filter((r) => /^\s*#/.test(r) && !/^\s*#\s*(title|titre)\s*:/i.test(r)).join('\n'); } catch {}
    const near = sb.shots[at - 1] || sb.shots[at];
    // un plan vide en tete transmet le decor du plan voisin ; il est retire ensuite
    const { sb: m, warnings: w2 } = parse(`${head}\n# style: ${style}${sb.variant ? ' ' + sb.variant : ''}\n[${near?.decor || 'office-night'}]\n${mini}`);
    warnings.push(...w2);
    let shots = m.shots, lines = m.lines;
    if (!lines.some((l) => l.shot === 0)) { shots = shots.slice(1); for (const l of lines) l.shot--; }
    if (!shots.length) throw new Error('Ce script ne contient aucun plan.');
    for (const l of lines) if (l.speaker !== 'NARRATOR' && !sb.cast[l.speaker]) sb.cast[l.speaker] = { type: 'off', voice: m.cast[l.speaker]?.voice || 'andrew' };
    voiced = await speak(dir, sb, lines, warnings, prefix);
    for (const l of sb.lines) if (l.shot >= at) l.shot += shots.length;
    for (const l of lines) l.shot += at;
    sb.shots.splice(at, 0, ...shots);
    let idx = sb.lines.findIndex((l) => l.shot >= at + shots.length);
    if (idx < 0) idx = sb.lines.length;
    sb.lines.splice(idx, 0, ...lines);
    done = op.replaced ? `${op.replaced} plan(s) remplacé(s) par ${shots.length} nouveau(x)` : `${shots.length} plan(s) inséré(s) en position ${at + 1}`;
  } else if (op.op === 'setLine') {
    const l = sb.lines[op.line | 0];
    if (!l) throw new Error('Réplique introuvable.');
    const text = cleanText(op.text ?? l.text);
    if (!text) throw new Error('Le texte de la voix est vide.');
    const oldEnd = l.end, oldDur = l.dur;
    l.text = text; delete l.own; delete l.jeuSrc; delete l.vbSrc; setVoice(l, op.voice); setSound(l);
    voiced = await speak(dir, sb, [l], warnings, prefix);
    pivot = { shot: sb.shots[l.shot], at: oldEnd, delta: l.dur - oldDur };
    done = 'Voix refaite';
  } else if (op.op === 'addLine') {
    const text = cleanText(op.text), t = Math.max(0, +op.at || 0);
    if (!text) throw new Error('Écris le texte que la voix doit dire.');
    let si = sb.shots.findIndex((s) => t >= s.start && t < s.end);
    if (si < 0) si = sb.shots.length - 1;
    let idx = -1;
    sb.lines.forEach((l, k) => { if (l.shot < si || (l.shot === si && l.start <= t)) idx = k; });
    const speaker = /^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(String(op.speaker || '')) ? String(op.speaker).toUpperCase() : 'NARRATOR';
    if (speaker !== 'NARRATOR' && !sb.cast[speaker]) sb.cast[speaker] = { type: 'off', voice: 'andrew' };
    const nl = { speaker, emotion: 'neutral', gesture: null, text, shot: si };
    setVoice(nl, op.voice); setSound(nl);
    voiced = await speak(dir, sb, [nl], warnings, prefix);
    const before = idx >= 0 && sb.lines[idx].shot === si ? sb.lines[idx].end : sb.shots[si].start;
    sb.lines.splice(idx + 1, 0, nl);
    pivot = { shot: sb.shots[si], at: before + 0.01, delta: nl.dur + 0.16 };
    done = 'Voix ajoutée';
  } else if (op.op === 'ownVoice') {
    // Sa propre voix : un enregistrement lu d'une traite. Whisper retrouve chaque mot, on decoupe une tranche par replique.
    const recName = path.basename(String(op.file || ''));
    const rec = path.join(dir, recName);
    if (!/^rec_[\w-]+\.\w+$/.test(recName) || !fs.existsSync(rec)) throw new Error('Enregistrement introuvable.');
    const targets = (op.line != null ? [sb.lines[op.line | 0]] : sb.lines).filter((l) => l && !l.sound && l.text);
    if (!targets.length) throw new Error('Aucune réplique à dire.');
    const wav = path.join(dir, `${prefix}rec.wav`), outJ = path.join(dir, `${prefix}rec.json`);
    await run('ffmpeg', ['-y', '-v', 'error', '-i', rec, '-vn', '-ac', '1', '-ar', '48000', '-af', 'highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11', wav]);
    const total = await duration(wav);
    const threads = { eco: 2, balanced: 4, max: 8 }[powerModes().mode] || 4;
    await run('python', [path.join(ROOT, 'align.py'), wav, outJ, String(threads), targets.map((l) => l.text).join(' ')]);
    const heardAll = JSON.parse(fs.readFileSync(outJ, 'utf8'));
    const { cut } = await sliceByScript({ wav, heardWords: heardAll.words, total, targets, dir, prefix, warnings });
    for (const f of [wav, outJ]) { try { fs.unlinkSync(f); } catch {} }
    done = `Ta voix posée sur ${cut} réplique(s) sur ${targets.length}`;
    byWho = `ta voix + Whisper en ${heardAll.seconds} s (sur ton PC, 0 token)`;
  } else throw new Error('Retouche inconnue.');

  timeline(sb, warnings); speechChecks(sb, warnings);
  // les sons, coupes et sous-titres libres suivent le plan dans lequel ils etaient ; ceux d'un plan supprime disparaissent
  const map = (t) => {
    if (t >= oldDuration - 1e-6) return sb.duration;
    const s = sb.shots.find((x) => x._o && t >= x._o[0] - 1e-6 && t < x._o[1]);
    if (!s) return null;
    let n = t + s.start - s._o[0];
    if (pivot && s === pivot.shot && t >= pivot.at) n += pivot.delta;
    return +Math.max(0, Math.min(sb.duration, n)).toFixed(3);
  };
  sb.sfxUser = (sb.sfxUser || []).map((x) => ({ ...x, at: map(x.at) })).filter((x) => x.at != null);
  sb.cuts = (sb.cuts || []).map((c) => [map(c[0]), map(c[1])]).filter((c) => c[0] != null && c[1] != null && c[1] - c[0] > 0.03);
  sb.captions = (sb.captions || []).map((c) => { const s = map(c.s); return s == null ? null : caption(c.text, s, s + (c.e - c.s)); }).filter(Boolean);
  for (const s of sb.shots) delete s._o;
  settle(dir, sb);
  fs.writeFileSync(file, JSON.stringify(sb, null, 1));
  await remix(id);
  const seconds = +((Date.now() - t0) / 1000).toFixed(1);
  try {
    const mf = path.join(dir, 'meta.json');
    const meta = JSON.parse(fs.readFileSync(mf, 'utf8'));
    Object.assign(meta, { duration: sb.duration, lines: sb.lines.length, shots: sb.shots.length });
    meta.edits = [...(meta.edits || []), { what: done, at: Date.now(), seconds, voices: voiced.jobs.length, by: byWho || (voiced.jobs.length ? 'éditeur + edge-tts (sur ton PC, 0 token)' : 'éditeur (sur ton PC, 0 token)') }].slice(-20);
    fs.writeFileSync(mf, JSON.stringify(meta, null, 1));
  } catch {}
  return { ok: true, done, by: byWho, seconds, voices: voiced.jobs.length, duration: sb.duration, lines: sb.lines.length, shots: sb.shots.length, warnings };
}

// Refait la piste audio d'un projet apres une retouche (sons ajoutes ou deplaces, musique), sans refaire la voix.
// Musique de fond (sb.music) : en boucle si trop courte, fondu d'entree et de sortie, baissee automatiquement quand une voix parle.
export async function remix(id) {
  const dir = path.join(OUT, id);
  const sb = JSON.parse(fs.readFileSync(path.join(dir, 'storyboard.json'), 'utf8'));
  if (sb.style === 'silent2' || sb.style === 'cine') return;   // la bande-son est la partition : rien a remixer
  if (sb.lines.some((l) => !l.audio)) throw new Error("Ce projet date d'avant l'editeur : relance l'apercu pour le recreer.");
  const voices = sb.lines.map((l) => ({ file: path.isAbsolute(l.audio) ? l.audio : path.join(dir, l.audio), at: l.start, volume: l.loud ? 1.8 : 1 })).filter((t) => fs.existsSync(t.file));
  const fx = [
    ...(sb.sfxAuto || []),
    ...(sb.sfxUser || []).map((s) => ({ file: lookup([SOUNDS], s.file), at: Math.max(0, +s.at || 0), volume: s.volume ?? 0.8, dur: +s.dur || 0 })),
  ].filter((t) => t.file && fs.existsSync(t.file));
  const musicFile = sb.music ? findMusic(sb.music.name) : null;
  const args = ['-y', '-v', 'error'];
  for (const t of [...voices, ...fx]) args.push('-i', t.file);
  if (musicFile) args.push('-stream_loop', '-1', '-i', musicFile);
  const one = (t, i, tag) => `[${i}:a]${t.dur ? `atrim=0:${t.dur},` : ''}aresample=48000,aformat=channel_layouts=stereo,volume=${t.volume},adelay=${Math.round(t.at * 1000)}:all=1[${tag}${i}]`;
  const all = [...voices, ...fx], parts = all.map((t, i) => one(t, i, 'a'));
  const nv = voices.length, tag = (from, to) => Array.from({ length: to - from }, (_, k) => `[a${from + k}]`).join('');
  const dur = sb.duration;
  let last;
  if (musicFile) {
    const gain = Math.max(0, Math.min(2, ((sb.music.volume ?? 25) / 100) * 1.5));   // 25 = fond discret sous la voix
    const fin = 1.2, fout = Math.min(2, dur / 3);
    parts.push(`${tag(0, nv)}amix=inputs=${nv}:normalize=0:duration=longest[vm]`, `[vm]asplit=2[vm1][vk0]`, `[vk0]apad=whole_dur=${dur}[vk]`);
    parts.push(`[${all.length}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${dur},volume=${gain},afade=t=in:d=${fin},afade=t=out:st=${Math.max(0, dur - fout).toFixed(2)}:d=${fout.toFixed(2)}[mu]`);
    parts.push('[mu][vk]sidechaincompress=threshold=0.03:ratio=6:attack=30:release=600:makeup=1[md]');
    parts.push(`[vm1]${tag(nv, all.length)}[md]amix=inputs=${2 + fx.length}:normalize=0:duration=longest,apad,loudnorm=I=-15:TP=-1.5:LRA=11[out]`);
  } else {
    parts.push(`${tag(0, all.length)}amix=inputs=${all.length}:normalize=0:duration=longest,apad,loudnorm=I=-15:TP=-1.5:LRA=11[out]`);
  }
  args.push('-filter_complex', parts.join(';'), '-map', '[out]', '-t', String(dur), '-c:a', 'aac', '-b:a', '160k', path.join(dir, 'audio.m4a'));
  await run('ffmpeg', args);
  creditsFor(dir, sb, [...fx.map((t) => t.file), ...(musicFile ? [musicFile] : [])]);
}

// Credits : la liste des sons et musiques utilises (credits.json), et leur texte d'attribution recopie dans la description a publier.
const CREDIT_MARK = '— Musique et sons —';
function creditsFor(dir, sb, files) {
  const all = soundCredits(), used = [];
  for (const f of new Set(files.map(soundRel))) {
    const c = all[f]; if (!c) continue;
    used.push({ file: f, title: c.title, author: c.author, license: c.license, required: c.kind === 'music' || !!c.attribution_required, attribution: c.attribution });
  }
  used.sort((a, b) => (a.file.startsWith('music/') ? 0 : 1) - (b.file.startsWith('music/') ? 0 : 1) || a.file.localeCompare(b.file));
  fs.writeFileSync(path.join(dir, 'credits.json'), JSON.stringify(used, null, 1));
  const need = used.filter((u) => u.required);
  const pj = path.join(dir, 'publication.json');
  let pub = null;
  try { pub = JSON.parse(fs.readFileSync(pj, 'utf8')); } catch {}
  if (!pub && !need.length) return;
  pub ||= { channel: '', titles: [sb.title], description: '', hashtags: '', by: 'studio' };
  let d = String(pub.description || ''); const k = d.indexOf(CREDIT_MARK);
  if (k >= 0) d = d.slice(0, k).replace(/\s+$/, '');
  if (need.length) d = (d ? d + '\n\n' : '') + CREDIT_MARK + '\n' + need.map((u) => u.attribution).join('\n\n');
  pub.description = d;
  fs.writeFileSync(pj, JSON.stringify(pub, null, 1));
  fs.writeFileSync(path.join(dir, 'publication.txt'), [
    pub.channel ? `Chaîne conseillée : ${pub.channel}\n` : '', 'TITRE (au choix)', ...(pub.titles || []).map((t) => `- ${t}`), '', 'DESCRIPTION', pub.description, '', pub.hashtags || '', ''].join('\n'));
}

function findBrowser() {
  const c = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ];
  const hit = c.find((p) => fs.existsSync(p));
  if (!hit) throw new Error('Ni Chrome ni Edge trouves pour le rendu.');
  return hit;
}

// Couverture (miniature) 1080x1920 : une image de la video, floutee et assombrie, avec le texte d'accroche en tres gros.
// Dessinee par le navigateur sans fenetre (comme le rendu), enregistree dans cover.jpg a cote de la video.
const COVER_ACCENT = { blocks: '#ffb35c', stick: '#ffd23f', motion: '#8fa8ff', board: '#ffd23f', toon: '#ffb703', story: '#f0cf7a', silent: '#f4f4f4', silent2: '#e8dcc0', pixel: '#6bff6b', diorama: '#f5c542', cinema: '#ff9b3d', cine: '#ff7a3d' };
export const COVER_SECONDS = 0.15;
export const coverText = (sb) => String(sb.cover || sb.title || '').replace(/\s+/g, ' ').trim();
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function makeCover(id, { frameFrom, at = 0.6, text } = {}) {
  const dir = path.join(OUT, id), sbf = path.join(dir, 'storyboard.json');
  const sb = JSON.parse(fs.readFileSync(sbf, 'utf8'));
  let src = frameFrom, t = at;
  if (!src) {   // la video la plus recente du projet ; si elle commence deja par la couverture, on saute ces premieres images
    const last = [...(JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')).renders || [])].reverse().find((r) => fs.existsSync(path.join(dir, r.file)));
    if (!last) throw new Error("Pas encore de video : lance d'abord un apercu, la couverture est tiree d'une image de la video.");
    src = path.join(dir, last.file); t = at + (last.cover ? COVER_SECONDS + 0.05 : 0);
  }
  const frame = path.join(dir, '_cover_src.jpg');
  await run('ffmpeg', ['-y', '-v', 'error', '-ss', t.toFixed(2), '-i', src, '-frames:v', '1', '-q:v', '2', frame]).catch(() => run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-frames:v', '1', '-q:v', '2', frame]));
  const accent = COVER_ACCENT[sb.style || 'blocks'] || '#ffd23f';
  const words = String(text ?? coverText(sb)).toUpperCase().split(' ').filter(Boolean);
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;width:1080px;height:1920px;position:relative;overflow:hidden;background:#111">
<img src="data:image/jpeg;base64,${fs.readFileSync(frame).toString('base64')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(12px) brightness(.72) saturate(1.25);transform:scale(1.12)">
<div style="position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 35%,rgba(0,0,0,.65) 100%)"></div>
<div id="t" style="position:absolute;left:70px;right:70px;top:50%;transform:translateY(-50%);text-align:center;font:900 230px/1.02 Impact,'Arial Black',sans-serif;color:#fff;-webkit-text-stroke:16px #000;paint-order:stroke fill;text-shadow:0 12px 0 #000">${words.map((w, i) => `<span style="display:inline-block;margin:0 .12em;${i === words.length - 1 ? `color:${accent}` : ''}">${esc(w)}</span>`).join(' ')}</div>
<div style="position:absolute;left:290px;right:290px;top:1410px;height:18px;border-radius:9px;background:${accent};box-shadow:0 0 0 6px #000"></div></body>`;
  const { default: puppeteer } = await import('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: true, args: ['--hide-scrollbars', '--window-size=1080,1920'], defaultViewport: { width: 1080, height: 1920, deviceScaleFactor: 1 } });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => {   // plus grand possible : le texte tient dans 940 px de large et 1000 px de haut
      const el = document.getElementById('t'); let fs = 230;
      while (fs > 60 && (el.scrollHeight > 1000 || [...el.children].some((c) => c.offsetWidth > 940))) { fs -= 6; el.style.fontSize = fs + 'px'; }
    });
    await page.screenshot({ path: path.join(dir, 'cover.jpg'), type: 'jpeg', quality: 92 });
  } finally { await browser.close(); }
  try { fs.unlinkSync(frame); } catch {}
  return path.join(dir, 'cover.jpg');
}

let nvenc = null;
async function hasNvenc() {
  if (nvenc === null) {
    try { await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=256x256:d=0.2', '-c:v', 'h264_nvenc', '-f', 'null', '-']); nvenc = true; } catch { nvenc = false; }
  }
  return nvenc;
}

// ----- puissance du rendu : combien de navigateurs dessinent en meme temps -----
const SETTINGS = path.join(ROOT, 'settings.json');
export function powerModes() {
  const cores = os.cpus().length, ram = os.totalmem() / 1e9;
  const balanced = Math.max(1, Math.min(2, Math.floor(cores / 4), Math.floor(ram / 6)));
  const maximum = Math.max(balanced, Math.min(4, Math.floor(cores / 2), Math.floor(ram / 3)));
  let mode = 'balanced';
  try { mode = JSON.parse(fs.readFileSync(SETTINGS, 'utf8')).render_mode || mode; } catch {}
  const options = [
    { id: 'eco', workers: 1, label: 'Économe', desc: 'Un seul navigateur. Le plus lent, mais le PC reste totalement libre.' },
    { id: 'balanced', workers: balanced, label: 'Équilibré (recommandé)', desc: 'Rapide tout en te laissant utiliser le PC pendant le rendu.' },
    { id: 'max', workers: maximum, label: 'Maximum', desc: 'Le plus rapide. Le PC devient lent pendant le rendu : ferme les autres applications.' },
  ];
  if (!options.some((o) => o.id === mode)) mode = 'balanced';
  return { mode, options, pc: { cores, ram: +ram.toFixed(1), free: +(os.freemem() / 1e9).toFixed(1) } };
}
export function setPowerMode(mode) {
  if (!['eco', 'balanced', 'max'].includes(mode)) throw new Error('Mode inconnu');
  let cur = {}; try { cur = JSON.parse(fs.readFileSync(SETTINGS, 'utf8')); } catch {}
  fs.writeFileSync(SETTINGS, JSON.stringify({ ...cur, render_mode: mode }, null, 1));
  return powerModes();
}
const gentle = (pid) => { try { if (pid) os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {} };

// Versets et hadiths : la signature des cartes "verse" d'un projet. Le rendu final exige que l'utilisateur ait coche
// « relu par moi » pour exactement ce texte ; toute modification d'une carte annule la relecture.
export const sacredSign = (sb) => { const v = sb.shots.filter((s) => s.scene === 'verse').map((s) => s.sceneArg || ''); return v.length ? JSON.stringify(v) : ''; };

// Rendu partiel : chaque plan devient un petit fichier garde dans cache/seg. Un plan qui n'a pas change
// (meme image, meme texte, meme instant, meme code) est repris tel quel ; seuls les plans modifies sont redessines.
const SEG = path.join(ROOT, 'cache', 'seg');
const PERF = { draw: 0, shot: 0, n: 0 };   // chronometre du rendu (dessin vs capture), affiche en fin de rendu
export async function render(id, { quality = 'draft', port, onProgress = () => {}, workers, cover } = {}) {
  const dir = path.join(OUT, id);
  const sb = JSON.parse(fs.readFileSync(path.join(dir, 'storyboard.json'), 'utf8'));
  const sign = sacredSign(sb);
  if (sign && quality === 'final') {
    if (sb.shots.some((s) => s.scene === 'verse' && String(s.sceneArg || '').split(';').map((x) => x.trim()).filter(Boolean).length < 3)) throw new Error('Rendu final refusé : une carte verset/hadith est incomplète (texte arabe ; traduction ; référence).');
    if (sb.reviewed !== sign) throw new Error('Rendu final refusé : cette vidéo contient un verset ou un hadith. Ouvre-la dans « Vidéos animées », relis le texte arabe, la traduction et la référence, puis coche « Relu par moi ».');
  }
  const [w0, h0] = QUALITY[quality] || QUALITY.draft, [w, h] = sb.format === 'wide' ? [h0, w0] : [w0, h0];   // « # format: wide » : 1920x1080
  const fps = sb.fps || 30;
  const cuts = (sb.cuts || []).filter((c) => c[1] > c[0]);   // passages retires dans l'editeur
  const inCut = (t) => cuts.some(([s, e]) => t >= s && t < e);
  const total = Math.ceil(sb.duration * fps);
  fs.mkdirSync(SEG, { recursive: true });
  for (const f of fs.readdirSync(SEG)) {   // menage : segments non utilises depuis 7 jours, ou restes d'un rendu interrompu
    const p = path.join(SEG, f);
    try { if (f.includes('.part.') || Date.now() - fs.statSync(p).mtimeMs > 2 * 864e5) fs.unlinkSync(p); } catch {}
  }
  const stamp = ['engine.js', 'stick.js', 'motion.js', 'board.js', 'toon.js', 'story.js', 'silent.js', 'silent2.js', 'silent2/scene.js', 'silent2/sets2.js', 'silent2/chars2.js', 'silent2/props2.js', 'silent2/poses2.js', 'silent2/ink.js', 'silent2/figure.js', 'silent2/heads.js', 'silent2/cards.js', 'silent2/film.js', 'silent2/redraw.js', 'pixel.js', 'diorama.js', 'cinema.js', 'cine.js', 'cine/world.js', 'cine/actors.js', 'cine/director.js', 'cine/town/town.js', 'hud.js', 'world.js', 'stage.html'].map((f) => { try { return Math.round(fs.statSync(path.join(ROOT, 'public', f)).mtimeMs); } catch { return 0; } }).join('|');
  const common = JSON.stringify([sb.cast, sb.style || 'blocks', sb.title, quality, fps, stamp, ...(sb.look ? [sb.look] : []), ...(sb.variant ? [sb.variant] : []), ...(sb.brand ? [sb.brand] : [])]);   // la marque (nom, logo) change l'image : elle fait partie de la clé du cache
  const shots = sb.shots.map((s, i) => {
    const frames = [];
    const a = Math.ceil(s.start * fps - 1e-6), b = i === sb.shots.length - 1 ? total : Math.ceil(s.end * fps - 1e-6);
    for (let f = a; f < b; f++) if (!inCut(f / fps)) frames.push(f);
    const lines = sb.lines.filter((l) => l.shot === i);
    const prev = sb.lines.filter((l) => l.shot < i).pop() || null;
    const caps = (sb.captions || []).filter((c) => c.e + 0.4 > s.start && c.s < s.end);
    const key = common + JSON.stringify([s, lines, prev, cuts.filter(([cs, ce]) => ce > s.start && cs < s.end), ...(caps.length ? [caps] : [])]);
    return { i, frames, file: path.join(SEG, `${quality}_${crypto.createHash('sha1').update(key).digest('hex').slice(0, 18)}.mp4`) };
  }).filter((x) => x.frames.length);
  const todo = shots.filter((x) => !fs.existsSync(x.file));
  for (const x of shots) if (!todo.includes(x)) { try { const now = new Date(); fs.utimesSync(x.file, now, now); } catch {} }
  const todoFrames = todo.reduce((n, x) => n + x.frames.length, 0);
  const power = powerModes(), calm = power.mode !== 'max';
  const n = Math.max(1, Math.min(workers || power.options.find((o) => o.id === power.mode).workers, todo.length, Math.ceil(todoFrames / 90)));
  const file = path.join(dir, `${id}_${quality}.mp4`);
  const enc = (await hasNvenc())
    ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '21', '-b:v', '0']
    : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19'];
  const t0 = Date.now();
  let done = 0;
  let checked = false;
  const overflow = [];   // textes HTML (sous-titre, incrustations) qui sortent de l'image, releves au milieu de chaque plan redessine
  if (todo.length) {
    const { default: puppeteer } = await import('puppeteer-core');
    const exe = findBrowser();
    const queue = [...todo].sort((a, b) => b.frames.length - a.frames.length);
    const work = async () => {
      const browser = await puppeteer.launch({
        executablePath: exe, headless: true,
        args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio', `--window-size=${w},${h}`],
        defaultViewport: { width: w, height: h, deviceScaleFactor: 1 },
      });
      if (calm) gentle(browser.process()?.pid);   // priorite basse : le PC reste utilisable
      try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${port}/stage.html?id=${encodeURIComponent(id)}`, { waitUntil: 'load' });
        await page.waitForFunction('window.READY || window.STAGE_ERROR', { timeout: 60000 });
        const stageErr = await page.evaluate('window.STAGE_ERROR || null');
        if (stageErr) throw new Error('Scene : ' + stageErr);
        // controle automatique du style (cine : camera dans un objet, objet devant l'objectif, meuble traverse), une seule fois
        if (!checked && (checked = true) && await page.evaluate('typeof window.CHECK === "function"')) {
          let grave = [];
          try { for (const c of await page.evaluate(() => window.CHECK())) { overflow.push({ shot: c.shot - 1, what: `${c.what} vers ${c.t} s` }); if (c.grave) grave.push(`plan ${c.shot}, ${c.what} vers ${c.t} s`); } } catch (e) { console.log('controle : ' + e.message); }
          // 09/12 : une faute physique (meuble ou voiture traverse, personnages superposes, course sur place, voitures qui se chevauchent)
          // bloque le rendu final. Le brouillon passe pour qu'on voie. Contournement volontaire seulement : CINE_FORCE=1.
          if (grave.length && quality === 'final' && process.env.CINE_FORCE !== '1') throw new Error(`Rendu final refuse, ${grave.length} faute(s) physique(s) : ` + grave.slice(0, 20).join(' | '));
        }
        let cdp = null;
        while (queue.length) {
          const shot = queue.shift(), tmp = shot.file.replace(/\.mp4$/, '.part.mp4');
          const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', ...enc, '-pix_fmt', 'yuv420p', '-an', tmp], { windowsHide: true });
          if (calm) gentle(ff.pid);
          let ffErr = '';
          ff.stderr.on('data', (d) => (ffErr += d));
          const closed = new Promise((resolve, reject) => { ff.on('error', reject); ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg : ' + ffErr.slice(-400))))); });
          try {
            for (const f of shot.frames) {
              const tA = Date.now(); await page.evaluate((t) => window.renderAt(t), f / fps); PERF.draw += Date.now() - tA;
              if (f === shot.frames[shot.frames.length >> 1]) {
                const out = await page.evaluate(() => [...document.querySelectorAll('#caption, #overlays .ov')].filter((el) => { let r = el.getBoundingClientRect(); if (el.id === 'caption') { const g = document.createRange(); g.selectNodeContents(el); r = g.getBoundingClientRect(); } return el.textContent.trim() && +getComputedStyle(el).opacity > 0.5 && (r.left < -2 || r.right > innerWidth + 2 || r.bottom > innerHeight + 2 || r.top < -2); }).map((el) => (el.id === 'caption' ? 'le sous-titre' : 'une incrustation') + ' « ' + el.textContent.trim().slice(0, 30) + ' »'));
                for (const what of out) overflow.push({ shot: shot.i, what });
              }
              const tB = Date.now(); let buf; if (process.env.CAPTURE !== 'cdp') buf = await page.screenshot({ type: 'jpeg', quality: 93, optimizeForSpeed: true }); else { /* capture puppeteer par defaut (mesure du 09/12 : 185 ms contre 757 ms en appel direct) */ cdp ||= await page.createCDPSession(); buf = Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, optimizeForSpeed: true, fromSurface: true })).data, 'base64'); } PERF.shot += Date.now() - tB; PERF.n++;   // capture directe (sans la couche puppeteer)
              if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
              if (++done % 10 === 0) onProgress((done / todoFrames) * 0.97);
            }
            ff.stdin.end();
            await closed;
            fs.renameSync(tmp, shot.file);
          } catch (e) {
            try { ff.kill(); } catch {}
            throw e;
          }
        }
      } finally {
        await browser.close();
      }
    };
    await Promise.all(Array.from({ length: n }, () => work()));
    if (PERF.n) console.log(`  temps par image : dessin ${(PERF.draw / PERF.n).toFixed(0)} ms, capture ${(PERF.shot / PERF.n).toFixed(0)} ms (${PERF.n} images, ${n} navigateur(s))`);
  }
  // couverture au debut : l'image fixe occupe les 0,15 premieres secondes ; le son (et tout le reste) commence juste apres, donc les sous-titres restent cales sur la voix
  const coverOn = sb.coverStart !== false && !!(cover ?? sb.coverStart ?? quality === 'final') && shots.length > 0;
  const coverFrames = coverOn ? Math.max(1, Math.round(COVER_SECONDS * fps)) : 0, coverShift = coverFrames / fps;
  const coverSeg = path.join(dir, '_cover.mp4');
  if (coverOn) {
    if (!fs.existsSync(path.join(dir, 'cover.jpg'))) await makeCover(id, { frameFrom: shots[0].file, at: 0.5 }).catch(() => makeCover(id, { frameFrom: shots[0].file, at: 0 }));
    await run('ffmpeg', ['-y', '-v', 'error', '-loop', '1', '-framerate', String(fps), '-i', path.join(dir, 'cover.jpg'), '-frames:v', String(coverFrames), '-vf', `scale=${w}:${h}`, ...enc, '-pix_fmt', 'yuv420p', '-an', coverSeg]);
  }
  const list = path.join(dir, '_segs.txt');
  try {
    fs.writeFileSync(list, (coverOn ? `file '${coverSeg.replace(/\\/g, '/')}'\n` : '') + shots.map((x) => `file '${x.file.replace(/\\/g, '/')}'\n`).join(''));
    const afs = [...(cuts.length ? [`aselect='not(${cuts.map(([s, e]) => `between(t,${s},${e})`).join('+')})',asetpts=N/SR/TB`] : []), ...(coverOn ? [`adelay=${Math.round(coverShift * 1000)}:all=1`] : [])];
    const audioArgs = afs.length ? ['-af', afs.join(','), '-c:a', 'aac', '-b:a', '160k'] : ['-c:a', 'copy'];
    await run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-i', path.join(dir, 'audio.m4a'),
      '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...audioArgs, '-movflags', '+faststart', file]);
  } finally {
    try { fs.unlinkSync(list); } catch {}
    try { fs.unlinkSync(coverSeg); } catch {}
  }
  onProgress(1);
  const seconds = (Date.now() - t0) / 1000;
  const note = `${todo.length} plan(s) recalculé(s) sur ${shots.length}`;
  try {
    const mf = path.join(dir, 'meta.json');
    const meta = JSON.parse(fs.readFileSync(mf, 'utf8'));
    meta.renders = [...(meta.renders || []), { quality, file: path.basename(file), seconds: +seconds.toFixed(1), at: Date.now(), by: `${todo.length ? n : 0} navigateur(s) + ffmpeg (local)`, note, ...(coverOn ? { cover: true } : {}) }].slice(-10);
    fs.writeFileSync(mf, JSON.stringify(meta, null, 1));
  } catch {}
  return { file, seconds, frames: shots.reduce((k, x) => k + x.frames.length, 0), width: w, height: h, encoder: enc[1], workers: todo.length ? n : 0, recalculated: todo.length, shots: shots.length, note, overflow, cover: coverOn };
}
