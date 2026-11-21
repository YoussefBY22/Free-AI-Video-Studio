// Style "story" : histoire illustree. Parchemin, encre et hachures de gravure, typographie de livre ancien.
// Chaque plan est une planche : titre, date, portrait, carte, frise, vignette, citation ou image encadree.
import { createHud } from '/hud.js';

const W = 1080, H = 1920, CX = 540;
const INK = '#2a1c11', OCHRE = '#8f2f1a', GOLD = '#b0832a', SEA = '#5f7f86', PAPER = '#ead9b0', SHADE = '#cdb27c';
const SERIF = '"Palatino Linotype", "Book Antiqua", Georgia, serif';
const { sin, cos, abs, max, min, PI, floor } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const back = (x) => { x = clamp(x); return 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; };
const parts = (arg) => String(arg || '').split(';').map((s) => s.trim()).filter(Boolean);
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export const SCENES = ['title', 'date', 'number', 'portrait', 'map', 'timeline', 'scene', 'quote', 'image'];
const IMG = {};

function wrap(ctx, str, maxW) {
  const lines = []; let cur = '';
  for (const w of String(str).split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines;
}
function txt(ctx, str, x, y, size, o = {}) {
  ctx.save(); ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = o.color || INK; ctx.globalAlpha *= o.alpha ?? 1;
  let lines; const set = () => { ctx.font = `${o.italic ? 'italic ' : ''}${o.weight || 700} ${size}px ${SERIF}`; lines = o.maxW ? wrap(ctx, str, o.maxW) : [String(str)]; };
  set(); while (((o.maxLines && lines.length > o.maxLines) || (o.maxW && lines.some((l) => ctx.measureText(l).width > o.maxW))) && size > 30) { size -= 6; set(); }
  const lh = size * 1.2;
  lines.forEach((l, i) => ctx.fillText(l, x, y + (i - (lines.length - 1) / 2) * lh));
  ctx.restore();
  return lines.length * lh;
}
function hatch(ctx, x, y, w, h, gap = 14, slant = 1, color = INK, alpha = 0.45) {   // hachures de gravure dans la zone de decoupe en cours
  ctx.save(); ctx.strokeStyle = color; ctx.globalAlpha *= alpha; ctx.lineWidth = 2.5; ctx.beginPath();
  for (let d = -h; d < w + h; d += gap) { ctx.moveTo(x + d, y); ctx.lineTo(x + d + slant * h, y + h); }
  ctx.stroke(); ctx.restore();
}
function flourish(ctx, y, w = 520, color = INK) {
  ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(CX - w / 2, y); ctx.lineTo(CX - 34, y); ctx.moveTo(CX + 34, y); ctx.lineTo(CX + w / 2, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(CX, y - 20); ctx.lineTo(CX + 20, y); ctx.lineTo(CX, y + 20); ctx.lineTo(CX - 20, y); ctx.closePath(); ctx.fill();
  for (const k of [-1, 1]) { ctx.beginPath(); ctx.arc(CX + k * (w / 2 + 12), y, 8, 0, PI * 2); ctx.fill(); }
  ctx.restore();
}

// ---------- vignettes gravees, dans une boite de 860 x 680 (sol vers y = 520) ----------
const V = {
  castle(c, t) {
    c.fillStyle = SHADE; c.beginPath(); c.moveTo(0, 520); c.quadraticCurveTo(430, 380, 860, 520); c.lineTo(860, 680); c.lineTo(0, 680); c.fill(); c.stroke();
    c.fillStyle = PAPER;
    for (const [x, w, top] of [[150, 110, 150], [600, 110, 190], [260, 340, 300]]) {
      c.beginPath(); c.rect(x, top, w, 520 - top); c.fill(); c.stroke();
      for (let i = 0; i < w / 44; i++) { c.beginPath(); c.rect(x + i * 44, top - 30, 24, 30); c.fill(); c.stroke(); }
      c.save(); c.beginPath(); c.rect(x + w * 0.6, top, w * 0.4, 520 - top); c.clip(); hatch(c, x, top, w, 520 - top, 12); c.restore();
    }
    c.fillStyle = INK; c.beginPath(); c.moveTo(390, 520); c.lineTo(390, 430); c.arc(430, 430, 40, PI, 0); c.lineTo(470, 520); c.fill();
    c.beginPath(); c.moveTo(205, 120); c.lineTo(205, 30); c.stroke();
    c.fillStyle = OCHRE; c.beginPath(); c.moveTo(205, 30); c.quadraticCurveTo(250, 20 + 14 * sin(t * 5), 300, 44 + 10 * sin(t * 5 + 1)); c.quadraticCurveTo(250, 70 + 14 * sin(t * 5), 205, 80); c.fill(); c.stroke();
  },
  ship(c, t) {
    c.fillStyle = PAPER; c.beginPath(); c.arc(690, 150, 70, 0, PI * 2); c.fill(); c.stroke();
    const bob = 14 * sin(t * 1.8);
    c.save(); c.translate(430, 430 + bob); c.rotate(0.03 * sin(t * 1.8 + 1));
    c.fillStyle = SHADE; c.beginPath(); c.moveTo(-230, -10); c.lineTo(250, -10); c.quadraticCurveTo(220, 90, 140, 100); c.lineTo(-150, 100); c.quadraticCurveTo(-220, 70, -230, -10); c.fill(); c.stroke();
    c.save(); c.clip(); hatch(c, -230, 30, 480, 80, 12); c.restore();
    c.beginPath(); c.moveTo(-30, -10); c.lineTo(-30, -360); c.moveTo(120, -10); c.lineTo(120, -260); c.stroke();
    c.fillStyle = PAPER; const bl = 30 + 14 * sin(t * 2.4);
    c.beginPath(); c.moveTo(-190, -330); c.lineTo(110, -330); c.quadraticCurveTo(110 + bl, -200, 110, -70); c.lineTo(-190, -70); c.quadraticCurveTo(-190 + bl, -200, -190, -330); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(50, -240); c.lineTo(230, -240); c.quadraticCurveTo(230 + bl, -150, 230, -60); c.lineTo(50, -60); c.quadraticCurveTo(50 + bl, -150, 50, -240); c.fill(); c.stroke();
    c.fillStyle = OCHRE; c.beginPath(); c.moveTo(-30, -360); c.lineTo(40 + 8 * sin(t * 6), -385); c.lineTo(-30, -410); c.fill();
    c.restore();
    c.strokeStyle = SEA; c.lineWidth = 6;
    for (let r = 0; r < 5; r++) { c.beginPath(); for (let x = -20; x <= 880; x += 20) { const y = 520 + r * 36 + 12 * sin(x * 0.03 + t * 2 + r); x < 0 ? c.moveTo(x, y) : c.lineTo(x, y); } c.stroke(); }
  },
  battle(c, t) {
    c.lineWidth = 6; for (let i = 0; i < 14; i++) { const x = 60 + i * 58, a = (i < 7 ? 0.18 : -0.18) + 0.03 * sin(t * 3 + i); c.beginPath(); c.moveTo(x, 560); c.lineTo(x + sin(a) * 330, 560 - 330); c.stroke(); }
    for (const k of [-1, 1]) {
      c.save(); c.translate(430, 330); c.rotate(k * (0.72 + 0.03 * sin(t * 5)));
      c.fillStyle = PAPER; c.lineWidth = 7; c.beginPath(); c.moveTo(-16, 150); c.lineTo(-16, -210); c.lineTo(0, -260); c.lineTo(16, -210); c.lineTo(16, 150); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = GOLD; c.fillRect(-70, 150, 140, 22); c.strokeRect(-70, 150, 140, 22); c.fillStyle = INK; c.fillRect(-12, 172, 24, 80);
      c.restore();
    }
    for (const k of [-1, 1]) { c.fillStyle = k < 0 ? OCHRE : SEA; c.lineWidth = 7; c.beginPath(); c.arc(430 + k * 290, 440, 92, 0, PI * 2); c.fill(); c.stroke(); c.fillStyle = PAPER; c.beginPath(); c.arc(430 + k * 290, 440, 26, 0, PI * 2); c.fill(); c.stroke(); }
    c.lineWidth = 4; c.globalAlpha = 0.6; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(120 + i * 130, 600 + 10 * sin(t * 2 + i), 60, PI, 0); c.stroke(); } c.globalAlpha = 1;
  },
  city(c, t) {
    c.fillStyle = PAPER;
    const B = [[40, 150, 300], [200, 90, 220, 'tower'], [300, 220, 330, 'dome'], [540, 80, 200, 'tower'], [630, 190, 310], [90, 100, 380]];
    for (const [x, w, top, kind] of B) {
      c.beginPath(); c.rect(x, top, w, 520 - top); c.fill(); c.stroke();
      c.save(); c.beginPath(); c.rect(x + w * 0.65, top, w * 0.35, 520 - top); c.clip(); hatch(c, x, top, w, 520 - top, 11); c.restore();
      if (kind === 'dome') { c.beginPath(); c.arc(x + w / 2, top, w * 0.42, PI, 0); c.fill(); c.stroke(); c.beginPath(); c.moveTo(x + w / 2, top - w * 0.42); c.lineTo(x + w / 2, top - w * 0.42 - 50); c.stroke(); }
      if (kind === 'tower') { c.beginPath(); c.moveTo(x - 8, top); c.lineTo(x + w / 2, top - 110); c.lineTo(x + w + 8, top); c.closePath(); c.fill(); c.stroke(); }
      c.fillStyle = INK; for (let r = 0; r < 3; r++) c.fillRect(x + w / 2 - 9, top + 40 + r * 70, 18, 34); c.fillStyle = PAPER;
    }
    c.fillStyle = SHADE; c.fillRect(0, 520, 860, 160); c.strokeRect(-10, 520, 880, 170);
    for (let i = 0; i < 4; i++) { const x = (150 + i * 190 + t * 40) % 900, y = 90 + 30 * sin(i * 2 + t); c.beginPath(); c.moveTo(x - 22, y); c.quadraticCurveTo(x - 10, y - 16, x, y); c.quadraticCurveTo(x + 10, y - 16, x + 22, y); c.stroke(); }
  },
  desert(c, t) {
    c.fillStyle = GOLD; c.beginPath(); c.arc(660, 170, 80, 0, PI * 2); c.fill(); c.stroke();
    for (let i = 0; i < 14; i++) { const a = (i / 14) * PI * 2 + t * 0.2; c.beginPath(); c.moveTo(660 + cos(a) * 100, 170 + sin(a) * 100); c.lineTo(660 + cos(a) * 140, 170 + sin(a) * 140); c.stroke(); }
    for (const [y, amp, col] of [[430, 60, PAPER], [500, 40, SHADE], [580, 30, PAPER]]) { c.fillStyle = col; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= 860; x += 20) c.lineTo(x, y + amp * sin(x * 0.008 + y)); c.lineTo(860, 680); c.lineTo(0, 680); c.fill(); c.stroke(); }
    c.lineWidth = 12; c.beginPath(); c.moveTo(180, 470); c.quadraticCurveTo(200, 330, 170, 220); c.stroke(); c.lineWidth = 7;
    for (let i = 0; i < 6; i++) { const a = -PI / 2 + (i - 2.5) * 0.55 + 0.05 * sin(t * 2 + i); c.beginPath(); c.moveTo(170, 220); c.quadraticCurveTo(170 + cos(a) * 90, 220 + sin(a) * 90 - 30, 170 + cos(a) * 150, 220 + sin(a) * 110 + 30); c.stroke(); }
    c.fillStyle = INK; for (let i = 0; i < 5; i++) { const x = 420 + i * 70 + ((t * 12) % 70); c.beginPath(); c.ellipse(x, 455, 22, 13, 0, 0, PI * 2); c.fill(); c.fillRect(x - 14, 455, 5, 26); c.fillRect(x + 10, 455, 5, 26); c.fillRect(x + 16, 432, 6, 22); }
  },
  temple(c) {
    c.fillStyle = PAPER; for (let i = 0; i < 3; i++) { c.beginPath(); c.rect(90 - i * 30, 480 + i * 34, 680 + i * 60, 34); c.fill(); c.stroke(); }
    for (let i = 0; i < 6; i++) { const x = 130 + i * 110; c.beginPath(); c.rect(x, 230, 56, 250); c.fill(); c.stroke(); c.save(); c.beginPath(); c.rect(x + 34, 230, 22, 250); c.clip(); hatch(c, x, 230, 56, 250, 9); c.restore(); c.beginPath(); c.rect(x - 10, 214, 76, 18); c.fill(); c.stroke(); }
    c.beginPath(); c.rect(100, 180, 660, 34); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(90, 180); c.lineTo(430, 50); c.lineTo(770, 180); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = GOLD; c.beginPath(); c.arc(430, 130, 26, 0, PI * 2); c.fill(); c.stroke();
  },
  pyramid(c, t) {
    c.fillStyle = GOLD; c.beginPath(); c.arc(150, 150, 66, 0, PI * 2); c.fill(); c.stroke();
    for (const [x, w, hh] of [[560, 300, 250], [60, 360, 300], [300, 480, 400]]) {
      c.fillStyle = PAPER; c.beginPath(); c.moveTo(x, 520); c.lineTo(x + w / 2, 520 - hh); c.lineTo(x + w, 520); c.closePath(); c.fill(); c.stroke();
      c.save(); c.beginPath(); c.moveTo(x + w / 2, 520 - hh); c.lineTo(x + w, 520); c.lineTo(x + w * 0.62, 520); c.closePath(); c.clip(); hatch(c, x, 520 - hh, w, hh, 11); c.restore();
    }
    c.fillStyle = SHADE; c.fillRect(0, 520, 860, 160); c.strokeRect(-10, 520, 880, 170);
    c.lineWidth = 3; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(40 + i * 95, 560 + (i % 3) * 30); c.lineTo(100 + i * 95, 560 + (i % 3) * 30 + 4 * sin(t + i)); c.stroke(); }
  },
  village(c, t) {
    c.fillStyle = SHADE; c.beginPath(); c.moveTo(0, 520); c.quadraticCurveTo(430, 440, 860, 520); c.lineTo(860, 680); c.lineTo(0, 680); c.fill(); c.stroke();
    for (const [x, w, hh] of [[90, 210, 150], [340, 250, 190], [630, 170, 130]]) {
      c.fillStyle = PAPER; c.beginPath(); c.rect(x, 500 - hh, w, hh); c.fill(); c.stroke();
      c.fillStyle = OCHRE; c.beginPath(); c.moveTo(x - 24, 500 - hh); c.lineTo(x + w / 2, 500 - hh - 110); c.lineTo(x + w + 24, 500 - hh); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = INK; c.fillRect(x + w / 2 - 22, 500 - 80, 44, 80); c.fillRect(x + 26, 500 - hh + 30, 34, 34);
      c.lineWidth = 5; for (let i = 0; i < 4; i++) { const u = (t * 0.35 + i / 4) % 1; c.globalAlpha = 1 - u; c.beginPath(); c.arc(x + w * 0.75 + 30 * sin(u * 6 + x), 500 - hh - 120 - u * 190, 16 + u * 26, 0, PI * 2); c.stroke(); } c.globalAlpha = 1; c.lineWidth = 7;
    }
  },
  crown(c, t) {
    for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2 + t * 0.25; c.lineWidth = 5; c.beginPath(); c.moveTo(430 + cos(a) * 250, 320 + sin(a) * 250); c.lineTo(430 + cos(a) * 330, 320 + sin(a) * 330); c.stroke(); }
    c.lineWidth = 8; c.fillStyle = GOLD; c.beginPath(); c.moveTo(220, 440); c.lineTo(190, 220); c.lineTo(310, 330); c.lineTo(430, 170); c.lineTo(550, 330); c.lineTo(670, 220); c.lineTo(640, 440); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = OCHRE; c.fillRect(220, 440, 420, 60); c.strokeRect(220, 440, 420, 60);
    for (const [x, y] of [[190, 220], [430, 170], [670, 220]]) { c.fillStyle = PAPER; c.beginPath(); c.arc(x, y, 24, 0, PI * 2); c.fill(); c.stroke(); }
    for (let i = 0; i < 5; i++) { c.fillStyle = i % 2 ? SEA : PAPER; c.beginPath(); c.arc(270 + i * 80, 470, 16, 0, PI * 2); c.fill(); c.stroke(); }
  },
  book(c, t) {
    c.fillStyle = PAPER; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(430, 180); c.quadraticCurveTo(430 + k * 180, 130, 430 + k * 350, 190); c.lineTo(430 + k * 350, 520); c.quadraticCurveTo(430 + k * 180, 460, 430, 510); c.closePath(); c.fill(); c.stroke(); c.lineWidth = 3; for (let r = 0; r < 7; r++) { c.beginPath(); c.moveTo(430 + k * 40, 230 + r * 38); c.quadraticCurveTo(430 + k * 180, 196 + r * 38, 430 + k * 310, 236 + r * 38); c.stroke(); } c.lineWidth = 7; }
    c.save(); c.translate(600 + 20 * sin(t * 2), 250 + 10 * cos(t * 2)); c.rotate(-0.7); c.fillStyle = PAPER; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(50, -170, 10, -330); c.quadraticCurveTo(-50, -170, 0, 0); c.fill(); c.stroke(); c.restore();
  },
};
V.sea = V.ship; V.war = V.battle; V.town = V.city; V.palace = V.castle; V.rome = V.temple; V.egypt = V.pyramid;

