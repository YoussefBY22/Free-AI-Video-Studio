// Style "silent" : film muet des annees 20 projete dans une salle. Silhouettes aux proportions humaines, lavis gris et hachures,
// cartons de texte, pellicule qui tremble et se raye, mouvement saccade (16 images par seconde) comme une camera a manivelle.
import { createHud } from '/hud.js';

const W = 1080, H = 1920, CX = 540;
const SX = 50, SY = 250, SW = 980, SH = 735, GROUND = 600;   // l'ecran 4:3 et le sol, en coordonnees de l'ecran
const INK = '#14120e', DARK = '#45413a', MID = '#8b8576', PALE = '#c2baa6', WHITE = '#ece5d2';
const { sin, cos, abs, max, min, PI, floor } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export const SCENES = ['alone', 'walk', 'run', 'chase', 'meet', 'point', 'fall', 'dance', 'sit', 'cheer', 'think', 'carry', 'card', 'shout', 'tender', 'title'];
export const BACKS = ['street', 'room', 'park', 'factory', 'station', 'hill'];
const MARKS = [{ hat: 'bowler' }, { hat: 'cloche', dress: true }, { hat: 'cap', small: true }, { hat: 'top', cane: true }];

function hatch(c, x, y, w, h, gap = 12, alpha = 0.3) {
  c.save(); c.strokeStyle = INK; c.globalAlpha *= alpha; c.lineWidth = 2; c.beginPath();
  for (let d = -h; d < w + h; d += gap) { c.moveTo(x + d, y); c.lineTo(x + d + h, y + h); }
  c.stroke(); c.restore();
}

