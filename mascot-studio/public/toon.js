// Style "toon" : dessin anime facon annees 30 (membres en caoutchouc, sepia, grain de pellicule, cartons de titre).
// Les personnages sont dessines en code ; chaque image est fonction du temps.
import { createHud } from '/hud.js';

const W = 1080, H = 1920, CX = 540, FLOOR = 1150;
let INK = '#17120e', PAPER = '#efe5cc', MID = '#b9aa88', DARK = '#5c5140', LIGHT = '#fbf6e6';
let COLOR = false;   // variante couleur : aplats vifs, decors colores, pas de grain de pellicule
// decors en couleur : [mur ou ciel, sol, formes sombres, formes claires, fenetres]
const BGC = { room: ['#ffd9a0', '#c9814a', '#8a4b2a', '#fff6e0', '#bfe8ff'], street: ['#8fd3ff', '#8a8f9c', '#e8695b', '#fff6e0', '#ffe9a8'], office: ['#cfe8d8', '#9c7b5a', '#6b4a32', '#ffffff', '#bfe8ff'], night: ['#1d2b53', '#141c3a', '#0f1630', '#fff3c4', '#ffd86b'], stage: ['#5b2a6e', '#7a4a2a', '#c2283a', '#fff3c4', '#ffd86b'], park: ['#9be0ff', '#6cc36a', '#2f8f4e', '#fff6a8', '#ffffff'] };
const { sin, cos, abs, max, min, PI, floor } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export const SCENES = ['talk', 'walk', 'run', 'jump', 'think', 'shock', 'sleep', 'two', 'money', 'card'];
export const BACKS = ['room', 'street', 'office', 'night', 'stage', 'park'];
const DESIGNS = [{ ears: 'cat', tail: true, col: '#ff8a3d' }, { ears: 'bear', bow: true, col: '#3aa6ff' }, { ears: 'rabbit', col: '#b06cff' }, { ears: 'none', hat: true, col: '#2fbf71' }];