// ---------- planches ----------
const S = {
  title(ctx, lt, dur, arg, t) {
    const [a, b] = parts(arg), k = ease(lt / 0.6);
    flourish(ctx, 420, 560 * k, OCHRE); flourish(ctx, 960, 560 * k, OCHRE);
    txt(ctx, (a || '').toUpperCase(), CX, 640, 104, { maxW: 860, maxLines: 4, alpha: ease((lt - 0.2) / 0.6), weight: 900 });
    if (b) txt(ctx, b, CX, 1050, 52, { maxW: 800, italic: true, weight: 400, alpha: ease((lt - 0.8) / 0.5), color: OCHRE });
  },
  date(ctx, lt, dur, arg) {
    const [year, cap] = parts(arg), k = back(lt / 0.5);
    ctx.save(); ctx.globalAlpha = 0.13 * ease(lt / 0.5); ctx.strokeStyle = INK; ctx.lineWidth = 5; for (const r of [300, 350, 362]) { ctx.beginPath(); ctx.arc(CX, 600, r, 0, PI * 2); ctx.stroke(); } ctx.restore();
    ctx.save(); ctx.translate(CX, 600); ctx.scale(k, k); txt(ctx, year || '', 0, 0, 250, { color: OCHRE, weight: 900, maxW: 940, maxLines: 1 }); ctx.restore();
    flourish(ctx, 800, 440 * ease((lt - 0.4) / 0.5));
    if (cap) txt(ctx, cap, CX, 930, 62, { maxW: 840, maxLines: 3, italic: true, weight: 600, alpha: ease((lt - 0.7) / 0.5) });
  },
  number(ctx, lt, dur, arg) {
    const [val, cap] = parts(arg), m = String(val || '').replace(/,/g, '').match(/-?\d+(\.\d+)?/), e = 1 - (1 - clamp((lt - 0.2) / max(0.9, min(1.8, dur - 0.9)))) ** 3;
    const shown = m ? String(val).replace(/,/g, '').replace(m[0], Math.round(parseFloat(m[0]) * e).toLocaleString('en-US')) : val || '';
    txt(ctx, shown, CX, 600, 210, { weight: 900, maxW: 940, maxLines: 1 });
    flourish(ctx, 790, 440, OCHRE);
    if (cap) txt(ctx, cap, CX, 920, 62, { maxW: 840, maxLines: 3, italic: true, weight: 600, alpha: ease((lt - 0.6) / 0.5), color: OCHRE });
  },
  // medaillon : une silhouette (aucun visage invente), avec une coiffe au choix : crown, helmet, turban, scholar, hat
  portrait(ctx, lt, dur, arg, t) {
    const [name, role, kind] = parts(arg), k = ease(lt / 0.6), hd = (kind || '').toLowerCase();
    ctx.save(); ctx.globalAlpha = k; ctx.translate(CX, 560); ctx.scale(0.94 + 0.06 * k, 0.94 + 0.06 * k);
    ctx.fillStyle = SHADE; ctx.strokeStyle = INK; ctx.lineWidth = 12; ctx.beginPath(); ctx.ellipse(0, 0, 300, 370, 0, 0, PI * 2); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.clip(); hatch(ctx, -300, -370, 600, 740, 13, 0.6, INK, 0.3);
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(0, 400, 290, 260, 0, 0, PI * 2); ctx.fill();   // epaules
    ctx.beginPath(); ctx.rect(-50, 60, 100, 120); ctx.fill(); ctx.beginPath(); ctx.ellipse(0, -50, 120, 150, 0, 0, PI * 2); ctx.fill();   // cou, tete
    if (hd === 'crown') { ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-120, -160); ctx.lineTo(-135, -290); ctx.lineTo(-65, -220); ctx.lineTo(0, -310); ctx.lineTo(65, -220); ctx.lineTo(135, -290); ctx.lineTo(120, -160); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else if (hd === 'helmet') { ctx.beginPath(); ctx.arc(0, -90, 140, PI, 0); ctx.fill(); ctx.fillRect(-140, -92, 280, 34); ctx.fillStyle = OCHRE; ctx.beginPath(); ctx.moveTo(-14, -230); ctx.quadraticCurveTo(60, -330, 130, -250); ctx.quadraticCurveTo(60, -270, 14, -220); ctx.fill(); }
    else if (hd === 'turban') { ctx.fillStyle = PAPER; ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(0, -170, 150, 96, 0, 0, PI * 2); ctx.fill(); ctx.stroke(); for (const d of [-60, 0, 60]) { ctx.beginPath(); ctx.moveTo(-140, -170 + d * 0.5); ctx.quadraticCurveTo(0, -250 + d, 140, -170 + d * 0.3); ctx.stroke(); } }
    else if (hd === 'scholar') { ctx.beginPath(); ctx.ellipse(0, 90, 96, 130, 0, 0, PI); ctx.fill(); ctx.fillRect(-150, -210, 300, 30); ctx.fillRect(-90, -190, 180, 40); }
    else if (hd === 'hat') { ctx.fillRect(-170, -170, 340, 26); ctx.fillRect(-100, -310, 200, 150); }
    ctx.restore();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(0, 0, 324, 394, 0, 0, PI * 2); ctx.stroke();
    ctx.restore();
    const a = ease((lt - 0.5) / 0.5);
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = OCHRE; ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(150, 960); ctx.lineTo(930, 960); ctx.lineTo(900, 1010); ctx.lineTo(930, 1060); ctx.lineTo(150, 1060); ctx.lineTo(180, 1010); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    txt(ctx, (name || '').toUpperCase(), CX, 1012, 56, { color: PAPER, weight: 900, maxW: 700, maxLines: 1, alpha: a });
    if (role) txt(ctx, role, CX, 1120, 46, { italic: true, weight: 500, maxW: 820, maxLines: 2, alpha: ease((lt - 0.8) / 0.5) });
  },
  // carte ancienne : terres, mer hachuree, rose des vents, et un trajet en pointilles entre les lieux nommes
  map(ctx, lt, dur, arg, t, idx) {
    const places = parts(arg).slice(0, 4), r = rng(idx * 53 + 9);
    ctx.save(); ctx.beginPath(); ctx.rect(90, 230, 900, 920); ctx.clip();
    ctx.strokeStyle = SEA; ctx.lineWidth = 3; ctx.globalAlpha = 0.5; for (let y = 250; y < 1150; y += 30) { ctx.beginPath(); for (let x = 90; x <= 990; x += 30) { const yy = y + 6 * sin(x * 0.04 + y + t * 0.8); x === 90 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy); } ctx.stroke(); } ctx.globalAlpha = 1;
    for (const [cx, cy, rad] of [[300, 430, 250], [760, 600, 270], [380, 980, 230]]) {
      ctx.fillStyle = PAPER; ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.beginPath();
      for (let i = 0; i <= 14; i++) { const a = (i / 14) * PI * 2, rr = rad * (0.72 + 0.4 * r()), x = cx + cos(a) * rr, y = cy + sin(a) * rr * 0.8; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.save(); ctx.clip(); hatch(ctx, cx - rad, cy - rad, rad * 2, rad * 2, 22, 0.4, INK, 0.16); ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.strokeRect(90, 230, 900, 920); ctx.lineWidth = 3; ctx.strokeRect(108, 248, 864, 884);
    ctx.save(); ctx.translate(850, 1010); ctx.strokeStyle = INK; ctx.fillStyle = OCHRE; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 76, 0, PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2 - PI / 2, len = i % 2 ? 46 : 96; ctx.beginPath(); ctx.moveTo(cos(a - 0.22) * 16, sin(a - 0.22) * 16); ctx.lineTo(cos(a) * len, sin(a) * len); ctx.lineTo(cos(a + 0.22) * 16, sin(a + 0.22) * 16); ctx.closePath(); i % 2 ? ctx.stroke() : ctx.fill(); }
    ctx.restore(); txt(ctx, 'N', 850, 890, 40, { weight: 900 });
    const P = [[260, 940], [430, 520], [730, 720], [800, 380]].slice(0, max(1, places.length));
    const total = P.length - 1, go = clamp((lt - 0.5) / max(1, dur - 1.6)) * total;
    ctx.setLineDash([18, 16]); ctx.strokeStyle = OCHRE; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]);
    let hx = P[0][0], hy = P[0][1];
    for (let i = 0; i < total; i++) { const k = clamp(go - i); if (k <= 0) break; const mx = (P[i][0] + P[i + 1][0]) / 2 - 70, my = (P[i][1] + P[i + 1][1]) / 2 - 50; for (let u = 0.05; u <= k + 1e-6; u += 0.05) { hx = (1 - u) ** 2 * P[i][0] + 2 * u * (1 - u) * mx + u * u * P[i + 1][0]; hy = (1 - u) ** 2 * P[i][1] + 2 * u * (1 - u) * my + u * u * P[i + 1][1]; ctx.lineTo(hx, hy); } }
    ctx.stroke(); ctx.setLineDash([]);
    places.forEach((name, i) => { const a = i === 0 ? ease(lt / 0.4) : ease((go - (i - 1) - 0.75) / 0.25); if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = OCHRE; ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(P[i][0], P[i][1], 20, 0, PI * 2); ctx.fill(); ctx.stroke(); ctx.restore(); txt(ctx, name, P[i][0], P[i][1] - 54, 44, { weight: 900, alpha: a, maxW: 420, maxLines: 2 }); });
    if (total > 0 && go < total) { ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(hx, hy, 15 + 4 * sin(t * 8), 0, PI * 2); ctx.fill(); }
  },
  timeline(ctx, lt, dur, arg) {
    const ev = parts(arg).slice(0, 5).map((p) => { const i = p.indexOf('='); return i < 0 ? [p, ''] : [p.slice(0, i).trim(), p.slice(i + 1).trim()]; });
    const y0 = 330, y1 = 1090, gap = (y1 - y0) / max(1, ev.length - 1 || 1), step = max(0.35, (dur - 1.2) / max(1, ev.length));
    ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(230, y0 - 50); ctx.lineTo(230, y0 - 50 + (y1 - y0 + 100) * ease(lt / max(0.8, dur - 1))); ctx.stroke();
    ev.forEach(([year, label], i) => {
      const a = back((lt - 0.3 - i * step) / 0.4); if (a <= 0) return; const y = ev.length === 1 ? (y0 + y1) / 2 : y0 + i * gap;
      ctx.save(); ctx.translate(230, y); ctx.scale(a, a); ctx.fillStyle = OCHRE; ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 30, 0, PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
      txt(ctx, year, 300, y - (label ? 30 : 0), 72, { align: 'left', color: OCHRE, weight: 900, alpha: clamp(a) });
      if (label) txt(ctx, label, 300, y + 40, 44, { align: 'left', weight: 600, italic: true, maxW: 680, maxLines: 2, alpha: clamp(a) });
    });
  },
  scene(ctx, lt, dur, arg, t) {
    const [kind, cap] = parts(arg), draw = V[(kind || '').toLowerCase()] || V.city, k = ease(lt / 0.5), z = 1 + 0.05 * (lt / max(2, dur));
    ctx.save(); ctx.globalAlpha = k; ctx.fillStyle = '#f3e7c6'; ctx.strokeStyle = INK; ctx.lineWidth = 10; ctx.beginPath(); ctx.roundRect(110, 290, 860, 680, 18); ctx.fill();
    ctx.save(); ctx.clip(); ctx.translate(540, 630); ctx.scale(z, z); ctx.translate(-430, -340);
    hatch(ctx, 0, 0, 860, 300, 26, 0.25, SEA, 0.22);   // ciel
    ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; draw(ctx, t);
    ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = 10; ctx.beginPath(); ctx.roundRect(110, 290, 860, 680, 18); ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = GOLD; ctx.beginPath(); ctx.roundRect(92, 272, 896, 716, 24); ctx.stroke();
    ctx.restore();
    if (cap) txt(ctx, cap, CX, 1080, 58, { maxW: 860, maxLines: 2, italic: true, weight: 600, alpha: ease((lt - 0.5) / 0.5) });
  },
  quote(ctx, lt, dur, arg) {
    const [q, who] = parts(arg), k = ease(lt / 0.6), hh = 560 * k;
    ctx.save(); ctx.fillStyle = '#f3e7c6'; ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.beginPath(); ctx.rect(150, 660 - hh / 2, 780, hh); ctx.fill(); ctx.stroke();
    for (const y of [660 - hh / 2, 660 + hh / 2]) { ctx.fillStyle = SHADE; ctx.beginPath(); ctx.roundRect(110, y - 34, 860, 68, 34); ctx.fill(); ctx.stroke(); for (const x of [110, 970]) { ctx.fillStyle = OCHRE; ctx.beginPath(); ctx.arc(x, y, 30, 0, PI * 2); ctx.fill(); ctx.stroke(); } }
    ctx.restore();
    txt(ctx, '“' + (q || '') + '”', CX, who ? 630 : 660, 62, { maxW: 680, maxLines: 6, italic: true, weight: 600, alpha: ease((lt - 0.5) / 0.6) });
    if (who) txt(ctx, '— ' + who.toUpperCase(), CX, 880, 38, { weight: 900, color: OCHRE, alpha: ease((lt - 1) / 0.5), maxW: 680, maxLines: 1 });
  },
  // une image de l'utilisateur (tableau, photo, carte) dans un cadre, teintee comme une vieille planche
  image(ctx, lt, dur, arg) {
    const [file, cap] = parts(arg), im = IMG[file], k = ease(lt / 0.5), z = 1 + 0.07 * (lt / max(2, dur));
    ctx.save(); ctx.globalAlpha = k; ctx.beginPath(); ctx.roundRect(110, 290, 860, 680, 14); ctx.fillStyle = SHADE; ctx.fill(); ctx.save(); ctx.clip();
    if (im) { const s = max(860 / im.width, 680 / im.height) * z; ctx.drawImage(im, 540 - (im.width * s) / 2, 630 - (im.height * s) / 2, im.width * s, im.height * s); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(214,188,130,.55)'; ctx.fillRect(110, 290, 860, 680); ctx.globalCompositeOperation = 'source-over'; }
    else txt(ctx, 'Image introuvable : ' + (file || ''), CX, 630, 40, { maxW: 760, maxLines: 3 });
    ctx.restore(); ctx.strokeStyle = INK; ctx.lineWidth = 12; ctx.beginPath(); ctx.roundRect(110, 290, 860, 680, 14); ctx.stroke(); ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(90, 270, 900, 720, 22); ctx.stroke(); ctx.restore();
    if (cap) txt(ctx, cap, CX, 1080, 54, { maxW: 860, maxLines: 2, italic: true, weight: 600, alpha: ease((lt - 0.5) / 0.5) });
  },
};