// ---------- decors, peints en valeurs de gris ----------
function backdrop(c, name, t, scroll) {
  const g = c.createLinearGradient(0, 0, 0, GROUND); g.addColorStop(0, PALE); g.addColorStop(1, WHITE); c.fillStyle = g; c.fillRect(0, 0, SW, SH);
  const sx = -((scroll * 220) % 330);
  c.strokeStyle = INK; c.lineWidth = 4; c.lineJoin = 'round';
  if (name === 'room') {
    c.fillStyle = PALE; c.fillRect(0, 0, SW, GROUND); for (let x = 20; x < SW; x += 60) { c.fillStyle = 'rgba(20,18,14,.08)'; c.fillRect(x, 0, 22, GROUND); }
    c.fillStyle = WHITE; c.fillRect(110, 110, 230, 270); c.strokeRect(110, 110, 230, 270); c.beginPath(); c.moveTo(225, 110); c.lineTo(225, 380); c.moveTo(110, 245); c.lineTo(340, 245); c.stroke();
    c.fillStyle = DARK; c.fillRect(640, 150, 190, 150); c.strokeRect(640, 150, 190, 150); c.fillStyle = MID; c.fillRect(660, 170, 150, 110);
    c.fillStyle = DARK; c.fillRect(0, GROUND - 26, SW, 26);
  } else if (name === 'park') {
    c.fillStyle = MID; c.beginPath(); c.moveTo(0, GROUND); c.quadraticCurveTo(300, GROUND - 150, 620, GROUND); c.fill();
    for (let i = -1; i < 4; i++) { const x = i * 330 + 150 + sx; c.fillStyle = INK; c.fillRect(x - 13, GROUND - 260, 26, 260); c.fillStyle = DARK; c.beginPath(); c.arc(x, GROUND - 320, 120, 0, PI * 2); c.fill(); c.save(); c.beginPath(); c.arc(x, GROUND - 320, 120, 0, PI * 2); c.clip(); hatch(c, x - 120, GROUND - 440, 240, 240, 10, 0.5); c.restore(); }
  } else if (name === 'factory') {
    for (const [x, w, hh] of [[60, 260, 250], [330, 330, 330], [680, 240, 220]]) { c.fillStyle = DARK; c.fillRect(x, GROUND - hh, w, hh); c.strokeRect(x, GROUND - hh, w, hh); c.fillStyle = WHITE; for (let i = 0; i < w / 70 - 1; i++) c.fillRect(x + 26 + i * 70, GROUND - hh + 50, 32, 46); }
    for (const [x, hh] of [[150, 420], [520, 500], [770, 380]]) { c.fillStyle = INK; c.fillRect(x, GROUND - hh, 44, hh); for (let i = 0; i < 5; i++) { const u = (t * 0.25 + i / 5) % 1; c.fillStyle = `rgba(69,65,58,${0.7 * (1 - u)})`; c.beginPath(); c.arc(x + 22 + 70 * u + 16 * sin(u * 7 + x), GROUND - hh - 20 - u * 150, 22 + u * 44, 0, PI * 2); c.fill(); } }
  } else if (name === 'station') {
    c.fillStyle = INK; const tx = 560 + 6 * sin(t * 9); c.fillRect(tx, GROUND - 190, 380, 150); c.fillRect(tx + 250, GROUND - 270, 130, 90); c.fillRect(tx + 40, GROUND - 260, 46, 80);
    c.fillStyle = WHITE; c.fillRect(tx + 275, GROUND - 250, 80, 46);
    for (const wx of [tx + 70, tx + 190, tx + 310]) { c.fillStyle = DARK; c.beginPath(); c.arc(wx, GROUND - 34, 40, 0, PI * 2); c.fill(); c.stroke(); }
    for (let i = 0; i < 6; i++) { const u = (t * 0.35 + i / 6) % 1; c.fillStyle = `rgba(236,229,210,${0.85 * (1 - u)})`; c.beginPath(); c.arc(tx + 62 - u * 260, GROUND - 280 - u * 120, 26 + u * 60, 0, PI * 2); c.fill(); }
    c.fillStyle = DARK; c.fillRect(0, GROUND - 12, SW, 12);
  } else if (name === 'hill') {
    c.fillStyle = MID; c.beginPath(); c.moveTo(0, GROUND - 240); c.lineTo(SW, GROUND); c.lineTo(0, GROUND); c.fill(); c.stroke();
    c.save(); c.beginPath(); c.moveTo(0, GROUND - 240); c.lineTo(SW, GROUND); c.lineTo(0, GROUND); c.clip(); hatch(c, 0, GROUND - 240, SW, 240, 16, 0.35); c.restore();
    c.fillStyle = WHITE; c.beginPath(); c.arc(760, 150, 62, 0, PI * 2); c.fill(); c.stroke();
  } else {   // street
    for (let i = -1; i < 5; i++) { const x = i * 330 + sx, hh = 330 + 110 * ((i * 5 + 7) % 3); c.fillStyle = i % 2 ? MID : DARK; c.fillRect(x, GROUND - hh, 290, hh); c.strokeRect(x, GROUND - hh, 290, hh); c.save(); c.beginPath(); c.rect(x + 200, GROUND - hh, 90, hh); c.clip(); hatch(c, x, GROUND - hh, 290, hh, 10, 0.4); c.restore(); c.fillStyle = WHITE; for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) c.fillRect(x + 34 + k * 84, GROUND - hh + 44 + r * 88, 40, 54); }
    c.fillStyle = INK; c.fillRect(820 + sx * 0.0, GROUND - 300, 12, 300); c.fillStyle = WHITE; c.beginPath(); c.arc(826, GROUND - 318, 26, 0, PI * 2); c.fill(); c.stroke();
  }
  c.fillStyle = MID; c.fillRect(0, GROUND, SW, SH - GROUND); hatch(c, 0, GROUND, SW, SH - GROUND, 18, 0.25);
  c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.moveTo(0, GROUND); c.lineTo(SW, GROUND); c.stroke();
}