// ---------- decors ----------
function backdrop(ctx, name, t, scroll) {
  const night = name === 'night';
  const pal = COLOR ? BGC[name] || BGC.room : night ? ['#3a3328', '#2a241c', '#221d16', LIGHT, '#e9d9a0'] : [PAPER, MID, DARK, LIGHT, PAPER];
  const [P, M, D, L, WN] = pal;
  ctx.fillStyle = P; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = M; ctx.fillRect(0, FLOOR, W, H - FLOOR);
  ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const sx = -((scroll * 260) % 360);
  if (name === 'street' || night) {
    ctx.fillStyle = D;
    for (let i = -1; i < 5; i++) { const x = i * 360 + sx * 0.5, hh = 420 + 160 * ((i * 7) % 3); ctx.fillRect(x, FLOOR - hh, 300, hh); ctx.fillStyle = WN; for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) if ((i + r + c) % 3) ctx.fillRect(x + 40 + c * 80, FLOOR - hh + 50 + r * 90, 44, 56); ctx.fillStyle = D; }
    if (night) { ctx.fillStyle = L; ctx.beginPath(); ctx.arc(840, 330, 90, 0, PI * 2); ctx.fill(); ctx.fillStyle = P; ctx.beginPath(); ctx.arc(875, 305, 78, 0, PI * 2); ctx.fill(); ctx.fillStyle = L; const r = rng(7); for (let i = 0; i < 26; i++) { const tw = 0.5 + 0.5 * sin(t * 3 + i); ctx.globalAlpha = 0.4 + 0.6 * tw; ctx.fillRect(r() * W, 120 + r() * 520, 6, 6); } ctx.globalAlpha = 1; }
  } else if (name === 'office') {
    ctx.fillStyle = D; ctx.fillRect(90, FLOOR - 250, 900, 40); ctx.fillRect(130, FLOOR - 210, 40, 210); ctx.fillRect(910, FLOOR - 210, 40, 210);
    ctx.fillStyle = L; ctx.beginPath(); ctx.arc(820, 420, 100, 0, PI * 2); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(820, 420); ctx.lineTo(820, 350); ctx.moveTo(820, 420); ctx.lineTo(820 + 60 * cos(t * 0.8), 420 + 60 * sin(t * 0.8)); ctx.stroke();
    ctx.strokeRect(120, 300, 330, 240); ctx.beginPath(); ctx.moveTo(150, 500); ctx.lineTo(230, 420); ctx.lineTo(300, 460); ctx.lineTo(410, 340); ctx.stroke();
  } else if (name === 'stage') {
    ctx.fillStyle = D; for (let i = 0; i < 2; i++) { ctx.beginPath(); const x = i ? W : 0, d = i ? -1 : 1; ctx.moveTo(x, 0); ctx.lineTo(x + d * 260, 0); ctx.quadraticCurveTo(x + d * 120, 500, x + d * 200, FLOOR); ctx.lineTo(x, FLOOR); ctx.fill(); }
    ctx.fillStyle = 'rgba(251,246,230,.5)'; ctx.beginPath(); ctx.moveTo(CX - 40, 0); ctx.lineTo(CX + 40, 0); ctx.lineTo(CX + 330, FLOOR + 40); ctx.lineTo(CX - 330, FLOOR + 40); ctx.fill();
  } else if (name === 'park') {
    ctx.fillStyle = L; ctx.beginPath(); ctx.arc(840, 340, 110, 0, PI * 2); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2 + t * 0.3; ctx.beginPath(); ctx.moveTo(840 + cos(a) * 135, 340 + sin(a) * 135); ctx.lineTo(840 + cos(a) * 175, 340 + sin(a) * 175); ctx.stroke(); }
    ctx.fillStyle = M; ctx.beginPath(); ctx.moveTo(0, FLOOR); ctx.quadraticCurveTo(300, FLOOR - 220, 620, FLOOR); ctx.fill();
    for (let i = -1; i < 4; i++) { const x = i * 420 + 160 + sx; ctx.fillStyle = D; ctx.fillRect(x - 22, FLOOR - 330, 44, 330); ctx.fillStyle = D; ctx.beginPath(); ctx.arc(x, FLOOR - 400, 150, 0, PI * 2); ctx.fill(); ctx.stroke(); }
  } else {   // room
    ctx.fillStyle = L; ctx.fillRect(120, 300, 330, 380); ctx.strokeRect(120, 300, 330, 380); ctx.beginPath(); ctx.moveTo(285, 300); ctx.lineTo(285, 680); ctx.moveTo(120, 490); ctx.lineTo(450, 490); ctx.stroke();
    ctx.strokeRect(700, 360, 240, 180); ctx.fillStyle = D; ctx.beginPath(); ctx.arc(820, 450, 50, 0, PI * 2); ctx.fill();
    for (let x = sx; x < W + 200; x += 180) { ctx.beginPath(); ctx.moveTo(x, FLOOR); ctx.lineTo(x - 90, H); ctx.stroke(); }
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(0, FLOOR); ctx.lineTo(W, FLOOR); ctx.stroke();
}