export function createStage(canvas, sb) {
  const ctx = canvas.getContext('2d');
  const hud = createHud(sb);
  let cw = 1080, ch = 1920;
  const names = new Set();
  for (const s of sb.shots) if (s.scene === 'image') { const f = parts(s.sceneArg)[0]; if (f) names.add(f); }
  const ready = Promise.all([...names].map((n) => new Promise((res) => { const im = new Image(); im.onload = () => { IMG[n] = im; res(); }; im.onerror = res; im.src = '/images/' + encodeURIComponent(n); })));
  const stains = (() => { const r = rng(4242); return Array.from({ length: 26 }, () => [r() * W, r() * H, 40 + r() * 190, 0.03 + r() * 0.05]); })();
  function resize(w, h) { cw = w; ch = h; canvas.width = w; canvas.height = h; }
  function renderAt(t) {
    t = clamp(t, 0, sb.duration);
    const si = sb.shots.findIndex((s) => t < s.end), idx = si === -1 ? sb.shots.length - 1 : si, shot = sb.shots[idx];
    const lt = t - shot.start, dur = shot.end - shot.start;
    ctx.setTransform(ch / H, 0, 0, ch / H, (cw - (W * ch) / H) / 2, 0);
    const g = ctx.createRadialGradient(CX, 800, 200, CX, 900, 1300); g.addColorStop(0, '#efe0b8'); g.addColorStop(1, '#c9ad73'); ctx.fillStyle = g; ctx.fillRect(-W, 0, W * 3, H);
    for (const [x, y, r, a] of stains) { ctx.fillStyle = `rgba(110,74,28,${a})`; ctx.beginPath(); ctx.arc(x, y, r, 0, PI * 2); ctx.fill(); }
    ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.strokeRect(36, 130, 1008, 1100); ctx.lineWidth = 2; ctx.strokeRect(50, 144, 980, 1072);
    for (const [x, y] of [[36, 130], [1044, 130], [36, 1230], [1044, 1230]]) { ctx.fillStyle = OCHRE; ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x + 16, y); ctx.lineTo(x, y + 16); ctx.lineTo(x - 16, y); ctx.fill(); }
    const fade = idx < sb.shots.length - 1 ? 1 - ease((lt - (dur - 0.18)) / 0.18) : 1;   // la page tourne en fondu
    ctx.save(); ctx.globalAlpha = fade;
    (S[shot.scene] || S.title)(ctx, lt, dur, shot.scene ? shot.sceneArg || '' : sb.title || '', t, idx);
    ctx.restore();
    hud.update(t, shot);
  }
  return { renderAt, resize, ready };
}