// ---------- silhouette articulee : jambes et bras en deux segments ----------
// pose : { lA:[angle, pli], lB, aA:[angle, pli], aB, lean, dy, rot, hatUp }
function figure(c, x, y, s, mark, p, face = 1) {
  const sc = s * (mark.small ? 0.74 : 1);
  c.save(); c.translate(x, y - (p.dy || 0) * sc); c.scale(sc * face, sc); c.rotate(p.rot || 0);
  const LEG = 78, ARM = 62, hipY = -LEG * 2 + 6, lean = p.lean || 0;
  const seg = (ox, oy, [a, k], len, w, col) => {
    const kx = ox + len * sin(a), ky = oy + len * cos(a), ex = kx + len * sin(a - k), ey = ky + len * cos(a - k);
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(ox, oy); c.lineTo(kx, ky); c.lineTo(ex, ey); c.stroke();
    return [ex, ey];
  };
  const shX = sin(lean) * 124, shY = hipY - cos(lean) * 124;
  seg(shX, shY + 8, p.aB || [0.15, 0.2], ARM, 15, DARK);   // bras et jambe du fond, plus clairs
  const fB = seg(0, hipY, p.lB || [-0.1, 0], LEG, mark.dress ? 14 : 21, DARK);
  const fA = seg(0, hipY, p.lA || [0.1, 0], LEG, mark.dress ? 14 : 21, INK);
  for (const [fx, fy] of [fB, fA]) { c.fillStyle = INK; c.beginPath(); c.ellipse(fx + 12, fy, 24, 10, 0, 0, PI * 2); c.fill(); }
  c.fillStyle = INK; c.beginPath();   // buste : veste longue, ou robe
  if (mark.dress) { c.moveTo(shX - 26, shY); c.lineTo(shX + 26, shY); c.lineTo(20, hipY - 10); c.lineTo(66, hipY + 118); c.lineTo(-66, hipY + 118); c.lineTo(-20, hipY - 10); }
  else { c.moveTo(shX - 34, shY); c.lineTo(shX + 34, shY); c.lineTo(32, hipY + 34); c.lineTo(-34, hipY + 34); }
  c.closePath(); c.fill();
  const hx = shX + sin(lean) * 44, hy = shY - 44;
  c.fillStyle = WHITE; c.beginPath(); c.moveTo(shX - 10, shY + 2); c.lineTo(shX + 12, shY + 2); c.lineTo(shX + 2, shY + 30); c.closePath(); c.fill();   // col blanc
  c.fillStyle = INK; c.beginPath(); c.arc(hx, hy, 31, 0, PI * 2); c.fill();   // tete
  c.fillStyle = PALE; c.beginPath(); c.ellipse(hx + 9, hy + 3, 17, 22, 0, 0, PI * 2); c.fill();   // le visage : une simple tache claire, de profil
  const up = (p.hatUp || 0) * 46; c.fillStyle = INK; c.save(); c.translate(hx + (p.hatUp ? 26 : 0), hy - 22 - up);
  if (mark.hat === 'bowler') { c.beginPath(); c.arc(0, 0, 30, PI, 0); c.fill(); c.fillRect(-42, -2, 84, 9); }
  else if (mark.hat === 'top') { c.fillRect(-25, -62, 50, 62); c.fillRect(-42, -3, 84, 9); }
  else if (mark.hat === 'cap') { c.beginPath(); c.arc(0, 4, 30, PI, 0); c.fill(); c.fillRect(0, 0, 46, 8); }
  else { c.beginPath(); c.arc(0, 6, 34, PI, 0); c.fill(); c.fillRect(-36, 4, 72, 12); c.fillStyle = WHITE; c.fillRect(-34, -4, 68, 6); }
  c.restore();
  const hand = seg(shX, shY + 8, p.aA || [-0.15, 0.2], ARM, 16, INK);
  if (p.prop === 'case') { c.fillStyle = DARK; c.strokeStyle = INK; c.lineWidth = 4; c.fillRect(hand[0] - 34, hand[1] + 4, 68, 50); c.strokeRect(hand[0] - 34, hand[1] + 4, 68, 50); }
  if (mark.cane && !p.prop) { c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.moveTo(hand[0], hand[1]); c.lineTo(hand[0] + 16, 0); c.stroke(); }
  c.restore();
}
const POSE = {
  alone: (ph) => ({ lA: [0.08, 0], lB: [-0.08, 0], aA: [-0.1, 0.25], aB: [0.12, 0.2], dy: 2 * sin(ph * 0.4) }),
  walk: (ph) => ({ lA: [0.5 * sin(ph), max(0, -cos(ph)) * 0.7], lB: [-0.5 * sin(ph), max(0, cos(ph)) * 0.7], aA: [-0.45 * sin(ph), 0.3], aB: [0.45 * sin(ph), 0.3], lean: 0.05, dy: 5 * abs(cos(ph)) }),
  run: (ph) => ({ lA: [0.95 * sin(ph), 0.4 + max(0, -cos(ph)) * 1.2], lB: [-0.95 * sin(ph), 0.4 + max(0, cos(ph)) * 1.2], aA: [-0.9 * sin(ph), 1.4], aB: [0.9 * sin(ph), 1.4], lean: 0.3, dy: 16 * abs(cos(ph)) }),
  tip: (ph, k) => ({ lA: [0.08, 0], lB: [-0.08, 0], aA: [2.5 * k, -1.2 * k], aB: [0.12, 0.2], lean: 0.12 * k, hatUp: k }),
  point: (ph, k) => ({ lA: [0.3, 0], lB: [-0.25, 0], aA: [1.55 * k, 0.1], aB: [0.2, 0.3], lean: 0.1 }),
  cheer: (ph) => ({ lA: [0.1, 0], lB: [-0.1, 0], aA: [2.7 + 0.2 * sin(ph * 2), -0.3], aB: [-2.7 - 0.2 * sin(ph * 2), 0.3], dy: 26 * abs(sin(ph)) }),
  think: (ph) => ({ lA: [0.1, 0], lB: [-0.1, 0], aA: [0.9, -2.1], aB: [0.6, -1.3], lean: 0.06 + 0.02 * sin(ph * 0.3) }),
  dance: (ph) => ({ lA: [0.7 * max(0, sin(ph)), 0.5 * max(0, sin(ph))], lB: [-0.7 * max(0, -sin(ph)), 0.5 * max(0, -sin(ph))], aA: [1.4 + sin(ph), -0.6], aB: [-1.4 + sin(ph), 0.6], lean: 0.14 * sin(ph), dy: 14 * abs(sin(ph)) }),
  sit: () => ({ lA: [1.45, 1.5], lB: [1.3, 1.45], aA: [0.5, -0.6], aB: [0.4, -0.5], dy: -72 }),
  carry: (ph) => ({ ...POSE.walk(ph), aA: [0.05, 0.05], prop: 'case' }),
  fall: (ph, k) => ({ lA: [0.5 + 0.6 * sin(ph * 3) * (1 - k), 0.5], lB: [-0.4, 0.3], aA: [2.2, -0.4], aB: [-2.0, 0.4], rot: -1.5 * ease(k), dy: -20 * ease(k) }),
};