// ---------- personnage ----------
function limb(ctx, x0, y0, x1, y1, bend, w = 24) {   // un membre en caoutchouc : une courbe epaisse
  const mx = (x0 + x1) / 2 + (y1 - y0) * bend, my = (y0 + y1) / 2 - (x1 - x0) * bend;
  ctx.strokeStyle = INK; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
}
function glove(ctx, x, y, r = 44) {
  ctx.fillStyle = LIGHT; ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(x, y, r, 0, PI * 2); ctx.fill(); ctx.stroke();
  ctx.lineWidth = 5; for (const d of [-14, 0, 14]) { ctx.beginPath(); ctx.moveTo(x + d, y - r * 0.55); ctx.lineTo(x + d, y - r * 0.1); ctx.stroke(); }
}
// p : { face, mouth 0..1, mood, look -1..1, lids 0..1, armL:[x,y], armR:[x,y], step, squash, lean }
function toon(ctx, x, y, s, d, p, t) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s * (p.face || 1), s);
  const sq = p.squash || 0, by = -250 + sq * 30, lean = p.lean || 0;
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(0, 6, 150 - (p.air || 0) * 0.25, 26, 0, 0, PI * 2); ctx.fill();
  ctx.translate(0, -(p.air || 0));
  const st = p.step || 0, fl = [-70 + sin(st) * 80, -max(0, cos(st)) * 46], fr = [70 - sin(st) * 80, -max(0, -cos(st)) * 46];
  if (d.tail) { ctx.strokeStyle = COLOR ? d.col : INK; ctx.lineWidth = 16; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-70, by + 110); ctx.bezierCurveTo(-190, by + 120, -200, by - 40 + 30 * sin(t * 4), -150, by - 70 + 30 * sin(t * 4)); ctx.stroke(); }
  limb(ctx, -50, by + 130, fl[0], fl[1] - 30, 0.22); limb(ctx, 50, by + 130, fr[0], fr[1] - 30, -0.22);
  for (const [fx, fy] of [fl, fr]) { ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(fx + 22, fy - 22, 74, 40, 0, 0, PI * 2); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.ellipse(fx + 40, fy - 36, 22, 9, -0.3, 0, PI * 2); ctx.fill(); }
  ctx.save(); ctx.translate(0, by); ctx.rotate(lean); ctx.scale(1 + sq * 0.12, 1 - sq * 0.12);
  const B = COLOR ? d.col : INK, outline = () => { if (COLOR) { ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.stroke(); } };
  ctx.fillStyle = B; ctx.beginPath(); ctx.ellipse(0, 40, 118, 140, 0, 0, PI * 2); ctx.fill(); outline();   // corps
  ctx.fillStyle = LIGHT; ctx.beginPath(); ctx.ellipse(-30, 120, 15, 20, 0, 0, PI * 2); ctx.ellipse(30, 120, 15, 20, 0, 0, PI * 2); ctx.fill();   // boutons
  const hy = -210;
  ctx.fillStyle = B; ctx.strokeStyle = INK;   // oreilles
  if (d.ears === 'cat') { for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(k * 70, hy - 110); ctx.lineTo(k * 165, hy - 215); ctx.lineTo(k * 150, hy - 70); ctx.fill(); outline(); } }
  else if (d.ears === 'bear') { for (const k of [-1, 1]) { ctx.beginPath(); ctx.arc(k * 125, hy - 130, 52, 0, PI * 2); ctx.fill(); outline(); } }
  else if (d.ears === 'rabbit') { for (const k of [-1, 1]) { ctx.save(); ctx.translate(k * 60, hy - 130); ctx.rotate(k * (0.18 + 0.06 * sin(t * 5 + k))); ctx.beginPath(); ctx.ellipse(0, -110, 34, 130, 0, 0, PI * 2); ctx.fill(); outline(); ctx.restore(); } }
  ctx.fillStyle = B; ctx.beginPath(); ctx.arc(0, hy, 165, 0, PI * 2); ctx.fill(); outline();   // tete
  ctx.fillStyle = LIGHT; ctx.beginPath(); ctx.ellipse(-52, hy + 10, 70, 96, 0.12, 0, PI * 2); ctx.ellipse(52, hy + 10, 70, 96, -0.12, 0, PI * 2); ctx.ellipse(0, hy + 70, 108, 76, 0, 0, PI * 2); ctx.fill();   // masque du visage
  if (d.hat) { ctx.fillStyle = INK; ctx.fillRect(-120, hy - 190, 240, 26); ctx.fillRect(-80, hy - 300, 160, 120); ctx.fillStyle = LIGHT; ctx.fillRect(-80, hy - 210, 160, 16); }
  const look = (p.look || 0) * 12, wide = p.mood === 'surprised' ? 1.25 : 1, lid = p.lids || 0;
  for (const k of [-1, 1]) {   // yeux "part de tarte"
    const ex = k * 50 + look, ey = hy - 12;
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(ex, ey, 22 * wide, 46 * wide * (1 - lid * 0.85), 0, 0, PI * 2); ctx.fill();
    if (lid < 0.6) { ctx.fillStyle = LIGHT; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.arc(ex, ey, 30 * wide, -PI * 0.42, -PI * 0.18); ctx.fill(); }
    ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.lineCap = 'round';
    const br = p.mood === 'angry' ? 0.45 : p.mood === 'sad' || p.mood === 'tired' ? -0.4 : 0;
    if (br) { ctx.beginPath(); ctx.moveTo(ex - k * 34, ey - 74 - k * br * 34 * k); ctx.lineTo(ex + k * 30, ey - 74 + br * 34); ctx.stroke(); }
  }
  ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(0, hy + 44, 26, 18, 0, 0, PI * 2); ctx.fill();   // nez
  const m = p.mouth || 0, my = hy + 92; ctx.strokeStyle = INK; ctx.lineWidth = 9;
  if (p.mood === 'surprised') { ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(0, my + 14, 30, 38 + m * 10, 0, 0, PI * 2); ctx.fill(); }
  else if (m > 0.08) { ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(0, my + 6, 58, 12 + m * 44, 0, 0, PI * 2); ctx.fill(); ctx.fillStyle = '#b5584a'; ctx.beginPath(); ctx.ellipse(0, my + 20 + m * 26, 30, 8 + m * 14, 0, 0, PI * 2); ctx.fill(); }
  else { const up = p.mood === 'sad' || p.mood === 'angry' || p.mood === 'tired' ? -1 : 1; ctx.beginPath(); ctx.moveTo(-64, my - up * 8); ctx.quadraticCurveTo(0, my + up * 44, 64, my - up * 8); ctx.stroke(); }
  if (d.bow) { ctx.fillStyle = LIGHT; ctx.strokeStyle = INK; ctx.lineWidth = 7; for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -60); ctx.lineTo(k * 78, -100); ctx.lineTo(k * 78, -20); ctx.closePath(); ctx.fill(); ctx.stroke(); } ctx.beginPath(); ctx.arc(0, -60, 18, 0, PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.restore();
  const aL = p.armL || [-170, -120], aR = p.armR || [170, -120];
  limb(ctx, -96, by - 20, aL[0], aL[1], -0.25, 22); limb(ctx, 96, by - 20, aR[0], aR[1], 0.25, 22);
  glove(ctx, aL[0], aL[1]); glove(ctx, aR[0], aR[1]);
  ctx.restore();
}

