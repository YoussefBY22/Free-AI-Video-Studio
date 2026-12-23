// Style "stick" : bonshommes batons sur fond sombre, scenes allegoriques. Dessin 2D, tout est fonction du temps.
import { createHud } from '/hud.js';
import { drawMotion, setMotionTheme, SCENES as MOTION_LIST } from '/motion.js';
import { drawWorld } from '/world.js';

const W = 1080, H = 1920, GY = 1130;
let INK = '#f3f3f0', DIM = '#7d8088', BG0 = '#0d0e13', BG1 = '#1b1d26', GOLD = '#ffcb3d', GREEN = '#4ade80', RED = '#ff5d5d', PANEL = '#23252f', FONT = '"Segoe UI", Arial', LS = '#0d0e13';
const { sin, cos, abs, max, min, PI, floor } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const back = (x) => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const lerp = (a, b, k) => a + (b - a) * k;
const hh = (a) => { const x = sin(a * 127.1 + 311.7) * 43758.5453; return x - floor(x) - 0.5; };   // bruit deterministe, de -0.5 a 0.5
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export const SCENES = ['stand', 'walk', 'grind', 'boss', 'gap', 'desk', 'clock', 'ladder', 'idea', 'crowd', 'chains', 'cheer', 'fight', 'headline', 'countdown', 'talk', 'argue', 'hug', 'walkaway', 'phone', 'redflag', 'wall', 'puppet', 'office', 'world', 'outro'];

// ---------- variantes de style : "# style: stick paper | tv | dark | meme" ----------
// Sans variante (base), le stickman reste exactement celui d'avant : tete pleine, fond sombre.
const BASE = { name: null, ink: INK, dim: DIM, bg0: BG0, bg1: BG1, gold: GOLD, green: GREEN, red: RED, panel: PANEL, font: FONT, ls: BG0, headR: 33, faces: false, lwk: 1, wob: 0 };
const VARIANTS = {
  paper: { name: 'paper', ink: '#1b1b1b', dim: '#9b9484', bg0: '#f7f2e6', bg1: '#efe8d6', gold: '#f2a900', green: '#2f9e5a', red: '#d9372b', panel: '#e6dec9', font: '"Segoe Print","Ink Free","Comic Sans MS",cursive', ls: '#f7f2e6', headR: 50, faces: true, lwk: 0.68, wob: 3, headFill: '#fffdf6', ring: true, feat: '#1b1b1b' },
  tv: { name: 'tv', ink: '#fff7e0', dim: '#9a95e8', bg0: '#1a1040', bg1: '#33208a', gold: '#ffd800', green: '#00e676', red: '#ff1744', panel: '#3a2f8f', font: '"Courier New", monospace', ls: '#12082e', headR: 50, faces: true, lwk: 1, wob: 0, outline: true, outCol: '#12082e', feat: '#12082e' },
  dark: { name: 'dark', ink: '#d9dbe0', dim: '#555a66', bg0: '#05060a', bg1: '#0e1017', gold: '#ffb84d', green: '#5dd39e', red: '#ff2d2d', panel: '#161923', font: '"Segoe UI", Arial', ls: '#000000', headR: 50, faces: true, lwk: 1, wob: 0, feat: '#0b0c12' },
  meme: { name: 'meme', ink: '#ffffff', dim: '#101018', bg0: '#2f7bff', bg1: '#2f7bff', gold: '#ffe600', green: '#00e676', red: '#ff1744', panel: '#1b1b2e', font: 'Impact,"Arial Black",sans-serif', ls: '#000000', headR: 52, faces: true, lwk: 1, wob: 0, outline: true, outCol: '#000000', feat: '#000000' },
};
// ---------- variante "pro" : stickman moderne aux couleurs d'une chaine (sb.brand, lu depuis channels/<slug>.json) + motion design ----------
const DEFAULT_BRAND = { name: 'My Channel', color: '#6c5ce7', accent: '#a29bfe', highlight: '#ffd166', bg0: '#0d0b18', bg1: '#1d1838', cta: 'SUBSCRIBE', character: { skin: '#fdf3e1', outline: '#100c16', body: '#6c5ce7', limbs: '#2f3340', shoes: '#f5efe4', accessory: 'cap', accessoryColor: '#6c5ce7' } };
let BR = DEFAULT_BRAND, LOGO = null, LT = 0;
function shade(hex, k) {   // k > 0 : vers le blanc, k < 0 : vers le noir
  const n = parseInt(String(hex).replace('#', ''), 16), t = k < 0 ? 0 : 255, a = Math.abs(k);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (t - v) * a));
  return '#' + ((1 << 24) | (c[0] << 16) | (c[1] << 8) | c[2]).toString(16).slice(1);
}
function proVariant() {
  const b = BR, c = b.character;
  return { name: 'pro', ink: '#f7f3fb', dim: shade(b.accent, -0.25), bg0: b.bg0, bg1: b.bg1, gold: b.highlight, green: '#4ade80', red: '#ff5252', panel: shade(b.bg1, 0.1), font: FONT, ls: b.bg0, headR: 58, faces: true, lwk: 1, wob: 0, headFill: c.skin, feat: c.outline };
}
let V = BASE;
function setVariant(name) {
  V = name === 'pro' ? proVariant() : VARIANTS[name] || BASE;
  ({ ink: INK, dim: DIM, bg0: BG0, bg1: BG1, gold: GOLD, green: GREEN, red: RED, panel: PANEL, font: FONT, ls: LS } = V);
}
// etat du film (rempli par createStage)
let SB = null, TT = 0, HERO = { emo: 'neutral', talk: false, open: 0, blink: false };