// ---------- cartons de texte ----------
function card(c, text, kind, t) {
  c.fillStyle = '#0d0c0a'; c.fillRect(0, 0, SW, SH);
  c.strokeStyle = WHITE; c.fillStyle = WHITE;
  if (kind === 'shout') { c.lineWidth = 12; c.strokeRect(40, 40, SW - 80, SH - 80); }
  else {
    c.lineWidth = 5; c.strokeRect(40, 40, SW - 80, SH - 80); c.lineWidth = 2; c.strokeRect(56, 56, SW - 112, SH - 112);
    for (const [x, y, dx, dy] of [[40, 40, 1, 1], [SW - 40, 40, -1, 1], [40, SH - 40, 1, -1], [SW - 40, SH - 40, -1, -1]]) {
      if (kind === 'tender') { c.lineWidth = 3; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + dx * (60 + i * 34), y + dy * (60 + i * 16), 16, 0, PI * 2); c.stroke(); } }
      else { c.lineWidth = 3; for (let i = 1; i <= 3; i++) { c.beginPath(); c.moveTo(x + dx * i * 26, y); c.lineTo(x + dx * i * 26, y + dy * (104 - i * 26)); c.lineTo(x, y + dy * (104 - i * 26)); c.stroke(); } }
    }
  }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  let size = kind === 'title' || kind === 'shout' ? 92 : 64, lines;
  const fit = () => { c.font = kind === 'title' || kind === 'shout' ? `900 ${size}px Georgia, "Times New Roman", serif` : `italic 600 ${size}px Georgia, "Times New Roman", serif`; lines = []; let cur = ''; for (const w of String(kind === 'title' || kind === 'shout' ? String(text).toUpperCase() : text).split(/\s+/)) { const tt = cur ? cur + ' ' + w : w; if (cur && c.measureText(tt).width > SW - 220) { lines.push(cur); cur = w; } else cur = tt; } if (cur) lines.push(cur); };
  fit(); while ((lines.length > 5 || lines.some((l) => c.measureText(l).width > SW - 200)) && size > 34) { size -= 6; fit(); }
  const r = rng(floor(t * 16) + 3), sh = kind === 'shout' ? 7 : 0;
  lines.forEach((l, i) => c.fillText(l, SW / 2 + (r() - 0.5) * sh, SH / 2 + (i - (lines.length - 1) / 2) * size * 1.3 + (r() - 0.5) * sh));
  if (kind === 'title') { c.lineWidth = 3; c.beginPath(); c.moveTo(SW / 2 - 170, SH - 150); c.lineTo(SW / 2 + 170, SH - 150); c.stroke(); }
}