// ---------- la pellicule : grain, rayures, vignette, cache rond d'ouverture ----------
function film(ctx, t, lt, dur, last) {
  const r = rng(floor(t * 12) * 97 + 5);
  if (!COLOR) {
  ctx.fillStyle = 'rgba(23,18,14,.5)'; for (let i = 0; i < 46; i++) ctx.fillRect(r() * W, r() * H, 2 + r() * 4, 2 + r() * 4);
  ctx.fillStyle = 'rgba(251,246,230,.35)'; for (let i = 0; i < 26; i++) ctx.fillRect(r() * W, r() * H, 2 + r() * 3, 2 + r() * 3);
  ctx.strokeStyle = 'rgba(251,246,230,.28)'; ctx.lineWidth = 2; for (let i = 0; i < 2; i++) if (r() > 0.45) { const x = r() * W; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (r() - 0.5) * 30, H); ctx.stroke(); }
  const v = ctx.createRadialGradient(CX, 880, 520, CX, 880, 1180); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.62)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = `rgba(0,0,0,${0.04 + 0.04 * r()})`; ctx.fillRect(0, 0, W, H);   // scintillement
  } else { const v = ctx.createRadialGradient(CX, 880, 700, CX, 880, 1300); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.22)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
  const k = min(ease(lt / 0.45), last ? 1 : 1 - ease((lt - (dur - 0.3)) / 0.3));   // l'iris s'ouvre et se referme
  if (k < 0.999) { ctx.fillStyle = COLOR ? '#ffd23f' : '#000'; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(CX, 800, 1250 * k, 0, PI * 2, true); ctx.fill('evenodd'); }
}