// ---------- bonhomme ----------
function limb(ctx, from, a1, l1, a2, l2) {   // angles depuis la verticale basse, positif = vers l'avant (+x)
  const x1 = from[0] + sin(a1) * l1, y1 = from[1] + cos(a1) * l1;
  const x2 = x1 + sin(a1 + a2) * l2, y2 = y1 + cos(a1 + a2) * l2;
  ctx.beginPath(); ctx.moveTo(from[0], from[1]);
  if (V.wob) {   // trait de feutre : legere courbe et tremblement qui change 8 fois par seconde
    const k = floor(TT * 8) * 17.3 + from[0] * 0.13 + from[1] * 0.07 + a1 * 5, w = V.wob;
    ctx.quadraticCurveTo((from[0] + x1) / 2 + hh(k) * w * 2, (from[1] + y1) / 2 + hh(k + 1) * w * 2, x1 + hh(k + 2) * w, y1 + hh(k + 3) * w);
    ctx.quadraticCurveTo((x1 + x2) / 2 + hh(k + 4) * w * 2, (y1 + y2) / 2 + hh(k + 5) * w * 2, x2 + hh(k + 6) * w, y2 + hh(k + 7) * w);
  } else { ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); }
  ctx.stroke();
  return [x2, y2];
}
const HAIR = ['#8a5a2b', '#c0502a', '#8a8f9c', '#a45bd6'], ACC = ['#2f6fd6', '#e8590c', '#2f9e5a', '#d6336c'];
function hair(ctx, hx, hy, R, look) {   // cheveux et casquette : ce qui distingue deux personnages
  ctx.save(); ctx.fillStyle = HAIR[look]; ctx.lineJoin = 'round';
  ctx.beginPath();
  if (look === 0) {   // cheveux en pointes
    ctx.moveTo(hx - R * 0.95, hy - R * 0.1); ctx.lineTo(hx - R * 0.85, hy - R * 1.3); ctx.lineTo(hx - R * 0.35, hy - R * 0.8); ctx.lineTo(hx - R * 0.05, hy - R * 1.5); ctx.lineTo(hx + R * 0.35, hy - R * 0.85); ctx.lineTo(hx + R * 0.8, hy - R * 1.25); ctx.lineTo(hx + R * 0.7, hy - R * 0.55); ctx.lineTo(hx + R * 0.2, hy - R * 0.62); ctx.lineTo(hx - R * 0.4, hy - R * 0.55); ctx.closePath(); ctx.fill();
  } else if (look === 1) {   // cheveux longs avec queue
    ctx.arc(hx, hy, R * 1.04, PI * 0.98, PI * 2.05); ctx.lineTo(hx + R * 0.55, hy - R * 0.55); ctx.lineTo(hx - R * 0.5, hy - R * 0.4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(hx - R * 1.2, hy + R * 0.25, R * 0.42, R * 0.9, 0.35, 0, PI * 2); ctx.fill();
  } else if (look === 2) {   // casquette
    ctx.arc(hx, hy - R * 0.1, R * 1.05, PI, PI * 2); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.roundRect(hx + R * 0.1, hy - R * 0.38, R * 1.55, R * 0.26, R * 0.12); ctx.fill();
  } else {   // chignon
    ctx.arc(hx, hy, R * 1.04, PI * 1.02, PI * 1.98); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(hx - R * 0.15, hy - R * 1.18, R * 0.4, 0, PI * 2); ctx.fill();
  }
  ctx.restore();
}
function sketchCircle(ctx, x, y, r, seed) {   // cercle de feutre : rayon qui varie, fin qui depasse un peu
  ctx.beginPath();
  for (let i = 0; i <= 26; i++) { const a = -2.2 + (i / 26) * (PI * 2 + 0.35), rr = r + hh(seed + i * 1.7) * V.wob * 1.1; const px = x + cos(a) * rr, py = y + sin(a) * rr; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.stroke();
}
const EXPR = {   // by : hauteur des sourcils ; tilt : + = coin interieur vers le bas (colere), - = vers le haut (tristesse, peur)
  neutral: { by: -0.4, tilt: 0 }, happy: { by: -0.46, tilt: -0.08 }, sad: { by: -0.36, tilt: -0.55 }, angry: { by: -0.34, tilt: 0.65 },
  determined: { by: -0.4, tilt: 0.15 }, surprised: { by: -0.62, tilt: 0 }, scared: { by: -0.56, tilt: -0.5 }, thinking: { by: -0.4, tilt: 0 }, smug: { by: -0.38, tilt: 0.25 },
};
function drawFace(ctx, hx, hy, R, st, col) {   // yeux, sourcils, bouche : 8 expressions, clignement, bouche qui parle
  let emo = st.emo || 'neutral'; if (emo === 'tired') emo = 'sad';
  const E = EXPR[emo] || EXPR.neutral, fx = hx + R * 0.2, ey = hy - R * 0.08, dx = R * 0.36, lw = max(3, R * 0.12);
  const open = st.talk ? st.open : 0;
  ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const sg of [-1, 1]) {   // yeux
    const ex = fx + sg * dx;
    if (st.blink && emo !== 'surprised' && emo !== 'scared') { ctx.beginPath(); ctx.moveTo(ex - R * 0.12, ey); ctx.lineTo(ex + R * 0.12, ey); ctx.stroke(); continue; }
    if (emo === 'happy' && !open) { ctx.beginPath(); ctx.arc(ex, ey + R * 0.06, R * 0.13, PI, 0); ctx.stroke(); }
    else if (emo === 'surprised' || emo === 'scared') {
      ctx.lineWidth = lw * 0.8; ctx.beginPath(); ctx.arc(ex, ey, R * 0.17, 0, PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(ex + R * 0.02, ey, emo === 'scared' ? R * 0.045 : R * 0.07, 0, PI * 2); ctx.fill(); ctx.lineWidth = lw;
    } else if (emo === 'smug') { ctx.beginPath(); ctx.ellipse(ex, ey + R * 0.03, R * 0.12, R * 0.09, 0, 0, PI); ctx.fill(); ctx.beginPath(); ctx.moveTo(ex - R * 0.15, ey - R * 0.03); ctx.lineTo(ex + R * 0.15, ey - R * 0.03); ctx.stroke(); }
    else if (emo === 'thinking') { ctx.beginPath(); ctx.ellipse(ex + R * 0.05, ey - R * 0.05, R * 0.09, R * 0.12, 0, 0, PI * 2); ctx.fill(); }
    else if (V.name === 'pro') {   // oeil de dessin anime : blanc, pupille qui regarde un peu partout, reflet
      const lx = R * 0.045 * sin(TT * 0.9 + 1), ly = R * 0.02 * sin(TT * 0.7); ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = col; ctx.lineWidth = lw * 0.5;
      ctx.beginPath(); ctx.ellipse(ex, ey, R * 0.15, R * (emo === 'angry' ? 0.15 : 0.19), 0, 0, PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(ex + R * 0.03 + lx, ey + ly, R * 0.085, 0, PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + R * 0.06 + lx, ey - R * 0.03 + ly, R * 0.03, 0, PI * 2); ctx.fill(); ctx.restore();
    } else { const ek = 1; ctx.beginPath(); ctx.ellipse(ex, ey, R * (emo === 'angry' ? 0.085 : 0.1) * ek, R * (emo === 'angry' ? 0.1 : 0.13) * ek, 0, 0, PI * 2); ctx.fill(); }
  }
  for (const sg of [-1, 1]) {   // sourcils
    const ex = fx + sg * dx; let by = E.by, tilt = E.tilt;
    if (emo === 'thinking') by = sg < 0 ? -0.56 : -0.36;
    if (emo === 'smug') { by = sg < 0 ? -0.34 : -0.56; tilt = sg < 0 ? 0.3 : -0.05; }
    const yy = hy + R * by, inner = -sg;   // le bout interieur est du cote du nez
    ctx.beginPath(); ctx.moveTo(ex - inner * R * 0.2, yy - tilt * R * 0.1); ctx.lineTo(ex + inner * R * 0.2, yy + tilt * R * 0.1); ctx.stroke();
  }
  const mx = fx + R * 0.04, my = hy + R * 0.45;   // bouche
  if (st.talk) {
    const o = max(0.05, open);
    ctx.beginPath(); ctx.ellipse(mx, my, R * (emo === 'surprised' ? 0.15 : 0.22), R * (0.04 + 0.2 * o), 0, 0, PI * 2); ctx.fill();
  } else if (emo === 'happy') { ctx.beginPath(); ctx.arc(mx, my - R * 0.18, R * 0.34, PI * 0.15, PI * 0.85); ctx.stroke(); }
  else if (emo === 'sad') { ctx.beginPath(); ctx.arc(mx, my + R * 0.3, R * 0.26, PI * 1.15, PI * 1.85); ctx.stroke(); }
  else if (emo === 'angry') { ctx.beginPath(); ctx.moveTo(mx - R * 0.26, my + R * 0.06); ctx.lineTo(mx + R * 0.26, my - R * 0.04); ctx.stroke(); }
  else if (emo === 'surprised') { ctx.lineWidth = lw * 0.85; ctx.beginPath(); ctx.ellipse(mx, my, R * 0.13, R * 0.19, 0, 0, PI * 2); ctx.stroke(); }
  else if (emo === 'scared') { ctx.beginPath(); for (let i = 0; i <= 6; i++) { const px = mx - R * 0.3 + i * R * 0.1, py = my + (i % 2 ? -R * 0.05 : R * 0.05); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke(); }
  else if (emo === 'thinking') { ctx.beginPath(); ctx.moveTo(mx - R * 0.1, my + R * 0.06); ctx.lineTo(mx + R * 0.28, my - R * 0.06); ctx.stroke(); }
  else if (emo === 'smug') { ctx.beginPath(); ctx.moveTo(mx - R * 0.2, my + R * 0.05); ctx.quadraticCurveTo(mx + R * 0.1, my + R * 0.14, mx + R * 0.32, my - R * 0.1); ctx.stroke(); }
  else { ctx.beginPath(); ctx.moveTo(mx - R * 0.17, my); ctx.lineTo(mx + R * 0.17, my); ctx.stroke(); }
  if (emo === 'scared') { ctx.fillStyle = '#58b8ff'; ctx.beginPath(); const sx = hx + R * 0.78, sy = hy - R * 0.55 + ((TT * 1.1) % 1) * R * 0.2; ctx.moveTo(sx, sy - R * 0.28); ctx.quadraticCurveTo(sx + R * 0.22, sy + R * 0.02, sx, sy + R * 0.14); ctx.quadraticCurveTo(sx - R * 0.22, sy + R * 0.02, sx, sy - R * 0.28); ctx.fill(); }   // goutte de sueur
  if (emo === 'sad') { ctx.fillStyle = '#58b8ff'; ctx.beginPath(); ctx.ellipse(fx - dx - R * 0.02, ey + R * 0.3 + ((TT * 1.3) % 1) * R * 0.35, R * 0.05, R * 0.09, 0, 0, PI * 2); ctx.fill(); }   // larme
  if (emo === 'angry') { ctx.strokeStyle = RED; ctx.lineWidth = lw * 0.75; const sx = hx + R * 0.7, sy = hy - R * 0.85; ctx.beginPath(); ctx.moveTo(sx - R * 0.14, sy - R * 0.05); ctx.lineTo(sx + R * 0.14, sy - R * 0.05); ctx.moveTo(sx - R * 0.14, sy + R * 0.1); ctx.lineTo(sx + R * 0.14, sy + R * 0.1); ctx.moveTo(sx - R * 0.05, sy - R * 0.16); ctx.lineTo(sx - R * 0.05, sy + R * 0.2); ctx.moveTo(sx + R * 0.07, sy - R * 0.16); ctx.lineTo(sx + R * 0.07, sy + R * 0.2); ctx.stroke(); }   // veine de colere
  ctx.restore();
}
// Stickman "pro" : memes poses que fig(), mais corps arrondi (torse, manches, mains, chaussures), contour epais comme sur le logo, ombre douce, respiration, rebond au debut du plan.
function outfit(ctx, kind, hip, sh, lean, bodyC, fat) {   // costume, cravate, robe, sweat, tablier : dessines sur le torse
  const ux = sh[0] - hip[0], uy = sh[1] - hip[1], L = Math.hypot(ux, uy), ax = ux / L, ay = uy / L, nx = -ay, ny = ax, at = (k, d = 0) => [hip[0] + ux * k + nx * d, hip[1] + uy * k + ny * d];
  const poly = (pts, fill, lw = 5) => { ctx.fillStyle = fill; ctx.strokeStyle = BR.character.outline; ctx.lineWidth = lw; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  const W = fat ? 40 : 30;
  ctx.save(); ctx.lineJoin = 'round';
  if (kind === 'suit' || kind === 'tie') {
    if (kind === 'suit') { poly([at(1, -W * 0.15), at(0.55, -W * 0.05), at(0.95, -W * 0.75)], shade(bodyC, -0.28)); poly([at(1, W * 0.15), at(0.55, W * 0.05), at(0.95, W * 0.75)], shade(bodyC, -0.28)); }
    poly([at(1, -9), at(1, 9), at(0.98, 0)], '#ffffff', 3);
    poly([at(0.97, -6), at(0.97, 6), at(0.45, 7), at(0.38, 0), at(0.45, -7)], BR.highlight || '#ffd166', 4);
  } else if (kind === 'dress') {
    poly([at(0.35, -W * 0.85), at(0.35, W * 0.85), at(-0.62, W * 1.7), at(-0.62, -W * 1.7)], shade(bodyC, 0.05), 6);
    ctx.strokeStyle = shade(bodyC, -0.3); ctx.lineWidth = 3; for (const d of [-0.6, 0, 0.6]) { ctx.beginPath(); const [x0, y0] = at(0.2, W * d * 0.5), [x1, y1] = at(-0.6, W * d * 1.4); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  } else if (kind === 'hoodie') {
    const [hx, hy] = at(1.08, -W * 0.35); ctx.fillStyle = shade(bodyC, -0.18); ctx.strokeStyle = BR.character.outline; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(hx, hy, 26, 17, Math.atan2(ay, ax), 0, PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#f5f5f5'; ctx.lineWidth = 3; for (const d of [-7, 7]) { const [x0, y0] = at(0.95, d), [x1, y1] = at(0.72, d * 1.2); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
    poly([at(0.42, -W * 0.55), at(0.42, W * 0.55), at(0.2, W * 0.6), at(0.2, -W * 0.6)], shade(bodyC, -0.12), 4);   // poche kangourou
  } else if (kind === 'apron') {
    poly([at(0.85, -W * 0.5), at(0.85, W * 0.5), at(0.05, W * 0.75), at(0.05, -W * 0.75)], '#f7f3ea', 5);
  }
  ctx.restore();
}
function proFig(ctx, x, gy, s, p, o = {}) {
  const C = BR.character, R = o.headR || V.headR, named = o.look != null, OUT = C.outline;
  const bodyC = o.color || (named ? shade(ACC[o.look], -0.1) : C.body), legC = o.color ? shade(o.color, -0.4) : C.limbs, skin = o.color ? shade(o.color, 0.2) : C.skin, shoeC = o.color ? shade(o.color, -0.55) : C.shoes;
  const st = o.face === false ? null : o.face || HERO, lwb = (o.lw || 22) * 0.95;
  ctx.save(); ctx.translate(x, gy + 4); ctx.scale(s, s * 0.17);   // ombre douce au sol
  const sg = ctx.createRadialGradient(0, 0, 8, 0, 0, 100); sg.addColorStop(0, 'rgba(0,0,0,.55)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = sg; ctx.fillRect(-105, -105, 210, 210); ctx.restore();
  const b = 0.06 * Math.exp(-LT * 6) * cos(LT * 24), br = 0.012 * sin(TT * 2.3 + x * 0.01);
  ctx.save(); ctx.translate(x, gy); ctx.scale((o.flip ? -1 : 1) * s * (1 - b * 0.5), s * (1 + b + br));
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const hip = [0, -(p.hipY ?? 106) + (p.drop || 0)], lean = p.lean || 0, torso = o.fat ? 96 : 112;
  const sh = [hip[0] + sin(lean) * torso, hip[1] - cos(lean) * torso], nk = 46 + R - 33;
  const head = [sh[0] + sin(lean) * nk + 3 * sin(TT * 1.3 + x * 0.01), sh[1] - cos(lean) * nk + 2 * sin(TT * 2.1 + 1) + (st && st.talk ? 4 * abs(sin(TT * 6)) : 0)];   // la tete bouge un peu, et hoche quand il parle
  const pts = { hip, sh, head };
  const two = (w, col, fn) => {   // contour net, couleur, puis reflet clair et ombre interne pour un effet de tube arrondi
    ctx.strokeStyle = OUT; ctx.lineWidth = w + 9; fn(); ctx.strokeStyle = col; ctx.lineWidth = w; const r = fn();
    if (w > 16) { ctx.save(); ctx.translate(-w * 0.17, -w * 0.1); ctx.globalAlpha = 0.38; ctx.strokeStyle = shade(col, 0.5); ctx.lineWidth = w * 0.26; fn(); ctx.restore(); ctx.save(); ctx.translate(w * 0.24, w * 0.12); ctx.globalAlpha = 0.25; ctx.strokeStyle = shade(col, -0.6); ctx.lineWidth = w * 0.2; fn(); ctx.restore(); }
    return r;
  };
  const shoe = (f) => { ctx.fillStyle = shoeC; ctx.strokeStyle = OUT; ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(f[0] + 11, f[1] + 3, 28, 14, 0, 0, PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = shade(shoeC, -0.35); ctx.beginPath(); ctx.ellipse(f[0] + 11, f[1] + 11, 24, 4, 0, 0, PI); ctx.fill(); };
  pts.footL = two(lwb + 5, legC, () => limb(ctx, hip, p.lh, 56, p.lk, 52)); shoe(pts.footL);
  pts.footR = two(lwb + 5, legC, () => limb(ctx, hip, p.rh, 56, p.rk, 52)); shoe(pts.footR);
  const arm = [sh[0] - sin(lean) * 12, sh[1] + cos(lean) * 12];
  const farIsL = (p.ls ?? 0) <= (p.rs ?? 0), handDot = (h) => { ctx.fillStyle = skin; ctx.strokeStyle = OUT; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(h[0], h[1], 16, 0, PI * 2); ctx.fill(); ctx.stroke(); };
  const farC = shade(bodyC, -0.3), farHand = () => limb(ctx, arm, farIsL ? p.ls : p.rs, 48, farIsL ? p.le : p.re, 46);
  const hFar = two(lwb, farC, farHand); ctx.save(); ctx.globalAlpha = 1; handDot(hFar); ctx.restore();   // bras eloigne : derriere le corps, un peu plus sombre (pas de X de profil)
  two(o.fat ? 88 : 66, bodyC, () => { ctx.beginPath(); ctx.moveTo(hip[0], hip[1] - 4); ctx.lineTo(sh[0], sh[1] + 6); ctx.stroke(); });
  if (!o.fat && !named) { ctx.strokeStyle = shade(bodyC, -0.3); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sh[0] + (hip[0] - sh[0]) * 0.1, sh[1] + 16); ctx.lineTo(hip[0], hip[1] - 4); ctx.stroke(); }
  if (o.outfit && !o.color) outfit(ctx, o.outfit, hip, sh, lean, bodyC, o.fat);   // vetements (09/12/2026)
  if (o.back) o.back(ctx, pts);
  const hNear = two(lwb, bodyC, () => limb(ctx, arm, farIsL ? p.rs : p.ls, 48, farIsL ? p.re : p.le, 46)); handDot(hNear);
  pts.handL = farIsL ? hFar : hNear; pts.handR = farIsL ? hNear : hFar;
  two(19, skin, () => { ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.lineTo(head[0], head[1]); ctx.stroke(); });
  const scarfCol = named ? ACC[o.look] : C.accessory === 'scarf' ? C.accessoryColor : null;
  if (scarfCol && !o.color) {   // echarpe : bande au cou et un bout qui flotte
    const nx = sh[0] + (head[0] - sh[0]) * 0.3, ny = sh[1] + (head[1] - sh[1]) * 0.3, fl = 0.08 * sin(TT * 3);
    ctx.save(); ctx.translate(nx, ny); ctx.rotate(lean); ctx.fillStyle = scarfCol; ctx.strokeStyle = OUT; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-R * 0.3, R * 0.1); ctx.lineTo(-R * 0.75 + fl * R, R * 0.95); ctx.lineTo(-R * 0.15, R * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-R * 0.62, -R * 0.2, R * 1.24, R * 0.42, R * 0.18); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  ctx.fillStyle = skin; ctx.strokeStyle = OUT; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(head[0], head[1], R, 0, PI * 2); ctx.fill(); ctx.stroke();
  if (named) hair(ctx, head[0], head[1], R, o.look);
  else if (!o.color && C.accessory === 'scarf') {   // cheveux courts sombres avec une meche
    const hx = head[0], hy = head[1], a0 = Math.asin(0.5 / 1.06); ctx.fillStyle = C.hair || '#2a1830'; ctx.strokeStyle = OUT; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(hx, hy, R * 1.06, PI + a0 - 0.15, PI * 2 - a0 + 0.1); ctx.quadraticCurveTo(hx + R * 0.5, hy - R * 0.62, hx - R * 0.1, hy - R * 0.5); ctx.quadraticCurveTo(hx - R * 0.7, hy - R * 0.4, hx - R * 0.9, hy - R * 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - R * 0.15, hy - R * 1.02); ctx.quadraticCurveTo(hx + R * 0.15, hy - R * 1.55, hx + R * 0.55, hy - R * 1.2); ctx.quadraticCurveTo(hx + R * 0.3, hy - R * 1.2, hx + R * 0.25, hy - R * 0.95); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  else if (!o.color && C.accessory === 'cap') {   // casquette : calotte qui epouse la tete et visiere
    const hx = head[0], hy = head[1], a0 = Math.asin(0.62 / 1.07);
    ctx.fillStyle = C.accessoryColor; ctx.strokeStyle = OUT; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(hx, hy, R * 1.07, PI + a0, PI * 2 - a0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(hx + R * 0.15, hy - R * 0.76, R * 1.3, R * 0.2, R * 0.1); ctx.fill(); ctx.stroke();
  }
  if (st) {
    if (st.emo === 'happy') { ctx.fillStyle = 'rgba(255,110,110,.32)'; for (const sg2 of [-1, 1]) { ctx.beginPath(); ctx.ellipse(head[0] + R * 0.2 + sg2 * R * 0.5, head[1] + R * 0.28, R * 0.13, R * 0.08, 0, 0, PI * 2); ctx.fill(); } }
    drawFace(ctx, head[0], head[1], R, st, OUT);
    if (!named && !o.color && C.accessory === 'glasses') { ctx.strokeStyle = C.accessoryColor || OUT; ctx.lineWidth = 4.5; for (const sg2 of [-1, 1]) { ctx.beginPath(); ctx.arc(head[0] + R * 0.2 + sg2 * R * 0.36, head[1] - R * 0.04, R * 0.28, 0, PI * 2); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(head[0] + R * 0.2 - R * 0.08, head[1] - R * 0.04); ctx.lineTo(head[0] + R * 0.2 + R * 0.08, head[1] - R * 0.04); ctx.stroke(); }
  }
  if (o.crown) {
    ctx.fillStyle = GOLD; ctx.strokeStyle = OUT; ctx.lineWidth = 5; ctx.beginPath();
    const cx = head[0], cy = head[1] - 28 - (R - 33);
    ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 38, cy - 44); ctx.lineTo(cx - 17, cy - 22); ctx.lineTo(cx, cy - 50); ctx.lineTo(cx + 17, cy - 22); ctx.lineTo(cx + 38, cy - 44); ctx.lineTo(cx + 34, cy); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (o.front) o.front(ctx, pts);
  ctx.restore();
}
let HIDE_MAIN = false;
export function setHideMain(v) { HIDE_MAIN = !!v; }   // plan jumpout : le bonhomme principal (couleur par defaut) n'est plus dessine, il est sorti de l'ecran
function fig(ctx, x, gy, s, p, o = {}) {
  if (HIDE_MAIN && !o.color) return;
  if (V.name === 'pro') return proFig(ctx, x, gy, s, p, o);
  if (V.outline && !o.pass) fig(ctx, x, gy, s, p, { ...o, pass: 'o', color: V.outCol, lw: (o.lw || 13) + 15, headR: (o.headR || V.headR) + 7, crown: false, back: null, front: null, look: null });   // contour sombre : lisible sur tout fond
  const st = o.face === false || o.pass === 'o' ? null : o.face || (V.faces ? HERO : null);
  ctx.save(); ctx.translate(x, gy); ctx.scale((o.flip ? -1 : 1) * s, s);
  const col = o.color || INK, R = o.headR || V.headR;
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = (o.lw || 13) * V.lwk; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const hip = [0, -(p.hipY ?? 106) + (p.drop || 0)], lean = p.lean || 0, torso = o.fat ? 96 : 112;
  const sh = [hip[0] + sin(lean) * torso, hip[1] - cos(lean) * torso];
  const nk = 46 + R - 33, head = [sh[0] + sin(lean) * nk, sh[1] - cos(lean) * nk];
  const pts = { hip, sh, head };
  pts.footL = limb(ctx, hip, p.lh, 56, p.lk, 52); pts.footR = limb(ctx, hip, p.rh, 56, p.rk, 52);
  ctx.beginPath(); ctx.moveTo(hip[0], hip[1]); ctx.lineTo(sh[0], sh[1]); ctx.stroke();
  if (o.back) o.back(ctx, pts);
  if (o.fat) { const pad = o.pass === 'o' ? 8 : 0; ctx.beginPath(); ctx.ellipse((hip[0] + sh[0]) / 2 + 8, (hip[1] + sh[1]) / 2 + 6, 62 + pad, 64 + pad, 0, 0, PI * 2); ctx.fill(); }
  const arm = [sh[0] - sin(lean) * 12, sh[1] + cos(lean) * 12];
  pts.handL = limb(ctx, arm, p.ls, 48, p.le, 46); pts.handR = limb(ctx, arm, p.rs, 48, p.re, 46);
  if (o.look != null && o.pass !== 'o') {   // echarpe de couleur au cou
    const nx = sh[0] + (head[0] - sh[0]) * 0.3, ny = sh[1] + (head[1] - sh[1]) * 0.3;
    ctx.save(); ctx.translate(nx, ny); ctx.rotate(lean); ctx.fillStyle = ACC[o.look]; ctx.beginPath(); ctx.roundRect(-R * 0.62, -R * 0.2, R * 1.24, R * 0.4, R * 0.18); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-R * 0.3, R * 0.1); ctx.lineTo(-R * 0.62, R * 0.85); ctx.lineTo(-R * 0.1, R * 0.7); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  if (st) {
    ctx.fillStyle = V.headFill || col; ctx.beginPath(); ctx.arc(head[0], head[1], R, 0, PI * 2); ctx.fill();
    if (V.ring) { ctx.strokeStyle = col; ctx.lineWidth = 9 * V.lwk; sketchCircle(ctx, head[0], head[1], R, floor(TT * 8) * 3.1); sketchCircle(ctx, head[0], head[1], R - 1.5, floor(TT * 8) * 3.1 + 40); }
    if (o.look != null) hair(ctx, head[0], head[1], R, o.look);
    drawFace(ctx, head[0], head[1], R, st, V.feat || BG0);
  } else { ctx.beginPath(); ctx.arc(head[0], head[1], R, 0, PI * 2); ctx.fill(); }
  if (o.crown) {
    ctx.fillStyle = GOLD; ctx.beginPath();
    const cx = head[0], cy = head[1] - 28 - (R - 33);
    ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 38, cy - 44); ctx.lineTo(cx - 17, cy - 22); ctx.lineTo(cx, cy - 50); ctx.lineTo(cx + 17, cy - 22); ctx.lineTo(cx + 38, cy - 44); ctx.lineTo(cx + 34, cy); ctx.closePath(); ctx.fill();
  }
  if (o.front) o.front(ctx, pts);
  ctx.restore();
}
// ---------- expressions et personnages nommes (SAM, ALEX...) ----------
function stateFor(name, idx, t, def, seed = 0, force = false) {   // force : l'emotion ecrite dans le script (NOM emo ...) passe avant celle du narrateur   // name = null : celui qui parle, quel qu'il soit (scenes a un seul bonhomme)
  const lines = SB ? SB.lines.filter((l) => l.shot === idx) : [];
  const own = name ? lines.filter((l) => l.speaker === name) : lines;
  const cur = own.find((l) => t >= l.start - 0.02 && t < l.end + 0.04);
  let emo = null, talk = false, open = 0, srcL = null;
  if (cur) {
    talk = true; emo = cur.emotion; srcL = cur;
    const w = (cur.words || []).find((q) => t >= q.s && t < q.e);
    open = w ? 0.25 + 0.75 * abs(sin((t - w.s) * 21 + seed * 2)) : 0.04;
  } else { const prev = own.filter((l) => l.start <= t).pop(); if (prev) { emo = prev.emotion; srcL = prev; } }
  if (force && def && !talk) emo = def;
  else if (!emo || emo === 'neutral') {
    const nl = lines.find((l) => l.speaker === 'NARRATOR' && t >= l.start && t < l.end && l.emotion !== 'neutral');
    emo = nl ? nl.emotion : (def || 'neutral'); if (nl) srcL = nl;
  }
  if (emo === 'angry' && srcL && srcL.voix && /d[ée]termin|ferme|s[ée]rieux|confian|assur|firm|serious|confident|resolute/i.test(JSON.stringify(srcL.voix.label || srcL.voix))) emo = 'determined';   // ferme, pas en colere : pas de veine rouge
  const per = 2.8 + (seed % 3) * 0.45, ph = (t + seed * 0.83) % per;
  return { emo, talk, open, blink: ph < 0.13 };
}
const NAME_RE = /^[A-Z][A-Z0-9_]{0,19}$/;
function castOrder() { return SB ? Object.keys(SB.cast).filter((n) => !SB.cast[n].silent) : []; }
function lookOf(name) { const i = castOrder().indexOf(name); if (i >= 0) return i % 4; let h = 0; for (const ch of name) h += ch.charCodeAt(0); return h % 4; }
// Les n personnages d'une scene : noms en tete de l'argument (ex. "SAM; ALEX; texte"), sinon ceux qui parlent dans le plan, sinon SAM et ALEX.
function chars(shot, n, defs = []) {
  const idx = SB ? SB.shots.indexOf(shot) : -1, parts = String(shot.sceneArg || '').split(';').map((x) => x.trim()).filter(Boolean);
  const names = [];
  while (parts.length && names.length < n && NAME_RE.test(parts[0])) names.push(parts.shift());
  const lines = SB ? SB.lines.filter((l) => l.shot === idx) : [];
  for (const l of lines) if (names.length < n && l.speaker !== 'NARRATOR' && !names.includes(l.speaker)) names.push(l.speaker);
  for (const c of castOrder()) if (names.length < n && !names.includes(c)) names.push(c);
  for (const d of ['SAM', 'ALEX', 'NOA']) if (names.length < n && !names.includes(d)) names.push(d);
  const used = [];
  const cs = names.map((name, i) => {
    let look = lookOf(name); while (used.includes(look)) look = (look + 1) % 4; used.push(look);
    return { name, look, face: stateFor(name, idx, TT, defs[i], i + 1) };
  });
  return { cs, rest: parts };
}
function person(ctx, c, x, gy, s, pose, o = {}) { fig(ctx, x, gy, s, pose, { headR: V.faces ? V.headR : 48, face: c.face, look: c.look, ...o }); }
function heroState(shot, idx, t, def) { return stateFor(null, idx, t, def, 0); }
const DEF_EMO = { grind: 'sad', boss: 'smug', gap: 'sad', clock: 'scared', desk: 'sad', ladder: 'happy', chains: 'sad', cheer: 'happy', fight: 'angry', headline: 'neutral', stat: 'surprised', ring: 'surprised', grow: 'happy', versus: 'thinking', quote: 'thinking', big: 'surprised' };


const POSE = {
  stand: (t) => ({ lh: 0.13, lk: 0, rh: -0.13, rk: 0, ls: 0.16, le: 0.1, rs: -0.16, re: -0.1, drop: 2 * sin(t * 2) }),
  talk: (t) => ({ lh: 0.13, lk: 0, rh: -0.13, rk: 0, ls: -0.2, le: -0.1, rs: 0.95 + 0.25 * sin(t * 4.1), re: 1.15 + 0.35 * sin(t * 5.3), drop: 2 * sin(t * 2) }),
  walk: (ph, lean = 0.1) => ({ lh: 0.6 * sin(ph), lk: -(0.1 + 0.7 * max(0, sin(ph - 1.2))), rh: 0.6 * sin(ph + PI), rk: -(0.1 + 0.7 * max(0, sin(ph + PI - 1.2))), ls: -0.55 * sin(ph), le: 0.5, rs: 0.55 * sin(ph), re: 0.5, lean, drop: 5 * abs(sin(ph)) }),
  run: (ph) => ({ lh: 1.0 * sin(ph), lk: -(0.3 + 1.1 * max(0, sin(ph - 1.2))), rh: 1.0 * sin(ph + PI), rk: -(0.3 + 1.1 * max(0, sin(ph + PI - 1.2))), ls: -1.0 * sin(ph), le: 1.3, rs: 1.0 * sin(ph), re: 1.3, lean: 0.32, drop: 9 * abs(sin(ph)) }),
  carry: (ph) => ({ ...POSE.walk(ph, 0.45), ls: 0.25, le: 2.3, rs: 0.35, re: 2.2 }),
  sit: (t) => ({ hipY: 0, lh: 1.5, lk: -1.5, rh: 1.32, rk: -1.32, ls: 0.5, le: 0.6, rs: 0.7, re: 0.5, lean: -0.08, drop: 1.5 * sin(t * 2.5) }),
  type: (t) => ({ hipY: 0, lh: 1.5, lk: -1.5, rh: 1.35, rk: -1.35, ls: 0.85 + 0.06 * sin(t * 19), le: 0.75, rs: 0.95 + 0.06 * sin(t * 19 + 2), re: 0.7, lean: 0.14 }),
  think: (t) => ({ lh: 0.13, lk: 0, rh: -0.13, rk: 0, ls: 0.2, le: 1.3, rs: 0.5, re: 2.25, lean: 0.03, drop: 2 * sin(t * 1.6) }),
  cheer: (t) => ({ lh: 0.35, lk: -0.3, rh: -0.35, rk: 0.1, ls: 2.65 + 0.15 * sin(t * 11), le: 0.1, rs: -2.65 - 0.15 * sin(t * 11), re: -0.1, drop: -46 * abs(sin(t * 5.5)) }),
  drag: (ph) => ({ ...POSE.walk(ph, 0.5), ls: -0.7, le: -0.2, rs: -0.9, re: -0.2 }),
  push: () => ({ lh: 0.55, lk: -0.3, rh: -0.45, rk: 0.35, ls: 1.5, le: 0, rs: 1.5, re: 0, lean: 0.32, drop: 0 }),
  climb: (ph) => ({ lh: 0.2 + 1.0 * max(0, sin(ph)), lk: -1.2 * max(0, sin(ph)), rh: 0.2 + 1.0 * max(0, sin(ph + PI)), rk: -1.2 * max(0, sin(ph + PI)), ls: 1.4 + 0.5 * sin(ph + PI), le: 0.6, rs: 1.4 + 0.5 * sin(ph), re: 0.6, lean: 0.25 }),
  listen: (t) => ({ lh: 0.13, lk: 0, rh: -0.13, rk: 0, ls: 0.14, le: 0.1, rs: -0.14, re: -0.1, lean: 0.03 + 0.03 * sin(t * 1.7), drop: 2 * sin(t * 2) }),
  argue: (t) => ({ lh: 0.3, lk: -0.15, rh: -0.3, rk: 0.15, ls: 2.0 + 0.35 * sin(t * 13), le: 0.9, rs: 2.5 + 0.3 * sin(t * 11 + 1), re: 0.7, lean: 0.2 + 0.05 * sin(t * 9), drop: 3 * abs(sin(t * 8)) }),
  reach: (t) => ({ lh: 0.13, lk: 0, rh: -0.13, rk: 0, ls: 0.2, le: 0.1, rs: 1.9 + 0.08 * sin(t * 3), re: 0.2, lean: 0.12, drop: 2 * sin(t * 1.5) }),
  phone: (t) => ({ lh: 0.13, lk: 0, rh: -0.13, rk: 0, ls: 0.12, le: 0.1, rs: 0.7, re: 1.3, lean: 0.12, drop: 1.5 * sin(t * 2) }),
  hug: (t, k) => ({ lh: 0.16, lk: 0, rh: -0.16, rk: 0, ls: lerp(0.16, 1.6, k), le: lerp(0.1, 0.3, k), rs: lerp(-0.16, 1.95, k), re: lerp(-0.1, -0.35, k), lean: 0.14 * k, drop: 2 * sin(t * 2) }),
  point: (t) => ({ lh: 0.2, lk: 0, rh: -0.2, rk: 0.05, ls: 0.3, le: 0.35, rs: 2.0 + 0.1 * sin(t * 3), re: 0.05, lean: 0.07 + 0.02 * sin(t * 2), drop: 2.5 * sin(t * 2) }),
  present: (t) => ({ lh: 0.18, lk: 0, rh: -0.18, rk: 0.05, ls: 1.05 + 0.1 * sin(t * 2.4), le: 0.55, rs: 1.35 + 0.1 * sin(t * 2.4 + 1), re: 0.45, lean: 0.04 + 0.02 * sin(t * 1.6), drop: 2.5 * sin(t * 2) }),
  puppet: (t) => ({ lh: 0.25 * sin(t * 2.6), lk: 0.3 + 0.2 * sin(t * 2.6 + 1), rh: -0.2 * sin(t * 2.6 + 2), rk: 0.25, ls: 2.4 + 0.35 * sin(t * 3), le: -0.2, rs: 2.2 + 0.35 * sin(t * 3 + 1.6), re: -0.3, lean: 0.04 * sin(t * 1.3), drop: 0 }),
};


// ---------- accessoires ----------
function coin(ctx, x, y, r, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(x, y, r, 0, PI * 2); ctx.fill();
  ctx.strokeStyle = '#a97a00'; ctx.lineWidth = r * 0.16; ctx.beginPath(); ctx.arc(x, y, r * 0.68, 0, PI * 2); ctx.stroke(); ctx.restore();
}
function bill(ctx, x, y, w, h, rot = 0, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = GREEN; ctx.strokeStyle = '#14622f'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#14622f'; ctx.beginPath(); ctx.arc(0, 0, h * 0.26, 0, PI * 2); ctx.fill(); ctx.restore();
}
function label(ctx, txt, x, y, size, color, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = size * 0.22; ctx.strokeStyle = LS; ctx.lineJoin = 'round'; ctx.strokeText(txt, x, y); ctx.fillStyle = color; ctx.fillText(txt, x, y); ctx.restore();
}
// ---------- texte ----------
function layout(ctx, text, maxW, size, maxLines, minSize, weight = 900) {   // coupe en lignes et reduit la taille jusqu'a ce que ca rentre
  for (; size >= minSize; size -= 4) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
    for (const w of words) { const tryL = cur ? cur + ' ' + w : w; if (ctx.measureText(tryL).width <= maxW || !cur) cur = tryL; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) return { lines, size };
  }
  ctx.font = `${weight} ${minSize}px ${FONT}`;
  return { lines: [String(text).slice(0, 28)], size: minSize };
}
function tag(ctx, name, x, y) { if (V.name === 'pro') return; label(ctx, name, x, y, 40, V.name === 'meme' ? INK : DIM, 0.9); }
function heart(ctx, x, y, r, col, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y + r * 0.9); ctx.bezierCurveTo(x + r * 1.6, y - r * 0.2, x + r * 0.6, y - r * 1.4, x, y - r * 0.45); ctx.bezierCurveTo(x - r * 0.6, y - r * 1.4, x - r * 1.6, y - r * 0.2, x, y + r * 0.9); ctx.fill(); ctx.restore();
}

function ground(ctx, y, scroll = 0, x0 = 0, x1 = W) {
  if (V.name === 'pro') {   // sol doux : trait qui s'estompe aux bords et lueur sous les pieds
    ctx.save(); const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.38)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    const f = ctx.createLinearGradient(0, y, 0, y + 110); f.addColorStop(0, BR.accent + '2e'); f.addColorStop(1, BR.accent + '00'); ctx.fillStyle = f; ctx.fillRect(x0, y, x1 - x0, 110); ctx.restore(); return;
  }
  ctx.save(); ctx.strokeStyle = DIM; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  ctx.lineWidth = 5; ctx.globalAlpha = 0.5;
  for (let x = x0 - ((scroll % 120) + 120) % 120; x < x1; x += 120) { if (x + 50 < x0) continue; ctx.beginPath(); ctx.moveTo(max(x0, x), y + 34); ctx.lineTo(min(x1, x + 50), y + 34); ctx.stroke(); }
  ctx.restore();
}
function chest(ctx, x, y, w, h, count) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#7a4a22'; ctx.strokeStyle = GOLD; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 10); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-w / 2, -h * 0.12); ctx.lineTo(w / 2, -h * 0.12); ctx.stroke();
  ctx.fillStyle = GOLD; ctx.fillRect(-9, -h * 0.12 - 4, 18, 22);
  ctx.restore();
  if (count != null) label(ctx, String(count), x, y + h * 0.2, h * 0.34, GOLD);
}
const pop = (lt, at, d = 0.7) => { const k = (lt - at) / d; return k < 0 || k > 1 ? 0 : sin(k * PI); };   // 0 -> 1 -> 0

// ---------- scenes ----------
const S = {
  stand(ctx, lt) { ground(ctx, GY); fig(ctx, 540, GY, 1.35, POSE.talk(lt)); },
  walk(ctx, lt) { ground(ctx, GY, lt * 190); fig(ctx, 540, GY, 1.3, POSE.walk(lt * 6.5)); },

  grind(ctx, lt) {
    ground(ctx, GY, lt * 150);
    const x = 500, s = 1.25, ph = lt * 5.6, landed = max(0, floor((lt - 0.75) / 0.9) + 1);
    fig(ctx, x, GY, s, POSE.carry(ph), { back: (c, p) => { c.save(); c.translate(p.sh[0] - 78, p.sh[1] + 36); c.rotate(0.3); chest(c, 0, 0, 124, 104, null); c.restore(); } });
    const cx = x - 48 * s, cy = GY - 196 * s;
    label(ctx, String(landed), cx - 4, cy + 30, 40, GOLD);
    for (let i = 0; i < 40; i++) {
      const b = 0.3 + i * 0.9, k = (lt - b) / 0.45;
      if (k > 0 && k < 1) coin(ctx, cx, lerp(cy - 520, cy - 70, k * k), 30);
      const a = pop(lt, b + 0.45, 0.8);
      if (a) label(ctx, '+1', cx + 120, cy - 110 - 60 * ((lt - b - 0.45) / 0.8), 64, GOLD, a);
    }
    for (let i = 0; i < 2; i++) { const k = ((lt * 1.3 + i * 0.5) % 1); ctx.save(); ctx.globalAlpha = 1 - k; ctx.fillStyle = '#7fd4ff'; ctx.beginPath(); ctx.ellipse(x + 150 + i * 34, GY - 420 + k * 90, 9, 14, 0, 0, PI * 2); ctx.fill(); ctx.restore(); }
  },

  boss(ctx, lt, dur) {
    ground(ctx, GY);
    ctx.save(); ctx.strokeStyle = GOLD; ctx.fillStyle = '#3a1d52'; ctx.lineWidth = 8;   // trone
    ctx.beginPath(); ctx.roundRect(210, GY - 470, 250, 470, 18); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(190, GY - 180, 330, 44, 12); ctx.fill(); ctx.stroke(); ctx.restore();
    fig(ctx, 360, GY - 182, 1.3, POSE.sit(lt * 3), { fat: true, crown: true });
    const N = 34, r = rng(5);
    for (let i = 0; i < N; i++) {
      const row = floor((-1 + Math.sqrt(1 + 8 * (N - 1 - i))) / 2), land = 0.3 + (i / N) * max(1.2, dur - 1.0);
      const col = i % 5, tx = 660 + col * 78 + (r() - 0.5) * 30, ty = GY - 22 - floor(i / 5) * 40 - r() * 8, rot = (r() - 0.5) * 0.5;
      const k = (lt - land + 0.45) / 0.45;
      if (k <= 0) continue;
      if (k < 1) bill(ctx, tx + (1 - k) * 60 * sin(i), lerp(ty - 900, ty, k * k), 150, 62, rot + (1 - k) * 2); else bill(ctx, tx, ty, 150, 62, rot);
    }
  },

  gap(ctx, lt, dur) {
    ground(ctx, GY, lt * 130, 0, 620);
    ctx.save(); ctx.fillStyle = PANEL; ctx.strokeStyle = INK; ctx.lineWidth = 7;   // piedestal du patron
    ctx.beginPath(); ctx.roundRect(640, 720, 400, GY - 720 + 60, 14); ctx.fill(); ctx.stroke(); ctx.restore();
    const cyc = 1.05, done = max(0, floor((lt - 0.95) / cyc) + 1);
    for (let i = 0; i < min(22, done * 3); i++) bill(ctx, 760 + ((i * 37) % 9 - 4) * 3, 700 - i * 27, 170, 48, ((i * 13) % 7 - 3) * 0.02);
    fig(ctx, 915, 722, 1.02, POSE.sit(lt * 3), { fat: true, crown: true, flip: true });
    const wx = 300, s = 0.95;
    fig(ctx, wx, GY, s, POSE.carry(lt * 5.6), { back: (c, p) => { c.save(); c.translate(p.sh[0] - 78, p.sh[1] + 36); c.rotate(0.3); chest(c, 0, 0, 124, 104, null); c.restore(); } });
    const cx = wx - 46 * s, cy = GY - 196 * s;
    label(ctx, String(done), cx - 3, cy + 24, 32, GOLD);
    for (let i = 0; i < 40; i++) {
      const b = 0.25 + i * cyc;
      const k = (lt - b) / 0.4; if (k > 0 && k < 1) coin(ctx, cx, lerp(cy - 330, cy - 60, k * k), 24);
      const a1 = pop(lt, b + 0.4, 0.7); if (a1) label(ctx, '+1', cx - 20, cy - 150 - 50 * ((lt - b - 0.4) / 0.7), 58, GOLD, a1);
      const top = 700 - min(22, (i + 1) * 3) * 27;
      for (let j = 0; j < 3; j++) {   // les billets partent du travail de l'ouvrier vers le patron
        const q = (lt - b - 0.1 - j * 0.09) / 0.6; if (q <= 0 || q >= 1) continue;
        const u = 1 - q, bx = u * u * (wx + 60) + 2 * u * q * 470 + q * q * 760, by = u * u * (GY - 330) + 2 * u * q * 300 + q * q * top;
        bill(ctx, bx, by, 120, 40, q * 5);
      }
      const a2 = pop(lt, b + 0.7, 0.7); if (a2) label(ctx, '+100', 800, top - 70 - 40 * ((lt - b - 0.7) / 0.7), 70, GREEN, a2);
    }
  },

  desk(ctx, lt) {
    ground(ctx, GY);
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 12; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(500, GY - 215); ctx.lineTo(900, GY - 215); ctx.moveTo(860, GY - 215); ctx.lineTo(860, GY); ctx.stroke();   // bureau
    ctx.beginPath(); ctx.roundRect(640, GY - 420, 220, 150, 12); ctx.stroke(); ctx.beginPath(); ctx.moveTo(750, GY - 270); ctx.lineTo(750, GY - 215); ctx.stroke();   // ecran
    ctx.beginPath(); ctx.moveTo(250, GY - 150); ctx.lineTo(390, GY - 150); ctx.moveTo(262, GY - 150); ctx.lineTo(262, GY - 330); ctx.moveTo(325, GY - 150); ctx.lineTo(325, GY); ctx.stroke();   // chaise
    ctx.save(); ctx.globalAlpha = 0.35 + 0.15 * sin(lt * 9); ctx.fillStyle = '#8fb8ff'; ctx.fillRect(652, GY - 408, 196, 126); ctx.restore();
    ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(760, 560, 105, 0, PI * 2); ctx.stroke();   // horloge qui s'emballe
    const a = lt * 4.2; ctx.beginPath(); ctx.moveTo(760, 560); ctx.lineTo(760 + sin(a) * 82, 560 - cos(a) * 82); ctx.moveTo(760, 560); ctx.lineTo(760 + sin(a / 12) * 52, 560 - cos(a / 12) * 52); ctx.stroke(); ctx.restore();
    fig(ctx, 330, GY - 152, 1.25, POSE.type(lt));
  },

  clock(ctx, lt) {
    const cx = 540, cy = 790, R = 340;
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 12; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, PI * 2); ctx.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; ctx.beginPath(); ctx.moveTo(cx + sin(a) * (R - 38), cy - cos(a) * (R - 38)); ctx.lineTo(cx + sin(a) * (R - 14), cy - cos(a) * (R - 14)); ctx.stroke(); }
    ctx.strokeStyle = RED; const a = lt * 3.4; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + sin(a) * (R - 90), cy - cos(a) * (R - 90)); ctx.stroke();
    ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + sin(a / 12) * (R - 170), cy - cos(a / 12) * (R - 170)); ctx.stroke(); ctx.restore();
    fig(ctx, cx - 20, cy + R - 12, 0.82, POSE.run(lt * 11));
    ctx.save(); ctx.strokeStyle = DIM; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { const o = ((lt * 2.2 + i / 3) % 1) * 60; ctx.globalAlpha = 1 - o / 60; ctx.beginPath(); ctx.moveTo(cx - 150 - o, cy + R - 170 + i * 50); ctx.lineTo(cx - 210 - o, cy + R - 170 + i * 50); ctx.stroke(); } ctx.restore();
  },

  ladder(ctx, lt, dur) {
    const n = 6, sw = 125, sh = 92, x0 = 150, k = clamp(lt / max(1.5, dur - 0.4)) * (n - 0.6);
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(0, GY); ctx.lineTo(x0, GY);
    for (let i = 0; i < n; i++) { ctx.lineTo(x0 + i * sw, GY - (i + 1) * sh); ctx.lineTo(x0 + (i + 1) * sw, GY - (i + 1) * sh); }
    ctx.lineTo(W, GY - n * sh); ctx.stroke();
    const fx = x0 + n * sw + 40, fy = GY - n * sh; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 200); ctx.stroke();
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(fx, fy - 200); ctx.lineTo(fx + 96 + 8 * sin(lt * 6), fy - 168); ctx.lineTo(fx, fy - 132); ctx.closePath(); ctx.fill(); ctx.restore();
    const i = floor(k), f = k - i;
    fig(ctx, x0 + (i + 0.45 + ease(f)) * sw - sw * 0.5, GY - i * sh - ease(clamp(f * 1.6)) * sh, 0.9, POSE.climb(k * PI * 2));
  },

  idea(ctx, lt) {
    ground(ctx, GY);
    fig(ctx, 540, GY, 1.35, POSE.think(lt));
    const k = ease((lt - 0.9) / 0.35), bx = 560, by = GY - 610;
    if (k <= 0) { for (let i = 0; i < 3; i++) label(ctx, '?', 470 + i * 80, GY - 560 - 30 * sin(lt * 3 + i), 80 + i * 10, DIM, 0.5 + 0.5 * sin(lt * 4 + i)); return; }
    ctx.save(); ctx.translate(bx, by); ctx.scale(k * (1 + 0.04 * sin(lt * 6)), k * (1 + 0.04 * sin(lt * 6)));
    const g = ctx.createRadialGradient(0, 0, 20, 0, 0, 260); g.addColorStop(0, 'rgba(255,203,61,.55)'); g.addColorStop(1, 'rgba(255,203,61,0)'); ctx.fillStyle = g; ctx.fillRect(-260, -260, 520, 520);
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(0, 0, 82, 0, PI * 2); ctx.fill(); ctx.fillStyle = '#c9cbd3'; ctx.beginPath(); ctx.roundRect(-36, 72, 72, 56, 10); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 12; ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2 + lt * 0.6; if (abs(sin(a)) < 0.3 && cos(a) < 0) continue; ctx.beginPath(); ctx.moveTo(sin(a) * 118, -cos(a) * 118); ctx.lineTo(sin(a) * 160, -cos(a) * 160); ctx.stroke(); }
    ctx.restore();
  },

  crowd(ctx, lt) {
    const rows = [GY - 300, GY - 150, GY];
    rows.forEach((y, ri) => {
      ground(ctx, y);
      for (let i = 0; i < 9; i++) {
        const x = ((i * 150 + ri * 60 - lt * (70 + ri * 14)) % (W + 300) + W + 300) % (W + 300) - 150;
        fig(ctx, x, y, 0.52 + ri * 0.06, POSE.walk(lt * 5 + i * 1.7 + ri), { color: DIM, flip: true, lw: 15 });
      }
    });
    const x = 240 + lt * 62;
    ctx.save(); const g = ctx.createRadialGradient(x, GY - 260, 10, x, GY - 260, 190); g.addColorStop(0, 'rgba(255,203,61,.35)'); g.addColorStop(1, 'rgba(255,203,61,0)'); ctx.fillStyle = g; ctx.fillRect(x - 200, GY - 470, 400, 420); ctx.restore();
    fig(ctx, x, GY - 150, 0.72, POSE.walk(lt * 6.2), { color: GOLD, lw: 15 });
  },

  chains(ctx, lt, dur, shot) {
    ground(ctx, GY, lt * 60);
    const x = 400, bx = 790, r = 135, ph = lt * 3.2;
    ctx.save(); ctx.strokeStyle = DIM; ctx.lineWidth = 10;
    for (let i = 0; i <= 7; i++) { const u = i / 7; ctx.beginPath(); ctx.ellipse(lerp(x + 20, bx - r + 10, u), lerp(GY - 26, GY - 70, u) + 18 * sin(u * PI), 20, 13, 0.3, 0, PI * 2); ctx.stroke(); }
    ctx.fillStyle = PANEL; ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(bx, GY - r, r, 0, PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
    label(ctx, (shot.sceneArg || 'DEBT').toUpperCase().slice(0, 9), bx, GY - r, 58, RED);
    fig(ctx, x, GY, 1.2, POSE.drag(ph), { flip: true });
  },

  // deux bonshommes qui se battent (se voit bien sur l'ecran d'un PC en blocs 3D)
  fight(ctx, lt) {
    ground(ctx, GY);
    const F = (ph) => { const p = max(0, sin(ph)); return { lh: 0.35, lk: -0.2, rh: -0.35, rk: 0.3, ls: lerp(0.6, 1.55, p), le: lerp(1.5, 0, p), rs: 0.4, re: 1.2, lean: 0.14 + 0.1 * sin(ph), drop: 5 * abs(sin(ph)) }; };
    const ph = lt * 6.4, sh = (Math.round(sin(lt * 3.1) * 3)) * 3;
    fig(ctx, 380 + sh, GY, 1.3, F(ph));
    fig(ctx, 700 - sh, GY, 1.3, F(ph + 2.4), { flip: true, color: GOLD });
    const hit = pop(lt % 0.98, 0.1, 0.45);
    if (hit) label(ctx, ['POW', 'BAM', 'WHAM'][floor(lt / 0.98) % 3], 540, GY - 330 - 40 * hit, 90, RED, hit);
  },

  // ----- gros titre et compte a rebours (toutes variantes) -----
  headline(ctx, lt, dur, shot) {
    const parts = String(shot.sceneArg || '').split(';').map((x) => x.trim()).filter(Boolean), text = parts[0] || 'HEADLINE', sub = parts[1];
    const a = back((lt - 0.05) / 0.45);
    const L = layout(ctx, V.name === 'meme' ? text.toUpperCase() : text, 860, 150, 3, 64), lh = L.size * 1.08, cy = V.name === 'meme' ? 600 : 400, y0 = cy - ((L.lines.length - 1) * lh) / 2;
    ctx.save(); ctx.translate(540, cy); ctx.scale(a, a); if (V.name === 'paper') ctx.rotate(-0.03); ctx.translate(-540, -cy);
    ctx.font = `900 ${L.size}px ${FONT}`;
    L.lines.forEach((ln, i) => label(ctx, ln, 540, y0 + i * lh, L.size, i === L.lines.length - 1 && V.name !== 'paper' ? GOLD : INK));
    const last = L.lines[L.lines.length - 1], lw = ctx.measureText(last).width, uy = y0 + (L.lines.length - 1) * lh + L.size * 0.62, u = ease((lt - 0.45) / 0.6);
    ctx.strokeStyle = V.name === 'paper' ? RED : GOLD; ctx.lineWidth = V.name === 'paper' ? 14 : 18; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(540 - lw / 2, uy); if (V.name === 'paper') ctx.quadraticCurveTo(540 - lw / 2 + (lw * u) / 2, uy + 14 * sin(lt * 3), 540 - lw / 2 + lw * u, uy - 6); else ctx.lineTo(540 - lw / 2 + lw * u, uy); ctx.stroke();
    ctx.restore();
    if (sub) label(ctx, sub, 540, cy + (L.lines.length * lh) / 2 + 95, 56, V.name === 'meme' ? INK : DIM, ease((lt - 0.7) / 0.4));
    if (V.name !== 'pro') { ground(ctx, GY); fig(ctx, 540, GY, 0.95, POSE.talk(lt)); }
  },
  countdown(ctx, lt, dur, shot) {
    const parts = String(shot.sceneArg || '').split(';').map((x) => x.trim()).filter(Boolean), N = max(1, floor(parseFloat(parts[0]) || 10)), unit = parts[1] || '';
    const k = clamp(lt / max(1.5, dur - 0.8)), val = max(0, Math.ceil(N * (1 - k) - 1e-6)), fr = (N * k) % 1, hot = val <= 3, cx = 540, cy = 560;
    const pulse = val > 0 ? 1 + 0.16 * Math.exp(-fr * 8) : 1, shake = hot && val > 0 ? hh(floor(lt * 20)) * 8 : 0;
    ctx.save(); ctx.translate(cx + shake, cy); ctx.scale(pulse, pulse);
    ctx.strokeStyle = DIM; ctx.globalAlpha = 0.45; ctx.lineWidth = 26; ctx.beginPath(); ctx.arc(0, 0, 300, 0, PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.strokeStyle = hot ? RED : GOLD; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 0, 300, -PI / 2, -PI / 2 + PI * 2 * (1 - k)); ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.textAlign = 'center'; label(ctx, String(val), cx + shake, cy - 10, val > 99 ? 250 : 380, hot ? RED : INK);
    if (unit) label(ctx, unit, cx, cy + 215, 52, V.name === 'meme' ? INK : DIM); ctx.restore();
    if (V.name !== 'pro') { ground(ctx, GY); fig(ctx, 540, GY, 0.7, POSE.stand(lt), {}); }
  },

  // ----- scenes d'histoire a deux personnages -----
  office(ctx, lt, dur, shot) {   // office BOSS; EMPLOYE : open space, le chef crie sur l'employe assis, les collegues tapent et levent la tete
    const { cs } = chars(shot, 2, ['angry', 'scared']), [a, b] = cs, sh = hh(floor(lt * 14)) * 6;
    ground(ctx, GY);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(60, 300, 960, 360);   // mur du fond : fenetres
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 6;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.roundRect(100 + i * 230, 330, 190, 250, 10); ctx.stroke(); ctx.beginPath(); ctx.moveTo(195 + i * 230, 330); ctx.lineTo(195 + i * 230, 580); ctx.stroke(); }
    const desk = (x, y, w, s) => {   // poste : plateau, pied, ecran allume
      ctx.strokeStyle = INK; ctx.lineWidth = 10 * s; ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x + w / 2, y); ctx.moveTo(x + w / 2 - 20 * s, y); ctx.lineTo(x + w / 2 - 20 * s, y + 150 * s); ctx.stroke();
      ctx.fillStyle = '#0b1220'; ctx.beginPath(); ctx.roundRect(x + 10 * s, y - 120 * s, 120 * s, 84 * s, 8); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.globalAlpha = 0.45 + 0.1 * sin(lt * 7 + x); ctx.fillStyle = '#8fb8ff'; ctx.fillRect(x + 18 * s, y - 112 * s, 104 * s, 68 * s); ctx.restore();
    };
    const back = [190, 540, 890];   // rangee du fond : 3 collegues plus petits, grises ; ils levent la tete quand le chef crie
    back.forEach((x, i) => { desk(x + 20, GY - 330, 230, 0.7); fig(ctx, x - 40, GY - 230, 0.72, lt > 0.8 + i * 0.3 && (floor(lt * 0.7 + i) % 2) ? POSE.sit(lt + i) : POSE.type(lt + i), { color: ['#6b7a90', '#7d6b90', '#6b9083'][i], face: false }); });
    ctx.restore();
    ctx.save(); ctx.lineCap = 'round'; desk(700, GY - 215, 330, 1); ctx.restore();   // poste de l'employe, au premier plan
    person(ctx, b, 600 - sh * 0.3, GY - 152, 1.3, b.face.talk ? POSE.sit(lt) : POSE.type(lt * 0.4));
    person(ctx, a, 250 + sh, GY, 1.5, a.face.talk ? POSE.argue(lt) : POSE.point(lt));
    if (a.face.talk) ['!', '!!', '#@!'].forEach((g, i) => { const q = ((lt * 0.8 + i / 3) % 1); label(ctx, g, 330 + i * 110, GY - 640 - q * 140, 76 + i * 12, i === 1 ? GOLD : RED, sin(q * PI)); });
    tag(ctx, a.name, 250, GY + 90); tag(ctx, b.name, 600, GY + 90);
  },
  talk(ctx, lt, dur, shot) {   // talk SAM; ALEX : face a face, celui qui parle s'anime
    const { cs } = chars(shot, 2, ['neutral', 'neutral']), [a, b] = cs;
    ground(ctx, GY);
    person(ctx, a, 300, GY, 1.45, a.face.talk ? POSE.talk(lt) : POSE.listen(lt));
    person(ctx, b, 780, GY, 1.45, b.face.talk ? POSE.talk(lt + 1.3) : POSE.listen(lt + 2), { flip: true });
    tag(ctx, a.name, 300, GY + 90); tag(ctx, b.name, 780, GY + 90);
  },
  argue(ctx, lt, dur, shot) {
    const { cs } = chars(shot, 2, ['angry', 'angry']), [a, b] = cs, sh = hh(floor(lt * 14)) * 10;
    ground(ctx, GY);
    person(ctx, a, 370 + sh, GY, 1.45, POSE.argue(lt));
    person(ctx, b, 710 - sh, GY, 1.45, POSE.argue(lt + 1.7), { flip: true });
    ctx.save(); ctx.strokeStyle = RED; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();   // eclair entre les deux
    for (let i = 0; i <= 6; i++) { const px = 450 + i * 30, py = 640 + (i % 2 ? -34 : 34) + hh(floor(lt * 10) + i) * 24; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke(); ctx.restore();
    ['!', '?!', '#@!'].forEach((g, i) => { const q = ((lt * 0.7 + i / 3) % 1); label(ctx, g, 400 + i * 140, GY - 560 - q * 150, 80 + i * 14, i === 1 ? GOLD : RED, sin(q * PI)); });
    tag(ctx, a.name, 370, GY + 90); tag(ctx, b.name, 710, GY + 90);
  },
  hug(ctx, lt, dur, shot) {
    const { cs } = chars(shot, 2, ['happy', 'happy']), [a, b] = cs, k = ease((lt - 0.4) / 1.3);
    ground(ctx, GY);
    person(ctx, a, lerp(300, 436, k), GY, 1.45, POSE.hug(lt, k));
    person(ctx, b, lerp(780, 644, k), GY, 1.45, POSE.hug(lt + 1, k), { flip: true });
    for (let i = 0; i < 6; i++) { const q = (lt - 1.5 - i * 0.35) / 1.4; if (q > 0 && q < 1) heart(ctx, 540 + (i % 3 - 1) * 90 + 30 * sin(q * 6 + i), GY - 520 - q * 260, 24 + (i % 2) * 8, RED, sin(q * PI)); }
    tag(ctx, a.name, lerp(300, 436, k), GY + 90); tag(ctx, b.name, lerp(780, 644, k), GY + 90);
  },
  walkaway(ctx, lt, dur, shot) {   // walkaway SAM; ALEX : le premier reste, le second s'en va
    const { cs } = chars(shot, 2, ['sad', 'neutral']), [a, b] = cs, go = max(0, lt - 0.7), bx = 600 + go * (700 / max(1.2, dur - 1.4)), walking = lt > 0.7;
    ground(ctx, GY);
    person(ctx, a, 310, GY, 1.25, go > 0.2 ? POSE.reach(lt) : POSE.listen(lt));
    if (walking) person(ctx, b, bx, GY, 1.45, POSE.walk(lt * 5.6, 0.12)); else person(ctx, b, 600, GY, 1.45, POSE.listen(lt + 1), { flip: true });
    tag(ctx, a.name, 310, GY + 90); if (bx < 1000) tag(ctx, b.name, bx, GY + 90);
  },
  phone(ctx, lt, dur, shot) {   // phone SAM; message 1; message 2 : un personnage regarde son telephone
    const { cs, rest } = chars(shot, 1, ['neutral']), c = cs[0], msgs = rest.length ? rest : ['Where are you?', 'Why do you never answer?', 'I guess I do not matter.'];
    ground(ctx, GY);
    person(ctx, c, 300, GY, 1.5, POSE.phone(lt), { front: (cc, p) => { const [hx, hy] = p.handR; cc.save(); cc.translate(hx, hy); cc.rotate(-0.15); cc.fillStyle = '#14141c'; cc.strokeStyle = INK; cc.lineWidth = 4; cc.beginPath(); cc.roundRect(-4, -78, 52, 90, 8); cc.fill(); cc.stroke(); cc.fillStyle = '#8fd8ff'; cc.beginPath(); cc.roundRect(2, -72, 40, 74, 4); cc.fill(); cc.restore(); } });
    tag(ctx, c.name, 300, GY + 90);
    msgs.slice(0, 4).forEach((m, i) => {
      const q = back((lt - 0.6 - i * 0.85) / 0.4); if (q <= 0) return;
      const size = layout(ctx, m, 440, 46, 1, 26, 700).size; ctx.font = `700 ${size}px ${FONT}`;
      const w = ctx.measureText(m).width + 70, h = 100, x = 540, y = 420 + i * 150, last = i === min(msgs.length, 4) - 1 && i > 0;
      ctx.save(); ctx.translate(x, y + h / 2); ctx.scale(q, q); ctx.translate(-x, -(y + h / 2));
      ctx.fillStyle = last ? RED : '#eef1f6'; ctx.strokeStyle = V.name === 'paper' ? INK : 'rgba(0,0,0,.35)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 34); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 6, y + h - 28); ctx.lineTo(x - 22, y + h + 8); ctx.lineTo(x + 40, y + h - 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = last ? '#fff' : '#14141c'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(m, x + 35, y + h / 2 + 2); ctx.restore();
    });
  },
  redflag(ctx, lt, dur, shot) {   // redflag SAM; texte facultatif
    const { cs, rest } = chars(shot, 1, ['smug']), c = cs[0], k = back((lt - 0.9) / 0.5), fx = 540, fy = 400;
    ground(ctx, GY);
    person(ctx, c, 540, GY, 1.5, POSE.listen(lt));
    if (k > 0) {
      ctx.save(); ctx.translate(fx, 640); ctx.scale(k, k); ctx.translate(-fx, -640);
      for (let i = 0; i < 2; i++) { const q = ((lt - 0.9) * 0.9 + i / 2) % 1; ctx.globalAlpha = 0.5 * (1 - q); ctx.strokeStyle = RED; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(fx + 110, fy + 80, 150 + q * 170, 0, PI * 2); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.strokeStyle = INK; ctx.lineWidth = 14 * (V.lwk < 1 ? 0.8 : 1); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(fx, 630); ctx.lineTo(fx, fy - 40); ctx.stroke();
      ctx.fillStyle = RED; ctx.strokeStyle = V.name === 'paper' ? INK : 'rgba(0,0,0,.4)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(fx, fy - 30);
      for (let i = 0; i <= 10; i++) { const u = i / 10; ctx.lineTo(fx + u * 230, fy - 30 + sin(lt * 7 + u * 5) * 14 * u); }
      for (let i = 10; i >= 0; i--) { const u = i / 10; ctx.lineTo(fx + u * 230, fy + 150 + sin(lt * 7 + u * 5) * 14 * u); }
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    if (rest[0]) label(ctx, rest[0], 540, 250, 62, RED, ease((lt - 1.2) / 0.4));
    tag(ctx, c.name, 540, GY + 90);
  },
  wall(ctx, lt, dur, shot) {   // wall SAM; ALEX : un mur se construit entre eux
    const { cs } = chars(shot, 2, ['sad', 'angry']), [a, b] = cs, rows = 13, bw = 84, bh = 52, span = max(1.4, dur - 1.5);
    ground(ctx, GY);
    const built = clamp((lt - 0.3) / span), reach = built > 0.7;
    person(ctx, a, 200, GY, 1.4, reach ? POSE.reach(lt) : POSE.listen(lt));
    person(ctx, b, 880, GY, 1.4, POSE.listen(lt + 1.4), { flip: true });
    ctx.save(); ctx.lineWidth = 4; ctx.lineJoin = 'round';
    for (let n = 0; n < rows * 2; n++) {
      const row = floor(n / 2), col = n % 2, t0 = 0.3 + (n / (rows * 2)) * span, q = (lt - t0) / 0.28; if (q <= 0) continue;
      const bx = 540 - bw + col * bw + (row % 2 ? bw / 2 - 0 : 0) - (row % 2 ? bw / 2 : 0), by = GY - (row + 1) * bh, y = q < 1 ? lerp(by - 420, by, q * q) : by;
      ctx.fillStyle = '#c0563b'; ctx.strokeStyle = V.name === 'paper' ? INK : '#6e2a18'; ctx.beginPath(); ctx.roundRect(bx + (row % 2 ? 16 : 0), y, bw, bh, 5); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    tag(ctx, a.name, 200, GY + 90); tag(ctx, b.name, 880, GY + 90);
  },
  puppet(ctx, lt, dur, shot) {   // puppet SAM : des fils manipulent le personnage
    const { cs } = chars(shot, 1, ['neutral']), c = cs[0], bx = 540, by = 230, ang = 0.13 * sin(lt * 2.1), L = 190;
    const sway = 30 * sin(lt * 1.5), px = 540 + sway, gy = GY - 100 + 14 * sin(lt * 2.6);
    ground(ctx, GY);
    ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(px, GY + 8, 110, 16, 0, 0, PI * 2); ctx.fill(); ctx.restore();
    const e1 = [bx - cos(ang) * L, by - sin(ang) * L], e2 = [bx + cos(ang) * L, by + sin(ang) * L];
    const s = 1.5;
    person(ctx, c, px, gy, s, POSE.puppet(lt), { front: (cc, p) => {
      const toL = (wx, wy) => [(wx - px) / s, (wy - gy) / s];
      cc.save(); cc.strokeStyle = RED; cc.lineWidth = 2.4 / s * 1.6; cc.lineCap = 'round';
      const tie = (pt, w) => { const q = toL(w[0], w[1]); cc.beginPath(); cc.moveTo(pt[0], pt[1]); cc.lineTo(q[0], q[1]); cc.stroke(); };
      tie([p.head[0], p.head[1] - 42], [bx, by]); tie(p.handL, e1); tie(p.handR, e2); tie(p.footL, [bx - 70, by + 20]); tie(p.footR, [bx + 70, by + 20]);
      cc.restore();
    } });
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 14; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(e1[0], e1[1]); ctx.lineTo(e2[0], e2[1]); ctx.stroke();
    ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, 120); ctx.stroke();
    ctx.fillStyle = RED; ctx.beginPath(); ctx.roundRect(bx - 76, 20, 152, 108, 26); ctx.fill();   // la main qui tient les fils
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.roundRect(bx - 74 + i * 38, 100, 32, 90 - (i % 3 === 1 ? 0 : 10), 14); ctx.fill(); }
    ctx.restore();
    tag(ctx, c.name, 540, GY + 90);
  },

  cheer(ctx, lt) {
    ground(ctx, GY);
    const r = rng(9);
    for (let i = 0; i < 26; i++) { const x = r() * W, sp = 380 + r() * 380, y = ((lt * sp + r() * H) % (GY + 200)) - 100; if (i % 2) coin(ctx, x, y, 22); else bill(ctx, x, y, 96, 40, lt * 3 + i); }
    fig(ctx, 540, GY, 1.35, POSE.cheer(lt));
  },
};

// Fond du style, utilise par les plans "screen" du style blocs 3D
export function stickBackdrop(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, BG0); g.addColorStop(0.62, BG1); g.addColorStop(1, BG0);
  ctx.fillStyle = g; ctx.fillRect(-W, 0, W * 3, H);
  const sp = ctx.createRadialGradient(540, 860, 60, 540, 860, 820); sp.addColorStop(0, 'rgba(255,255,255,.07)'); sp.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sp; ctx.fillRect(0, 0, W, H);
}
// Dessine UNE scene stick sur un contexte (repere 1080x1920), sans fond ni sous-titres. Fonction pure de lt.
export function drawStick(ctx, scene, arg, lt, dur) { (S[scene] || S.stand)(ctx, lt, dur, { sceneArg: arg || '' }); }
// Un bonhomme qui court, avec un contour sombre : il se lit sur n'importe quel fond (jumpout du style blocs 3D). x, gy = pieds, s = echelle (~300 px de haut a s = 1).
export function drawStickman(ctx, x, gy, s, t, mode = 'run', shadowY = gy) {
  ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(x, shadowY + 6 * s, 85 * s, 14 * s, 0, 0, PI * 2); ctx.fill(); ctx.restore();   // ombre portee au sol
  const pose = mode === 'push' ? POSE.push() : POSE.run(t * 11);
  fig(ctx, x, gy, s, pose, { color: '#0b0c12', lw: 30, headR: 45 });   // contour sombre
  fig(ctx, x, gy, s, pose, { color: INK, lw: 15 });
}