export function createStage(canvas, sb) {
  const ctx = canvas.getContext('2d');
  const hud = createHud(sb);
  let cw = 1080, ch = 1920;
  const names = Object.keys(sb.cast || {}).filter((n) => !sb.cast[n].silent);
  const markOf = (name, fallback) => MARKS[(names.indexOf(name) >= 0 ? names.indexOf(name) : fallback) % MARKS.length];
  function resize(w, h) { cw = w; ch = h; canvas.width = w; canvas.height = h; }
  function hall(t) {   // la salle : mur sombre, rideaux, rampe, pianiste et spectateurs
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1d0f0e'); g.addColorStop(1, '#0a0606'); ctx.fillStyle = g; ctx.fillRect(-W, 0, W * 3, H);
    const glow = ctx.createRadialGradient(CX, SY + SH / 2, 200, CX, SY + SH / 2, 900); glow.addColorStop(0, 'rgba(236,229,210,.16)'); glow.addColorStop(1, 'rgba(236,229,210,0)'); ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  }
  function drapes(t) {
    for (const side of [0, 1]) for (let i = 0; i < 3; i++) { const x = side ? W - 26 - i * 30 : 26 + i * 30, d = side ? -1 : 1; ctx.fillStyle = ['#5c1414', '#7a1c1a', '#451010'][i]; ctx.beginPath(); ctx.moveTo(side ? W : 0, SY - 120); ctx.lineTo(x + d * 16, SY - 120); ctx.quadraticCurveTo(x + d * (34 + 5 * sin(t * 0.8 + i)), SY + SH / 2, x + d * 10, SY + SH + 90); ctx.lineTo(side ? W : 0, SY + SH + 90); ctx.fill(); }
    ctx.fillStyle = '#5c1414'; ctx.fillRect(0, SY - 150, W, 70); for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? '#7a1c1a' : '#681816'; ctx.beginPath(); ctx.arc(60 + i * 120, SY - 80, 62, 0, PI); ctx.fill(); }
    ctx.fillStyle = '#b08a2e'; ctx.fillRect(0, SY - 156, W, 8);
    ctx.fillStyle = '#080505'; ctx.fillRect(0, SY + SH + 150, W, 60);   // les spectateurs, de dos
    for (let i = 0; i < 9; i++) { const x = 60 + i * 122, b = 4 * sin(t * 1.3 + i * 2); ctx.beginPath(); ctx.arc(x, SY + SH + 140 + b, 44, 0, PI * 2); ctx.fill(); ctx.fillRect(x - 62, SY + SH + 170 + b, 124, 60); }
    const py = SY + SH + 70, nod = 5 * sin(t * 6);   // le pianiste
    ctx.fillStyle = '#060404'; ctx.fillRect(820, py, 230, 90); ctx.fillRect(800, py - 14, 270, 18); ctx.beginPath(); ctx.arc(770, py - 30 + nod, 26, 0, PI * 2); ctx.fill(); ctx.fillRect(748, py - 6 + nod * 0.5, 46, 80);
    const fl = ctx.createLinearGradient(0, SY + SH + 20, 0, SY + SH + 120); fl.addColorStop(0, 'rgba(255,220,150,.22)'); fl.addColorStop(1, 'rgba(255,220,150,0)'); ctx.fillStyle = fl; ctx.fillRect(0, SY + SH + 20, W, 100);
  }
  function renderAt(t) {
    t = clamp(t, 0, sb.duration);
    const si = sb.shots.findIndex((s) => t < s.end), idx = si === -1 ? sb.shots.length - 1 : si, shot = sb.shots[idx];
    const lt = t - shot.start, dur = shot.end - shot.start, scene = shot.scene || 'alone';
    const tq = floor(t * 16) / 16, ltq = max(0, tq - shot.start);   // camera a manivelle : le jeu avance 16 fois par seconde
    const r = rng(floor(t * 30) * 131 + 7);
    ctx.setTransform(ch / H, 0, 0, ch / H, (cw - (W * ch) / H) / 2, 0);
    hall(t);
    const jump = r() > 0.985 ? (r() - 0.5) * 26 : 0;   // la pellicule flotte dans le couloir, avec parfois un saut
    ctx.save(); ctx.beginPath(); ctx.roundRect(SX, SY, SW, SH, 26); ctx.clip();
    ctx.translate(SX + 2.5 * sin(t * 7.3), SY + 2 * sin(t * 5.1) + jump);
    const isCard = ['card', 'shout', 'tender', 'title'].includes(scene);
    if (isCard) card(ctx, shot.sceneArg || (sb.lines.find((l) => l.shot === idx) || {}).text || sb.title || '', scene, t);
    else {
      const moving = ['walk', 'run', 'chase', 'carry'].includes(scene), fast = scene === 'run' || scene === 'chase';
      backdrop(ctx, shot.bg || 'street', tq, moving ? tq * (fast ? 2.2 : 1) : 0);
      const mine = sb.lines.filter((l) => l.shot === idx), cast = [...new Set(mine.map((l) => l.speaker).filter((n) => n !== 'NARRATOR'))];
      const A = markOf(cast[0] || names[0], 0), B = markOf(cast[1] || names[1], 1), ph = tq * (fast ? 13 : 7), k = ease(ltq / 0.6);
      if (scene === 'chase') { figure(ctx, 640 + 14 * sin(tq * 2), GROUND, 1, A, POSE.run(ph)); figure(ctx, 300 + 20 * sin(tq * 2 + 1), GROUND, 1, B, POSE.run(ph + 1.6)); }
      else if (scene === 'meet') { const hello = ease((ltq - 0.5) / 0.4) * (1 - ease((ltq - 1.9) / 0.4)); figure(ctx, 330, GROUND, 1, A, POSE.tip(ph, hello)); figure(ctx, 660, GROUND, 1, B, ltq > 1.2 ? POSE.tip(ph, ease((ltq - 1.2) / 0.4) * (1 - ease((ltq - 2.6) / 0.4))) : POSE.alone(ph), -1); }
      else if (scene === 'sit') { ctx.fillStyle = INK; ctx.fillRect(330, GROUND - 78, 330, 16); ctx.fillRect(350, GROUND - 78, 14, 78); ctx.fillRect(630, GROUND - 78, 14, 78); ctx.fillRect(330, GROUND - 160, 330, 12); ctx.fillRect(330, GROUND - 160, 12, 90); ctx.fillRect(648, GROUND - 160, 12, 90); figure(ctx, 470, GROUND, 1, A, POSE.sit()); }
      else if (scene === 'fall') figure(ctx, 490, GROUND, 1, A, ltq < 0.7 ? POSE.walk(ph) : POSE.fall(ph, (ltq - 0.7) / 0.5));
      else if (scene === 'point') { figure(ctx, 340, GROUND, 1, A, POSE.point(ph, k)); figure(ctx, 700, GROUND, 1, B, POSE.alone(ph), -1); }
      else { const f = POSE[scene === 'carry' ? 'carry' : scene] || POSE.alone; figure(ctx, 490, GROUND, 1, A, f(ph, k)); }
      if (scene === 'think') { ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.font = '900 110px Georgia, serif'; ctx.globalAlpha = ease((ltq - 0.4) / 0.4); ctx.fillText('?', 640, 190 + 8 * sin(tq * 3)); ctx.globalAlpha = 1; }
    }
    // tirage : teinte sepia, grain, rayures, poussieres, brulure des bords, scintillement
    ctx.setTransform(ch / H, 0, 0, ch / H, (cw - (W * ch) / H) / 2, 0);
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(214,190,140,.42)'; ctx.fillRect(SX, SY, SW, SH); ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 70; i++) { ctx.fillStyle = r() > 0.5 ? 'rgba(20,18,14,.35)' : 'rgba(236,229,210,.3)'; ctx.fillRect(SX + r() * SW, SY + r() * SH, 2 + r() * 3, 2 + r() * 3); }
    for (let i = 0; i < 3; i++) if (r() > 0.5) { const x = SX + r() * SW; ctx.strokeStyle = r() > 0.5 ? 'rgba(236,229,210,.4)' : 'rgba(20,18,14,.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, SY + r() * 200); ctx.lineTo(x + (r() - 0.5) * 16, SY + SH - r() * 200); ctx.stroke(); }
    if (r() > 0.9) { ctx.fillStyle = 'rgba(20,18,14,.5)'; ctx.beginPath(); ctx.arc(SX + r() * SW, SY + r() * SH, 6 + r() * 16, 0, PI * 2); ctx.fill(); }
    const v = ctx.createRadialGradient(CX, SY + SH / 2, 300, CX, SY + SH / 2, 720); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.8, 'rgba(60,30,10,.3)'); v.addColorStop(1, 'rgba(20,8,2,.85)'); ctx.fillStyle = v; ctx.fillRect(SX, SY, SW, SH);
    ctx.fillStyle = `rgba(0,0,0,${0.03 + 0.09 * r()})`; ctx.fillRect(SX, SY, SW, SH);
    const iris = min(ease(lt / 0.5), idx === sb.shots.length - 1 ? 1 : 1 - ease((lt - (dur - 0.3)) / 0.3));   // l'iris s'ouvre et se referme
    if (iris < 0.999) { ctx.fillStyle = '#000'; ctx.beginPath(); ctx.rect(SX, SY, SW, SH); ctx.arc(CX, SY + SH / 2, 640 * iris, 0, PI * 2, true); ctx.fill('evenodd'); }
    ctx.restore();
    drapes(t);
    hud.update(t, shot);
  }
  return { renderAt, resize };
}