function cardScene(ctx, text, t) {
  const CARD = COLOR ? '#ffe45c' : PAPER;
  ctx.fillStyle = COLOR ? '#2b2d7e' : '#14100c'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = CARD; ctx.lineWidth = 8; ctx.strokeRect(80, 420, 920, 760); ctx.lineWidth = 3; ctx.strokeRect(104, 444, 872, 712);
  for (const [x, y] of [[80, 420], [1000, 420], [80, 1180], [1000, 1180]]) { ctx.fillStyle = CARD; ctx.beginPath(); ctx.arc(x, y, 22, 0, PI * 2); ctx.fill(); }
  ctx.fillStyle = CARD; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let size = 96, lines; const fit = () => { ctx.font = COLOR ? `900 ${size}px "Segoe UI", Arial, sans-serif` : `italic 700 ${size}px Georgia, "Times New Roman", serif`; lines = []; let cur = ''; for (const w of String(text).split(/\s+/)) { const tt = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(tt).width > 780) { lines.push(cur); cur = w; } else cur = tt; } if (cur) lines.push(cur); };
  fit(); while (lines.length > 5 && size > 48) { size -= 8; fit(); }
  lines.forEach((l, i) => ctx.fillText(l, CX, 800 + (i - (lines.length - 1) / 2) * size * 1.25 + 3 * sin(t * 9)));
}