// ---------- sortie de video : logo de la chaine, nom, bouton Subscribe ----------
function bell(ctx, x, y, r, rot) {
  ctx.save(); ctx.translate(x, y - r); ctx.rotate(rot); ctx.translate(0, r); ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(-r, r * 0.55); ctx.quadraticCurveTo(-r * 0.9, r * 0.5, -r * 0.8, -r * 0.1); ctx.quadraticCurveTo(-r * 0.7, -r * 0.95, 0, -r * 0.95); ctx.quadraticCurveTo(r * 0.7, -r * 0.95, r * 0.8, -r * 0.1); ctx.quadraticCurveTo(r * 0.9, r * 0.5, r, r * 0.55); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(0, r * 0.78, r * 0.22, 0, PI); ctx.fill(); ctx.restore();
}
S.outro = (ctx, lt) => {
  const b = BR, A = b.accent, cx = 540, ly = 550, LR = 255;
  const k = back((lt - 0.05) / 0.55), halo = ctx.createRadialGradient(cx, ly, 120, cx, ly, 520); halo.addColorStop(0, A + '66'); halo.addColorStop(1, A + '00'); ctx.fillStyle = halo; ctx.fillRect(0, 0, W, 1300);
  ctx.save(); ctx.translate(cx, ly); ctx.rotate(lt * 0.4); ctx.globalAlpha = 0.16 * ease(lt / 0.6); ctx.fillStyle = A;   // rayons qui tournent
  for (let i = 0; i < 14; i++) { const a = (i / 14) * PI * 2, c = a + 0.12; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(cos(a) * 640, sin(a) * 640); ctx.lineTo(cos(c) * 640, sin(c) * 640); ctx.closePath(); ctx.fill(); } ctx.restore();
  for (let i = 0; i < 2; i++) { const q = ((lt - 0.25 - i * 0.3) / 0.9); if (q > 0 && q < 1) { ctx.save(); ctx.globalAlpha = 0.5 * (1 - q); ctx.strokeStyle = A; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(cx, ly, LR + 20 + q * 150, 0, PI * 2); ctx.stroke(); ctx.restore(); } }
  if (k > 0) {   // logo rond
    ctx.save(); ctx.translate(cx, ly); ctx.scale(k * (1 + 0.012 * sin(lt * 4)), k * (1 + 0.012 * sin(lt * 4)));
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 40; ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(0, 0, LR + 8, 0, PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, LR, 0, PI * 2); ctx.clip();
    if (LOGO) ctx.drawImage(LOGO, -LR * 1.03, -LR * 1.03, LR * 2.06, LR * 2.06); else { ctx.fillStyle = b.color; ctx.fillRect(-LR, -LR, LR * 2, LR * 2); }
    ctx.restore(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(0, 0, LR + 8, 0, PI * 2); ctx.stroke(); ctx.restore();
  }
  const nm = layout(ctx, b.name, 900, 96, 2, 60), lh = nm.size * 1.06, ny = 910, na = ease((lt - 0.45) / 0.4);
  nm.lines.forEach((ln, i) => label(ctx, ln, cx, ny + i * lh + (1 - na) * 40, nm.size, i === nm.lines.length - 1 ? b.highlight : INK, na));
  const by = ny + (nm.lines.length - 1) * lh + nm.size * 0.5 + 125, ba = back((lt - 0.8) / 0.45), press = ease((lt - 1.5) / 0.12) - ease((lt - 1.65) / 0.15), done = lt > 1.58;
  if (ba > 0) {   // bouton Subscribe : appuye vers 1,5 s, devient gris avec une coche ; la cloche sonne
    ctx.save(); ctx.translate(cx, by); const sc = ba * (1 - 0.07 * press); ctx.scale(sc, sc);
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 24; ctx.fillStyle = done ? '#3d3d46' : '#ff1f2d'; ctx.beginPath(); ctx.roundRect(-290, -60, 580, 120, 60); ctx.fill(); ctx.shadowBlur = 0;
    const lab = done ? 'SUBSCRIBED' : (b.cta || 'SUBSCRIBE'); ctx.font = `900 54px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(lab, -30, 4);
    const tw = ctx.measureText(lab).width; bell(ctx, -30 + tw / 2 + 52, 4, 26, done ? 0.38 * sin((lt - 1.58) * 16) * Math.exp(-(lt - 1.58) * 2.2) : 0); ctx.restore();
    const cu = ease((lt - 1.05) / 0.45);   // curseur (fleche) qui vient cliquer
    if (cu > 0 && lt < 2.4) { const px = lerp(cx + 330, cx + 90, cu), py = lerp(by + 250, by + 30, cu) + 10 * press; ctx.save(); ctx.translate(px, py); ctx.rotate(-0.2); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 74); ctx.lineTo(19, 56); ctx.lineTo(34, 88); ctx.lineTo(48, 81); ctx.lineTo(33, 50); ctx.lineTo(58, 48); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
  }
};

// ---------- fonds et effets des variantes ----------
let PAPERTEX = null;
function paperTexture() {   // grain de papier, genere une fois (graine fixe)
  if (PAPERTEX) return PAPERTEX;
  const c = document.createElement('canvas'); c.width = 540; c.height = 960; const g = c.getContext('2d'), r = rng(42);
  g.fillStyle = '#f7f2e6'; g.fillRect(0, 0, 540, 960);
  for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? 'rgba(120,100,60,' + (0.03 + r() * 0.05) + ')' : 'rgba(255,255,255,' + (0.18 + r() * 0.2) + ')'; g.fillRect(r() * 540, r() * 960, 1 + r() * 2.2, 1 + r() * 1.6); }
  g.strokeStyle = 'rgba(120,100,60,.05)'; g.lineWidth = 1;
  for (let i = 0; i < 40; i++) { const y = r() * 960; g.beginPath(); g.moveTo(r() * 200, y); g.lineTo(200 + r() * 340, y + (r() - 0.5) * 8); g.stroke(); }
  const v = g.createRadialGradient(270, 480, 200, 270, 480, 640); v.addColorStop(0, 'rgba(160,130,70,0)'); v.addColorStop(1, 'rgba(160,130,70,.22)'); g.fillStyle = v; g.fillRect(0, 0, 540, 960);
  return (PAPERTEX = c);
}
const MEME_BG = ['#ff3d6e', '#2f7bff', '#ffcc00', '#17c48b', '#8f4bff', '#ff7a1a'];
function variantBackdrop(ctx, idx, lt, t) {
  if (V.name === 'paper') { ctx.fillStyle = BG0; ctx.fillRect(-W, 0, W * 3, H); ctx.drawImage(paperTexture(), 0, 0, W, H); return; }
  if (V.name === 'tv') {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2a1a78'); g.addColorStop(0.55, '#4a2aa8'); g.addColorStop(1, '#1a1040'); ctx.fillStyle = g; ctx.fillRect(-W, 0, W * 3, H);
    ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 3; for (let x = 0; x <= W; x += 90) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y <= H; y += 90) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    return;
  }
  if (V.name === 'dark') { ctx.fillStyle = BG0; ctx.fillRect(-W, 0, W * 3, H); return; }
  if (V.name === 'pro') {   // degrade aux couleurs de la chaine, lueur qui derive, points discrets, vignette
    const g = ctx.createLinearGradient(0, 0, W * 0.4, H); g.addColorStop(0, BG1); g.addColorStop(1, BG0); ctx.fillStyle = g; ctx.fillRect(-W, 0, W * 3, H);
    const gx = 540 + 150 * sin(t * 0.3), gy = 1050 + 90 * cos(t * 0.23), r = ctx.createRadialGradient(gx, gy, 0, gx, gy, 1000); r.addColorStop(0, BR.color + '55'); r.addColorStop(1, BR.color + '00'); ctx.fillStyle = r; ctx.fillRect(-W, 0, W * 3, H);
    ctx.fillStyle = 'rgba(255,255,255,.06)'; for (let y = 50 + ((t * 10) % 90); y < H; y += 90) for (let x = 45; x < W; x += 90) ctx.fillRect(x, y, 4, 4);
    const v = ctx.createRadialGradient(540, 900, 600, 540, 900, 1300); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = v; ctx.fillRect(-W, 0, W * 3, H); return;
  }
  const c = MEME_BG[idx % MEME_BG.length]; ctx.fillStyle = c; ctx.fillRect(-W, 0, W * 3, H);   // meme : couleur vive par plan, rayons qui tournent
  ctx.save(); ctx.translate(540, 760); ctx.rotate(t * 0.12); ctx.fillStyle = 'rgba(255,255,255,.13)';
  for (let i = 0; i < 18; i++) { const a = (i / 18) * PI * 2, b = a + PI / 18; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(cos(a) * 2200, sin(a) * 2200); ctx.lineTo(cos(b) * 2200, sin(b) * 2200); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
function darkLamp(ctx, t) {   // lampe qui pend, cone de lumiere, scintillement rare
  const fl = hh(floor(t * 12) + 7) > 0.44 ? 0.5 : 1 - 0.04 * sin(t * 3);
  ctx.save();
  const g = ctx.createLinearGradient(0, 190, 0, 1250); g.addColorStop(0, `rgba(255,205,130,${0.3 * fl})`); g.addColorStop(1, `rgba(255,205,130,${0.03 * fl})`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(480, 200); ctx.lineTo(600, 200); ctx.lineTo(1010, 1250); ctx.lineTo(70, 1250); ctx.closePath(); ctx.fill();
  const p = ctx.createRadialGradient(540, GY + 10, 20, 540, GY + 10, 480); p.addColorStop(0, `rgba(255,210,140,${0.28 * fl})`); p.addColorStop(1, 'rgba(255,210,140,0)'); ctx.save(); ctx.translate(0, GY); ctx.scale(1, 0.16); ctx.translate(0, -GY); ctx.fillStyle = p; ctx.fillRect(0, GY - 600, W, 1200); ctx.restore();
  ctx.strokeStyle = '#2a2d38'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(540, 0); ctx.lineTo(540, 150); ctx.stroke();
  ctx.fillStyle = '#2a2d38'; ctx.beginPath(); ctx.moveTo(470, 205); ctx.quadraticCurveTo(480, 140, 540, 140); ctx.quadraticCurveTo(600, 140, 610, 205); ctx.closePath(); ctx.fill();
  ctx.fillStyle = `rgba(255,225,160,${fl})`; ctx.beginPath(); ctx.ellipse(540, 208, 52, 14, 0, 0, PI * 2); ctx.fill();
  ctx.restore();
}
function darkVignette(ctx) { const v = ctx.createRadialGradient(540, 760, 380, 540, 760, 1250); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.82)'); ctx.fillStyle = v; ctx.fillRect(-W, 0, W * 3, H); }
const TV = { x: 54, y: 54, w: 972, h: 1650, r: 96 };
function tvScreen(ctx) { ctx.beginPath(); ctx.roundRect(TV.x, TV.y, TV.w, TV.h, TV.r); }
function tvPost(ctx, canvas, ch, t) {   // ghost, lignes de balayage, barre qui monte, vignette, affichage "CH"
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.2; ctx.drawImage(canvas, 5 * ch / H, 0); ctx.restore();
  ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.2)'; const off = (t * 40) % 8; for (let y = TV.y - 8 + off; y < TV.y + TV.h; y += 8) ctx.fillRect(TV.x, y, TV.w, 3.5); ctx.restore();
  const by = TV.y + ((t * 150) % (TV.h + 400)) - 200; const g = ctx.createLinearGradient(0, by, 0, by + 160); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.07)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(TV.x, by, TV.w, 160);
  const v = ctx.createRadialGradient(540, 880, 420, 540, 880, 1100); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = v; ctx.fillRect(TV.x, TV.y, TV.w, TV.h);
  ctx.save(); ctx.font = '700 46px "Courier New", monospace'; ctx.textAlign = 'left'; ctx.fillStyle = '#7dff9b'; ctx.shadowColor = '#7dff9b'; ctx.shadowBlur = 12; ctx.fillText('CH 04', TV.x + 50, TV.y + 90); if (floor(t * 1.5) % 2 === 0) { ctx.fillStyle = '#ff3b3b'; ctx.shadowColor = '#ff3b3b'; ctx.beginPath(); ctx.arc(TV.x + TV.w - 70, TV.y + 70, 14, 0, PI * 2); ctx.fill(); } ctx.restore();
}
function tvBezel(ctx) {
  ctx.save(); ctx.beginPath(); ctx.rect(-W, 0, W * 3, H); ctx.roundRect(TV.x, TV.y, TV.w, TV.h, TV.r);
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#5a4636'); g.addColorStop(0.5, '#33281f'); g.addColorStop(1, '#1d1510'); ctx.fillStyle = g; ctx.fill('evenodd');
  ctx.strokeStyle = '#0a0705'; ctx.lineWidth = 14; tvScreen(ctx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(TV.x - 12, TV.y - 12, TV.w + 24, TV.h + 24, TV.r + 12); ctx.stroke();
  for (let i = 0; i < 5; i++) { ctx.fillStyle = '#120c08'; ctx.fillRect(110 + i * 26, 1770, 12, 90); }   // grille du haut-parleur
  for (const [kx, c] of [[760, '#8a8f99'], [880, '#8a8f99']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(kx, 1815, 46, 0, PI * 2); ctx.fill(); ctx.strokeStyle = '#111'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(kx, 1815); ctx.lineTo(kx + 24, 1796); ctx.stroke(); }
  ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.arc(640, 1815, 10, 0, PI * 2); ctx.fill();
  ctx.restore();
}
// Style pro : [zoom, y des pieds] de chaque scene stickman (le bonhomme occupe 35 a 45 % de la hauteur, pieds a 85 %)
const PZ = { office: [1.35, 1640], stand: [1.6, 1640], idea: [1.5, 1640], cheer: [1.5, 1640], walk: [1.5, 1640], redflag: [1.05, 1640], puppet: [1.15, 1640], phone: [1.05, 1640], talk: [1.25, 1640], argue: [1.25, 1640], hug: [1.25, 1640], walkaway: [1.2, 1640], wall: [1.15, 1640], fight: [1.2, 1640], grind: [1.2, 1600], desk: [1.15, 1640], chains: [1.2, 1640], boss: [1.1, 1600], gap: [1.05, 1600], clock: [1.2, 1600], ladder: [1.1, 1620], crowd: [1.1, 1600] };
const CAP_PRO = () => `#caption{top:40%;font-weight:900;color:#fff;-webkit-text-stroke:1.1rem ${BR.bg0};font-size:4.8rem} #caption span.on{color:${BR.highlight}}`;
const CAP = {   // sous-titres accordes a chaque variante (la page de rendu les affiche en HTML)
  pro: '',
  paper: '#caption{font-family:"Segoe Print","Ink Free","Comic Sans MS",cursive;font-weight:700;color:#1b1b1b;-webkit-text-stroke:0;text-shadow:none;font-size:4.8rem} #caption span.on{color:#d9372b}',
  tv: '#caption{font-family:"Courier New",monospace;text-transform:uppercase;font-size:4.4rem;letter-spacing:.1rem;-webkit-text-stroke:.9rem #12082e} #caption span.on{color:#7dff9b}',
  dark: '#caption{color:#e4e6ea;-webkit-text-stroke:1rem #000;font-size:5rem} #caption span.on{color:#ff3b3b}',
  meme: '#caption{top:5%;font-family:Impact,"Arial Black",sans-serif;font-weight:400;text-transform:uppercase;font-size:6.8rem;line-height:1.05;letter-spacing:.06rem;-webkit-text-stroke:1.5rem #000;width:52rem} #caption span.on{color:#ffe600}',
};

export function createStage(canvas, sb) {
  const ctx = canvas.getContext('2d');
  SB = sb;
  if (sb.variant === 'pro') BR = { ...DEFAULT_BRAND, ...(sb.brand || {}), character: { ...DEFAULT_BRAND.character, ...((sb.brand || {}).character || {}) } };
  setVariant(['paper', 'tv', 'dark', 'meme', 'pro'].includes(sb.variant) ? sb.variant : null);
  if (V.name) { const st = document.createElement('style'); st.textContent = V.name === 'pro' ? CAP_PRO() : CAP[V.name]; document.head.appendChild(st); }
  if (V.name === 'pro') setMotionTheme({ accents: [BR.accent, BR.highlight, shade(BR.accent, 0.4), shade(BR.accent, -0.2)], bar: shade(BR.color, -0.3), dim: shade(BR.accent, -0.3) }); else setMotionTheme(null);
  const ready = V.name === 'pro' && BR.logo ? new Promise((res) => { const im = new Image(); im.onload = () => { LOGO = im; res(); }; im.onerror = res; im.src = BR.logo; }) : null;
  const hud = createHud(sb);
  let cw = 1080, ch = 1920;
  let capEl = null;
  const ZOOM = { wide: 0.88, medium: 1, close: 1.28, side: 1.1, buddy: 1 };
  function resize(w, h) { cw = w; ch = h; canvas.width = w; canvas.height = h; }
  function renderAt(t) {
    t = clamp(t, 0, sb.duration); TT = t;
    const si = sb.shots.findIndex((s) => t < s.end), idx = si === -1 ? sb.shots.length - 1 : si;
    const shot = sb.shots[idx];
    const lt = t - shot.start, dur = shot.end - shot.start;
    const def = shot.scene === 'idea' ? (lt > 1.2 ? 'happy' : 'thinking') : shot.scene === 'countdown' ? 'scared' : DEF_EMO[shot.scene];
    HERO = heroState(shot, idx, t, def); LT = lt;
    ctx.setTransform(ch / H, 0, 0, ch / H, (cw - (W * ch) / H) / 2, 0);
    const tv = V.name === 'tv';
    if (tv) { ctx.save(); tvScreen(ctx); ctx.clip(); }
    if (V.name) variantBackdrop(ctx, idx, lt, t); else stickBackdrop(ctx);
    if (V.name === 'dark') darkLamp(ctx, t);
    const pro = V.name === 'pro', motion = pro && MOTION_LIST.includes(shot.scene) && !SCENES.includes(shot.scene);
    const kind = shot.scene === 'world' ? 'world' : !pro ? 'scene' : motion ? 'card' : shot.scene === 'countdown' ? 'count' : shot.scene === 'headline' ? 'head' : shot.scene === 'outro' ? 'out' : 'pro';
    if (kind === 'card' || kind === 'count' || kind === 'head') {   // carte en haut (8 a 38 %), titre ou compte a rebours ; grand bonhomme en bas (pieds a 85 %), sous-titres entre les deux
      ctx.save(); if (kind !== 'head') { const k = kind === 'card' ? 0.8 : 0.75, oy = kind === 'card' ? -130 : -100; ctx.translate(540, oy); ctx.scale(k, k); ctx.translate(-540, 0); }
      if (kind === 'card') drawMotion(ctx, shot.scene, shot.sceneArg || '', lt, dur, BR.accent); else S[shot.scene](ctx, lt, dur, shot);
      ctx.restore();
      const hk = idx % 3, hp = hk === 0 ? POSE.talk(t) : hk === 1 ? POSE.point(t) : POSE.present(t);
      ground(ctx, 1640, 0, 130, 950); fig(ctx, 540 + 8 * sin(t * 1.1), 1640, 2.1, hp);
    }
    ctx.save();
    let z = (ZOOM[shot.shot] || 1) * (1 + 0.035 * ease(lt / max(2, dur))), sx = 0, sy = 0, rot = 0;
    if (V.name === 'meme') {   // coups de zoom brusques : au debut du plan et a chaque phrase
      const ls = sb.lines.filter((l) => l.start <= t).reduce((m, l) => max(m, l.start), -9);
      z *= 1 + 0.2 * Math.exp(-lt * 9) + 0.1 * Math.exp(-(t - ls) * 8) * (ls > shot.start - 0.01 ? 1 : 0);
      const sk = Math.exp(-lt * 10); sx = hh(floor(t * 30)) * 30 * sk; sy = hh(floor(t * 30) + 9) * 30 * sk;
    }
    if (V.name === 'paper') { const k = floor(t * 8); sx = hh(k * 3) * 3; sy = hh(k * 3 + 1) * 3; rot = hh(k * 3 + 2) * 0.004; }   // le dessin "boue" comme un trace a la main
    if (tv) z *= 0.94;
    if (kind === 'pro') { const [Z, G2] = PZ[shot.scene] || [1.3, 1640], zb = Z * (1 + 0.03 * ease(lt / max(2, dur))); ctx.translate(540, G2); ctx.scale(zb, zb); ctx.translate(-540, -GY); }
    else { ctx.translate(540 + sx, 900 + sy); ctx.rotate(rot); ctx.scale(z, z); ctx.translate(-540, -900); }
    if (kind === 'world') { ctx.restore(); ctx.save(); const wr = drawWorld(ctx, shot.sceneArg || '', lt, dur, { fig, POSE, stateFor, lookOf, label, drawMotion, words: sb.lines.filter((l2) => l2.shot === idx).flatMap((l2) => l2.words || []).map((q2) => ({ w: q2.w, s: q2.s - shot.start, e: q2.e - shot.start })), bodyOf: (l) => shade(ACC[l], -0.1), accent: BR.accent, skin: (BR.character || {}).skin, body: (BR.character || {}).body, gold: GOLD, red: RED, outline: (BR.character || {}).outline, idx, TT }); capEl ||= document.getElementById('caption'); if (capEl) capEl.style.top = (wr.captionY * 100).toFixed(1) + '%'; }   // monde du stickman : decor, camera, acteurs (world.js)
    if (kind !== 'world') { capEl ||= document.getElementById('caption'); if (capEl) capEl.style.top = ''; }   // hors du monde : position du style
    if (kind === 'scene' || kind === 'pro' || kind === 'out') (S[shot.scene] || S.stand)(ctx, lt, dur, shot);
    ctx.restore();
    if (V.name === 'dark') darkVignette(ctx);
    const flash = 1 - clamp(lt / (V.name === 'meme' ? 0.1 : 0.18));
    const prevS = idx > 0 ? sb.shots[idx - 1] : null, setOf = (sh2) => String(sh2 && sh2.sceneArg || '').trim().split(/[\s;]+/)[0];
    const worldCut = kind === 'world' && prevS && prevS.scene === 'world';   // raccord dans le monde : coupe franche (meme decor) ou file (autre decor), jamais le volet
    if (worldCut && setOf(prevS) !== setOf(shot) && lt < 0.25) { const q = 1 - lt / 0.25, sn = document.createElement('canvas'); sn.width = ctx.canvas.width; sn.height = ctx.canvas.height; sn.getContext('2d').drawImage(ctx.canvas, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.25 * q; for (let k2 = -3; k2 <= 3; k2++) if (k2) ctx.drawImage(sn, k2 * 14 * q, 0); ctx.restore(); }
    else if (V.name === 'pro' && idx > 0 && lt < 0.32 && !worldCut) {   // transition : volet aux couleurs de la chaine
      const q = ease(lt / 0.32), x0 = q * (W + 520) - 120; ctx.fillStyle = BR.accent; ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(W + 800, 0); ctx.lineTo(W + 800, H); ctx.lineTo(x0 - 260, H); ctx.closePath(); ctx.fill();
      ctx.fillStyle = BR.color; ctx.beginPath(); ctx.moveTo(x0 + 70, 0); ctx.lineTo(W + 800, 0); ctx.lineTo(W + 800, H); ctx.lineTo(x0 - 190, H); ctx.closePath(); ctx.fill();
    } else if (flash > 0 && idx > 0 && V.name !== 'pro') { ctx.fillStyle = V.name === 'meme' ? `rgba(255,255,255,${flash * 0.7})` : V.name === 'paper' ? `rgba(247,242,230,${flash * 0.9})` : `rgba(13,14,19,${flash * 0.85})`; ctx.fillRect(-W, 0, W * 3, H); }
    if (tv) { tvPost(ctx, canvas, ch, t); ctx.restore(); tvBezel(ctx); }
    hud.update(t, shot);
  }
  return { renderAt, resize, ready };
}