export function createStage(canvas, sb) {
  const ctx = canvas.getContext('2d');
  const hud = createHud(sb);
  let cw = 1080, ch = 1920;
  COLOR = sb.look === 'color';
  if (COLOR) { INK = '#1b1b2f'; LIGHT = '#fff3e0'; }
  const names = Object.keys(sb.cast || {}).filter((n) => !sb.cast[n].silent);
  const designOf = (name) => DESIGNS[max(0, names.indexOf(name)) % DESIGNS.length];
  function resize(w, h) { cw = w; ch = h; canvas.width = w; canvas.height = h; }
  function renderAt(t) {
    t = clamp(t, 0, sb.duration);
    const si = sb.shots.findIndex((s) => t < s.end), idx = si === -1 ? sb.shots.length - 1 : si, shot = sb.shots[idx];
    const lt = t - shot.start, dur = shot.end - shot.start, scene = shot.scene || 'talk';
    ctx.setTransform(ch / H, 0, 0, ch / H, (cw - (W * ch) / H) / 2, 0);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    if (scene === 'card') cardScene(ctx, shot.sceneArg || sb.title || '', t);
    else {
      const mine = sb.lines.filter((l) => l.shot === idx), line = mine.find((l) => t >= l.start && t < l.end) || null;
      const word = line && (line.words || []).find((w) => t >= w.s && t < w.e);
      const mouth = word ? 0.35 + 0.65 * abs(sin((t - word.s) * 17)) : 0;
      const moving = scene === 'walk' || scene === 'run', speed = scene === 'run' ? 2.4 : 1;
      backdrop(ctx, shot.bg || 'room', t, moving ? t * speed : 0);
      const cast = [...new Set(mine.map((l) => l.speaker).filter((n) => n !== 'NARRATOR'))];
      const hero = cast[0] || names[0] || 'MAX', other = cast[1] || names.find((n) => n !== hero);
      const beat = abs(sin(t * PI * 2));   // le rebond permanent des vieux dessins animes
      const pose = (name, side) => {
        const talking = line && line.speaker === name, mood = (mine.find((l) => l.speaker === name && t < l.end) || mine[mine.length - 1] || {}).emotion || 'neutral';
        const p = { mood, mouth: talking ? mouth : 0, squash: beat, look: side, lids: mood === 'tired' ? 0.5 : (t * 0.7 + (side > 0 ? 0.3 : 0)) % 3 < 0.09 ? 1 : 0, face: side < 0 ? -1 : 1 };
        p.armL = [-170, -110 + 14 * beat]; p.armR = [170, -110 + 14 * beat];
        if (talking) p.armR = [190, -330 + 40 * sin(t * 6)];
        if (mood === 'happy') { p.armL = [-200, -420 + 30 * sin(t * 9)]; if (!talking) p.armR = [200, -420 - 30 * sin(t * 9)]; }
        return p;
      };
      if (scene === 'two' && other) {
        toon(ctx, 300, FLOOR, 0.82, designOf(hero), pose(hero, 1), t); toon(ctx, 780, FLOOR, 0.82, designOf(other), pose(other, -1), t);
      } else {
        const p = pose(hero, 0); p.face = 1;
        if (moving) { p.step = t * 7 * speed; p.lean = 0.1 * speed; p.armL = [-150 - 90 * sin(p.step), -190]; p.armR = [150 - 90 * sin(p.step), -190]; }
        if (scene === 'jump') { p.air = 230 * abs(sin(t * PI * 1.6)); p.squash = p.air < 30 ? 1.4 : -0.4; p.armL = [-210, -470]; p.armR = [210, -470]; p.mood = 'happy'; }
        if (scene === 'think') { p.armR = [70, -360]; p.look = 0.8; p.mood = p.mood === 'neutral' ? 'thinking' : p.mood; }
        if (scene === 'shock') { const k = ease(lt / 0.2); p.mood = 'surprised'; p.armL = [-260, -330 - 60 * k]; p.armR = [260, -330 - 60 * k]; p.air = 60 * k * abs(sin(t * 20)) * (lt < 0.6 ? 1 : 0); p.squash = -0.6 * k; }
        if (scene === 'sleep') { p.lids = 1; p.mouth = 0.1 + 0.1 * sin(t * 2); p.lean = 0.12; p.squash = 0.5 + 0.5 * sin(t * 2); p.armL = [-150, -40]; p.armR = [150, -40]; }
        if (scene === 'money') { p.armL = [-230, -430 + 30 * sin(t * 8)]; p.armR = [230, -430 - 30 * sin(t * 8)]; p.mood = 'happy'; p.look = 0; }
        toon(ctx, CX, FLOOR, 1, designOf(hero), p, t);
        ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (scene === 'think') for (let i = 0; i < 3; i++) { const a = ease((lt - 0.2 - i * 0.25) / 0.3); ctx.globalAlpha = a; ctx.font = `900 ${90 + i * 50}px Georgia, serif`; ctx.fillText('?', 760 + i * 70, 560 - i * 130 + 12 * sin(t * 4 + i)); ctx.globalAlpha = 1; }
        if (scene === 'shock') { ctx.lineWidth = 12; for (let i = 0; i < 10; i++) { const a = -PI + (i / 9) * PI, r0 = 330, r1 = 430 + 40 * sin(t * 22 + i); ctx.beginPath(); ctx.moveTo(CX + cos(a) * r0, 560 + sin(a) * r0); ctx.lineTo(CX + cos(a) * r1, 560 + sin(a) * r1); ctx.stroke(); } }
        if (scene === 'sleep') for (let i = 0; i < 3; i++) { const u = (t * 0.5 + i / 3) % 1; ctx.globalAlpha = 1 - u; ctx.font = `900 ${70 + u * 90}px Georgia, serif`; ctx.fillText('Z', 720 + u * 160, 620 - u * 330); ctx.globalAlpha = 1; }
        if (scene === 'money') { const r = rng(idx * 31 + 3); for (let i = 0; i < 16; i++) { const x = 90 + r() * 900, sp = 500 + r() * 500, y = ((lt * sp + r() * 1400) % 1300) - 100, rot = t * 4 + i; ctx.save(); ctx.translate(x, y); ctx.scale(abs(cos(rot)) * 0.8 + 0.2, 1); ctx.fillStyle = COLOR ? '#ffd23f' : LIGHT; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 46, 0, PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = INK; ctx.font = '900 54px Georgia, serif'; ctx.fillText('$', 0, 4); ctx.restore(); } }
      }
    }
    film(ctx, t, lt, dur, idx === sb.shots.length - 1);
    ctx.restore();
    hud.update(t, shot);
  }
  return { renderAt, resize };
}
