// Style "motion" : motion design 2D (texte anime, chiffres, graphiques, icones). Tout est fonction du temps.
import { createHud } from '/hud.js';

const W = 1080, H = 1920, CX = 540;
let DIM = '#8b90b5', BAR = '#3b4380';
const INK = '#f4f5fb', BG0 = '#0a0e24', BG1 = '#151b40', RED = '#ff6b6b', GREEN = '#5df2a0';
const ACCENTS = ['#ffd83d', '#5df2a0', '#7fb0ff', '#ff7ab6', '#ff9f43'];
let PAL = ACCENTS;
// Couleurs d'une chaine (style stick pro) : accents, barres, axes. Sans argument : retour aux couleurs d'origine.
export function setMotionTheme(t) { PAL = t?.accents || ACCENTS; BAR = t?.bar || '#3b4380'; DIM = t?.dim || '#8b90b5'; }
const { sin, cos, abs, max, min, PI, floor } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const back = (x) => { x = clamp(x); return 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; };
const lerp = (a, b, k) => a + (b - a) * k;
const FONT = '"Segoe UI", Arial, sans-serif';
const parts = (arg) => String(arg || '').split(';').map((s) => s.trim()).filter(Boolean);

export const SCENES = ['big', 'stat', 'bars', 'versus', 'list', 'icons', 'flow', 'cycle', 'phone', 'quote', 'grow', 'ring', 'image', 'carousel', 'mix', 'verse'];
const IMG = {};   // images de l'utilisateur (dossier images/), chargees avant le rendu
const isImg = (s) => /\.(png|jpe?g|webp|gif)$/i.test(s);
function picture(ctx, name, x, y, w, h, r = 30) {
  const im = IMG[name];
  ctx.save(); ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, r); ctx.clip();
  if (im) { const k = max(w / im.width, h / im.height); ctx.drawImage(im, x - (im.width * k) / 2, y - (im.height * k) / 2, im.width * k, im.height * k); }
  else { ctx.fillStyle = '#262c5e'; ctx.fillRect(x - w / 2, y - h / 2, w, h); text(ctx, name, x, y, 34, DIM, { maxW: w - 30, weight: 700 }); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, r); ctx.stroke();
}

// ---------- texte ----------
function setFont(ctx, size, weight = 900) { ctx.font = `${weight} ${size}px ${FONT}`; }
function wrap(ctx, str, maxW) {
  const lines = []; let cur = '';
  for (const w of String(str).split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines;
}
function text(ctx, str, x, y, size, color, o = {}) {
  ctx.save(); setFont(ctx, size, o.weight || 900); ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle'; ctx.globalAlpha *= o.alpha ?? 1;
  const lines = o.maxW ? wrap(ctx, str, o.maxW) : [String(str)], lh = size * 1.14;
  lines.forEach((l, i) => { ctx.fillStyle = color; ctx.fillText(l, x, y + (i - (lines.length - 1) / 2) * lh); });
  ctx.restore();
  return lines.length * lh;
}
function card(ctx, x, y, w, h, fill, stroke, r = 28) { ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 5; ctx.stroke(); } }
function num(s) { const m = String(s).replace(/,/g, '').match(/-?\d+(\.\d+)?/); if (!m) return null; const i = String(s).replace(/,/g, '').indexOf(m[0]); return { v: parseFloat(m[0]), pre: String(s).replace(/,/g, '').slice(0, i), suf: String(s).replace(/,/g, '').slice(i + m[0].length), dec: (m[1] || '').length ? 1 : 0 }; }
const fmt = (v, dec) => (dec ? v.toFixed(1) : Math.round(v).toLocaleString('en-US'));

// ---------- icones (dessins vectoriels simples, dans un carre de 200) ----------
function icon(ctx, name, x, y, s, col) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 200, s / 200); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 16; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const P = (pts, close, fill) => { ctx.beginPath(); pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); if (close) ctx.closePath(); fill ? ctx.fill() : ctx.stroke(); };
  const C = (cx, cy, r, fill) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, PI * 2); fill ? ctx.fill() : ctx.stroke(); };
  switch ({ time: 'clock', growth: 'chart', love: 'heart', mobile: 'phone', person: 'user', people: 'user', yes: 'check', no: 'cross', goal: 'target', cash: 'money', dollar: 'money', security: 'lock', light: 'idea', bulb: 'idea' }[name] || name) {
    case 'money': C(0, 0, 80); ctx.font = `900 110px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', 0, 6); break;
    case 'clock': C(0, 0, 80); P([[0, -46], [0, 0], [34, 22]]); break;
    case 'rocket': P([[0, -90], [38, -20], [38, 40], [-38, 40], [-38, -20]], true); P([[-38, 20], [-74, 62], [-38, 50]], true, true); P([[38, 20], [74, 62], [38, 50]], true, true); C(0, -18, 15, true); P([[-16, 58], [0, 92], [16, 58]], true, true); break;
    case 'idea': C(0, -18, 62); P([[-26, 56], [26, 56]]); P([[-18, 80], [18, 80]]); break;
    case 'heart': ctx.beginPath(); ctx.moveTo(0, 70); ctx.bezierCurveTo(-110, -10, -60, -96, 0, -40); ctx.bezierCurveTo(60, -96, 110, -10, 0, 70); ctx.fill(); break;
    case 'phone': ctx.beginPath(); ctx.roundRect(-48, -88, 96, 176, 18); ctx.stroke(); P([[-12, 64], [12, 64]]); break;
    case 'chart': P([[-80, 80], [80, 80]]); ctx.fillRect(-64, 20, 34, 52); ctx.fillRect(-17, -22, 34, 94); ctx.fillRect(30, -72, 34, 144); break;
    case 'lock': ctx.beginPath(); ctx.roundRect(-58, -12, 116, 96, 14); ctx.fill(); ctx.beginPath(); ctx.arc(0, -16, 38, PI, 0); ctx.stroke(); break;
    case 'star': P(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 38 : 88, a = (i / 10) * PI * 2 - PI / 2; return [cos(a) * r, sin(a) * r]; }), true, true); break;
    case 'user': C(0, -40, 36, true); ctx.beginPath(); ctx.arc(0, 86, 72, PI, 0); ctx.fill(); break;
    case 'check': P([[-62, 4], [-18, 50], [66, -44]]); break;
    case 'cross': P([[-54, -54], [54, 54]]); P([[54, -54], [-54, 54]]); break;
    case 'fire': ctx.beginPath(); ctx.moveTo(0, -92); ctx.bezierCurveTo(70, -20, 76, 30, 40, 66); ctx.bezierCurveTo(10, 96, -50, 92, -58, 40); ctx.bezierCurveTo(-64, 4, -30, -10, -24, -44); ctx.bezierCurveTo(-6, -30, 4, -50, 0, -92); ctx.fill(); break;
    case 'target': C(0, 0, 82); C(0, 0, 48); C(0, 0, 14, true); break;
    default: C(0, 0, 80); ctx.font = `900 96px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(name || '?')[0].toUpperCase(), 0, 6);
  }
  ctx.restore();
}

// ---------- scenes : (ctx, lt, dur, arg, accent) ----------
const S = {
  big(ctx, lt, dur, arg, A) {
    const words = String(arg || '').toUpperCase().split(/\s+/).filter(Boolean);
    const size = arg.length <= 10 ? 190 : arg.length <= 22 ? 140 : 104;
    setFont(ctx, size); const lines = wrap(ctx, words.join(' '), 940), lh = size * 1.08, step = min(0.3, max(0.12, (dur - 0.9) / max(1, words.length)));
    let wi = 0; const y0 = 720 - ((lines.length - 1) / 2) * lh;
    lines.forEach((line, li) => {
      const ws = line.split(' '); setFont(ctx, size); const total = ctx.measureText(line).width; let x = CX - total / 2;
      for (const w of ws) {
        const k = (lt - 0.15 - wi * step) / 0.22, ww = ctx.measureText(w).width;
        if (k > 0) { ctx.save(); ctx.translate(x + ww / 2, y0 + li * lh); const sc = back(k); ctx.scale(sc, sc); text(ctx, w, 0, 0, size, wi === words.length - 1 || lt < 0.15 + (wi + 1) * step ? A : INK); ctx.restore(); }
        setFont(ctx, size); x += ww + ctx.measureText(' ').width; wi++;
      }
    });
    const u = ease((lt - 0.2 - words.length * step) / 0.35);
    if (u > 0) { ctx.fillStyle = A; ctx.beginPath(); ctx.roundRect(CX - 240 * u, y0 + (lines.length - 0.5) * lh + 18, 480 * u, 16, 8); ctx.fill(); }
  },

  stat(ctx, lt, dur, arg, A) {
    const [val, label] = parts(arg), n = num(val || '');
    const k = clamp((lt - 0.25) / max(0.8, min(1.7, dur - 1.0))), e = 1 - (1 - k) ** 3;
    const shown = n ? `${n.pre}${fmt(n.v * e, n.dec)}${n.suf}` : (val || '');
    const size = shown.length <= 5 ? 300 : shown.length <= 8 ? 220 : 160, sc = back(lt / 0.3);
    ctx.save(); ctx.strokeStyle = A; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.globalAlpha = 0.5 * (1 - k);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * PI * 2, r0 = 330 + 90 * k; ctx.beginPath(); ctx.moveTo(CX + cos(a) * r0, 700 + sin(a) * r0); ctx.lineTo(CX + cos(a) * (r0 + 60), 700 + sin(a) * (r0 + 60)); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.translate(CX, 690); ctx.scale(sc, sc); text(ctx, shown, 0, 0, size, A); ctx.restore();
    if (label) { const a = ease((lt - 0.7) / 0.4); text(ctx, label, CX, 930 + (1 - a) * 40, 70, INK, { alpha: a, maxW: 900, weight: 800 }); }
  },

  bars(ctx, lt, dur, arg, A) {
    const items = parts(arg).slice(0, 5).map((p) => { const [l, v] = p.split('='); return { l: (l || '').trim(), n: num(v ?? l) }; }).filter((x) => x.n);
    if (!items.length) return;
    const mx = max(...items.map((x) => x.n.v)), bw = min(170, 760 / items.length), gap = bw * 0.32, total = items.length * bw + (items.length - 1) * gap, base = 1060, top = 420;
    ctx.strokeStyle = DIM; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(CX - total / 2 - 30, base); ctx.lineTo(CX + total / 2 + 30, base); ctx.stroke();
    items.forEach((it, i) => {
      const k = back((lt - 0.2 - i * 0.22) / 0.55), h = max(0, (it.n.v / mx) * (base - top) * min(1.04, k)), x = CX - total / 2 + i * (bw + gap) + bw / 2, hi = it.n.v === mx;
      ctx.fillStyle = hi ? A : BAR; ctx.beginPath(); ctx.roundRect(x - bw / 2, base - h, bw, h, [16, 16, 0, 0]); ctx.fill();
      if (k > 0.6) text(ctx, `${it.n.pre}${fmt(it.n.v, it.n.dec)}${it.n.suf}`, x, base - h - 46, 50, hi ? A : INK);
      text(ctx, it.l, x, base + 52, 40, INK, { weight: 700, maxW: bw + gap * 0.8 });
    });
  },

  versus(ctx, lt, dur, arg, A) {
    const [a, b] = parts(arg), k1 = ease(lt / 0.4), k2 = ease((lt - min(1.2, dur * 0.35)) / 0.4);
    ctx.save(); ctx.globalAlpha = k1; ctx.translate(-(1 - k1) * 300, 0); card(ctx, CX, 500, 880, 300, 'rgba(255,107,107,.14)', RED); icon(ctx, 'cross', 220, 500, 110, RED); text(ctx, a || '', 610, 500, 62, INK, { maxW: 600, weight: 800 }); ctx.restore();
    ctx.save(); ctx.globalAlpha = k2; ctx.translate((1 - k2) * 300, 0); card(ctx, CX, 940, 880, 300, 'rgba(93,242,160,.14)', GREEN); icon(ctx, 'check', 220, 940, 110, GREEN); text(ctx, b || '', 610, 940, 62, INK, { maxW: 600, weight: 800 }); ctx.restore();
    const v = back((lt - 0.5) / 0.3); if (v > 0) { ctx.save(); ctx.translate(CX, 720); ctx.scale(v, v); ctx.fillStyle = A; ctx.beginPath(); ctx.arc(0, 0, 66, 0, PI * 2); ctx.fill(); text(ctx, 'VS', 0, 4, 54, '#141414'); ctx.restore(); }
  },

  list(ctx, lt, dur, arg, A) {
    const items = parts(arg).slice(0, 5), rowH = min(190, 800 / items.length), y0 = 720 - ((items.length - 1) / 2) * rowH, step = max(0.35, (dur - 0.8) / (items.length + 0.3));
    items.forEach((it, i) => {
      const k = ease((lt - 0.15 - i * step) / 0.35); if (k <= 0) return;
      const y = y0 + i * rowH, x = 120 - (1 - k) * 160;
      ctx.save(); ctx.globalAlpha = k; card(ctx, CX - (1 - k) * 160, y, 900, rowH - 26, 'rgba(255,255,255,.06)', 'rgba(255,255,255,.14)', 24);
      ctx.fillStyle = A; ctx.beginPath(); ctx.arc(x + 80, y, 44, 0, PI * 2); ctx.fill(); text(ctx, String(i + 1), x + 80, y + 3, 50, '#141414');
      text(ctx, it, x + 160, y, min(58, rowH * 0.36), INK, { align: 'left', maxW: 680, weight: 800 }); ctx.restore();
    });
  },

  icons(ctx, lt, dur, arg, A) {
    const items = parts(arg).slice(0, 6), cols = items.length <= 3 ? items.length : items.length === 4 ? 2 : 3, rows = Math.ceil(items.length / cols), cw = 860 / cols, ch = 360, step = max(0.25, (dur - 0.9) / (items.length + 0.3));
    items.forEach((it, i) => {
      const k = back((lt - 0.15 - i * step) / 0.35); if (k <= 0) return;
      const [name, label] = it.split('=').map((x) => x.trim());
      const x = CX - 430 + cw * ((i % cols) + 0.5), y = 720 - ((rows - 1) / 2) * ch + floor(i / cols) * ch - 30;
      ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.arc(0, 0, min(130, cw * 0.4), 0, PI * 2); ctx.fill();
      icon(ctx, name.toLowerCase(), 0, 0, min(150, cw * 0.46), PAL[(PAL.indexOf(A) + i) % PAL.length]); ctx.restore();
      text(ctx, label || name, x, y + min(130, cw * 0.4) + 50, 42, INK, { alpha: clamp(k), weight: 800, maxW: cw - 20 });
    });
  },

  flow(ctx, lt, dur, arg, A) {
    const items = parts(arg).slice(0, 5), gapY = min(230, 880 / items.length), y0 = 720 - ((items.length - 1) / 2) * gapY, step = max(0.4, (dur - 0.8) / (items.length + 0.2));
    items.forEach((it, i) => {
      const y = y0 + i * gapY, k = back((lt - 0.15 - i * step) / 0.35);
      if (i) { const a = ease((lt - 0.15 - (i - 0.45) * step) / 0.3); if (a > 0) { ctx.strokeStyle = A; ctx.fillStyle = A; ctx.lineWidth = 9; ctx.lineCap = 'round'; const ya = y - gapY + 66, yb = lerp(ya, y - 74, a); ctx.beginPath(); ctx.moveTo(CX, ya); ctx.lineTo(CX, yb); ctx.stroke(); if (a > 0.9) { ctx.beginPath(); ctx.moveTo(CX - 20, yb - 8); ctx.lineTo(CX, yb + 16); ctx.lineTo(CX + 20, yb - 8); ctx.closePath(); ctx.fill(); } } }
      if (k <= 0) return;
      ctx.save(); ctx.translate(CX, y); ctx.scale(k, k); card(ctx, 0, 0, 720, 118, i === items.length - 1 ? A : 'rgba(255,255,255,.08)', i === items.length - 1 ? null : 'rgba(255,255,255,.2)', 59);
      text(ctx, it, 0, 2, 52, i === items.length - 1 ? '#141414' : INK, { weight: 800 }); ctx.restore();
    });
  },

  // schema en cycle : 3 a 5 etapes sur un cercle, fleches qui se ferment en boucle, un point qui tourne ensuite
  cycle(ctx, lt, dur, arg, A) {
    const items = parts(arg).slice(0, 5), n = items.length, cy = 720, rx = 310, ry = 330, step = max(0.45, (dur - 1.2) / (n + 0.6));
    const pt = (i, off = 0) => { const a = -PI / 2 + ((i + off) / n) * PI * 2; return [CX + rx * cos(a), cy + ry * sin(a)]; };
    for (let i = 0; i < n; i++) {
      const a = ease((lt - 0.3 - (i + 0.55) * step) / 0.4); if (a <= 0) continue;
      const a0 = -PI / 2 + ((i + 0.22) / n) * PI * 2, a1 = a0 + (0.56 / n) * PI * 2 * a;
      ctx.strokeStyle = A; ctx.fillStyle = A; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.beginPath(); ctx.ellipse(CX, cy, rx, ry, 0, a0, a1); ctx.stroke();
      if (a > 0.85) { const hx = CX + rx * cos(a1), hy = cy + ry * sin(a1), tx = -rx * sin(a1), ty = ry * cos(a1), tl = Math.hypot(tx, ty), ux = tx / tl, uy = ty / tl; ctx.beginPath(); ctx.moveTo(hx + ux * 22, hy + uy * 22); ctx.lineTo(hx - ux * 6 - uy * 18, hy - uy * 6 + ux * 18); ctx.lineTo(hx - ux * 6 + uy * 18, hy - uy * 6 - ux * 18); ctx.closePath(); ctx.fill(); }
    }
    items.forEach((it, i) => {
      const k = back((lt - 0.15 - i * step) / 0.35); if (k <= 0) return;
      const [x, y] = pt(i); ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
      card(ctx, 0, 0, 390, 130, i === n - 1 ? A : '#161b44', i === n - 1 ? null : A, 40); text(ctx, it, 0, 2, 50, i === n - 1 ? '#141414' : INK, { weight: 800, maxW: 360 }); ctx.restore();
    });
    const done = ease((lt - 0.3 - (n + 0.4) * step) / 0.5);
    if (done > 0) { const q = (lt * 0.35) % 1, a = -PI / 2 + q * PI * 2; ctx.fillStyle = '#fff'; ctx.globalAlpha = done; ctx.beginPath(); ctx.arc(CX + rx * cos(a), cy + ry * sin(a), 13, 0, PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
  },

  phone(ctx, lt, dur, arg, A) {
    const msgs = parts(arg).slice(0, 4), k = ease(lt / 0.45), y = 730 + (1 - k) * 500, step = max(0.5, (dur - 1) / (msgs.length + 0.2));
    ctx.save(); ctx.translate(CX, y); ctx.rotate((1 - k) * 0.12);
    card(ctx, 0, 0, 520, 920, '#0d1020', '#5b62a3', 64); card(ctx, 0, 0, 470, 860, '#1a2050', null, 44); ctx.fillStyle = '#0d1020'; ctx.beginPath(); ctx.roundRect(-80, -428, 160, 34, 17); ctx.fill();
    msgs.forEach((m, i) => {
      const a = back((lt - 0.55 - i * step) / 0.3); if (a <= 0) return;
      ctx.save(); ctx.translate(0, -290 + i * 170); ctx.scale(min(1.03, a), min(1.03, a)); card(ctx, 0, 0, 420, 140, '#f4f5fb', null, 26);
      ctx.fillStyle = A; ctx.beginPath(); ctx.roundRect(-190, -42, 84, 84, 20); ctx.fill(); text(ctx, m, -86, 0, 34, '#141833', { align: 'left', maxW: 280, weight: 800 }); ctx.restore();
    });
    ctx.restore();
  },

  quote(ctx, lt, dur, arg, A) {
    const k = ease(lt / 0.5);
    text(ctx, '“', CX - 330, 400 + (1 - k) * 30, 380, A, { alpha: k });
    setFont(ctx, 78, 800); const lines = wrap(ctx, arg, 880), lh = 96, y0 = 760 - ((lines.length - 1) / 2) * lh;
    lines.forEach((l, i) => { const a = ease((lt - 0.25 - i * 0.16) / 0.4); text(ctx, l, CX, y0 + i * lh + (1 - a) * 30, 78, INK, { alpha: a, weight: 800 }); });
    const u = ease((lt - 0.4 - lines.length * 0.16) / 0.4); ctx.fillStyle = A; ctx.fillRect(CX - 110 * u, y0 + lines.length * lh + 6, 220 * u, 10);
  },

  grow(ctx, lt, dur, arg, A) {
    const k = ease((lt - 0.3) / max(1.2, min(2.6, dur - 0.9))), x0 = 150, x1 = 930, y0 = 1070, y1 = 470, n = 60;
    if (arg) text(ctx, arg, CX, 350, 70, INK, { alpha: ease(lt / 0.4), maxW: 900 });
    ctx.strokeStyle = DIM; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x0, y1 - 30); ctx.lineTo(x0, y0); ctx.lineTo(x1 + 20, y0); ctx.stroke();
    const f = (u) => y0 - (y0 - y1) * (0.08 + 0.92 * u ** 2.2) - 26 * sin(u * 9) * (1 - u);
    const grad = ctx.createLinearGradient(0, y1, 0, y0); grad.addColorStop(0, A + '66'); grad.addColorStop(1, A + '00');
    ctx.beginPath(); ctx.moveTo(x0, y0); for (let i = 0; i <= n * k; i++) ctx.lineTo(lerp(x0, x1, i / n), f(i / n)); ctx.lineTo(lerp(x0, x1, k), y0); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath(); for (let i = 0; i <= n * k; i++) { const x = lerp(x0, x1, i / n), y = f(i / n); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.strokeStyle = A; ctx.lineWidth = 14; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
    const hx = lerp(x0, x1, k), hy = f(k); ctx.fillStyle = A; ctx.beginPath(); ctx.arc(hx, hy, 22 + 5 * sin(lt * 8), 0, PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx, hy, 9, 0, PI * 2); ctx.fill();
  },

  // une image de l'utilisateur, avec un leger zoom et une legende
  image(ctx, lt, dur, arg, A) {
    const [file, caption] = parts(arg), k = back(lt / 0.4), z = 1 + 0.06 * ease(lt / max(2, dur));
    const im = IMG[file], ratio = im ? im.width / im.height : 1, w = ratio >= 1 ? 920 : min(920, 900 * ratio), hh = ratio >= 1 ? min(900, 920 / ratio) : 900;
    ctx.save(); ctx.translate(CX, 700); ctx.scale(k * z, k * z); picture(ctx, file, 0, 0, w, hh); ctx.restore();
    if (caption) { const a = ease((lt - 0.5) / 0.4); card(ctx, CX, 700 + hh / 2 + 110, 860, 110, A, null, 55); text(ctx, caption, CX, 700 + hh / 2 + 112, 50, '#141414', { alpha: a, maxW: 800 }); }
  },

  // plusieurs images qui defilent, celle du centre plus grande
  carousel(ctx, lt, dur, arg, A) {
    const files = parts(arg), n = files.length; if (!n) return;
    const gap = 560, pos = lt * 0.55;
    for (let j = -2; j <= 2; j++) {
      const base = Math.round(pos) + j, i = ((base % n) + n) % n, off = (base - pos) * gap, d = min(1, abs(off) / gap), sc = lerp(1, 0.72, d);
      ctx.save(); ctx.globalAlpha *= lerp(1, 0.45, d); ctx.translate(CX + off, 700); ctx.scale(sc, sc); picture(ctx, files[i], 0, 0, 500, 780, 36); ctx.restore();
    }
    ctx.fillStyle = A; for (let i = 0; i < n; i++) { ctx.globalAlpha = ((Math.round(pos) % n) + n) % n === i ? 1 : 0.3; ctx.beginPath(); ctx.arc(CX + (i - (n - 1) / 2) * 44, 1170, 11, 0, PI * 2); ctx.fill(); } ctx.globalAlpha = 1;
  },

  // composition libre : "type:contenu@position" separes par ;   types : text, small, stat, icon, image, box
  mix(ctx, lt, dur, arg, A) {
    const items = parts(arg).slice(0, 7), step = max(0.25, (dur - 0.9) / (items.length + 0.3));
    const XS = { left: 290, right: 790 }, YS = { top: 400, bottom: 1040 };
    let auto = 0; const free = items.filter((it) => !/@/.test(it)).length;
    items.forEach((it, i) => {
      const m = /^(\w+)\s*:\s*(.*?)(?:@([\w-]+))?$/.exec(it); if (!m) return;
      const kind = m[1].toLowerCase(), val = m[2].trim(), pos = (m[3] || '').toLowerCase();
      let x = CX, y = 720;
      if (pos) { for (const p of pos.split('-')) { if (XS[p]) x = XS[p]; if (YS[p]) y = YS[p]; } }
      else { y = 720 + (auto - (free - 1) / 2) * min(300, 760 / max(1, free)); auto++; }
      const k = back((lt - 0.15 - i * step) / 0.35); if (k <= 0) return;
      const side = x !== CX, col = PAL[(PAL.indexOf(A) + i) % PAL.length];
      ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
      if (kind === 'text') text(ctx, val.toUpperCase(), 0, 0, side ? 64 : 110, i ? INK : A, { maxW: side ? 440 : 920 });
      else if (kind === 'small') text(ctx, val, 0, 0, side ? 42 : 56, INK, { maxW: side ? 440 : 900, weight: 700 });
      else if (kind === 'box') { card(ctx, 0, 0, side ? 440 : 820, 130, col, null, 65); text(ctx, val, 0, 2, side ? 40 : 54, '#141414', { maxW: side ? 400 : 760 }); }
      else if (kind === 'icon') icon(ctx, val.toLowerCase(), 0, 0, side ? 200 : 260, col);
      else if (kind === 'image') picture(ctx, val, 0, 0, side ? 420 : 620, side ? 420 : 520);
      else if (kind === 'stat') { const n = num(val), e = 1 - (1 - clamp((lt - 0.3 - i * step) / 1.4)) ** 3; text(ctx, n ? `${n.pre}${fmt(n.v * e, n.dec)}${n.suf}` : val, 0, 0, side ? 110 : 190, col); }
      ctx.restore();
    });
  },

  // verset ou hadith : texte arabe, traduction, reference. Les trois sont obligatoires et fournis par l'utilisateur.
  verse(ctx, lt, dur, arg, A) {
    const [ar, tr, ref] = parts(arg);
    if (!ar || !tr || !ref) { card(ctx, CX, 700, 900, 300, null, RED); text(ctx, 'Carte incomplète : texte arabe ; traduction ; référence', CX, 700, 46, RED, { maxW: 820, weight: 700 }); return; }
    const AR = '"Traditional Arabic", "Arabic Typesetting", "Sakkal Majalla", "Segoe UI", serif';
    ctx.save(); ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = 104, lines;
    do { ctx.font = `700 ${size}px ${AR}`; lines = wrap(ctx, ar, 900); size -= 6; } while (lines.length > 6 && size > 44);
    size += 6; ctx.font = `700 ${size}px ${AR}`;
    const lh = size * 1.6, h1 = lines.length * lh;
    ctx.restore();
    ctx.save(); setFont(ctx, 46, 600); const trLines = wrap(ctx, tr, 880); ctx.restore();
    const h2 = trLines.length * 46 * 1.14, total = h1 + 70 + h2 + 150, y0 = max(150, 660 - total / 2);
    card(ctx, CX, y0 + total / 2, 1000, total + 80, 'rgba(10,14,36,.55)', A + '88', 40);
    ctx.save(); ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${size}px ${AR}`; ctx.fillStyle = INK;
    lines.forEach((l, i) => { ctx.globalAlpha = ease((lt - 0.15 - i * 0.25) / 0.5); ctx.fillText(l, CX, y0 + lh / 2 + i * lh); });
    ctx.restore();
    const a2 = ease((lt - 0.4 - lines.length * 0.25) / 0.5);
    ctx.save(); ctx.globalAlpha *= a2; ctx.fillStyle = A; ctx.fillRect(CX - 60, y0 + h1 + 30, 120, 6); ctx.restore();
    text(ctx, tr, CX, y0 + h1 + 70 + h2 / 2, 46, INK, { maxW: 880, weight: 600, alpha: a2 });
    const a3 = ease((lt - 0.8 - lines.length * 0.25) / 0.4), yr = y0 + h1 + 70 + h2 + 90;
    ctx.save(); ctx.globalAlpha *= a3; setFont(ctx, 38, 800); const rw = min(900, ctx.measureText(ref).width + 80); card(ctx, CX, yr, rw, 76, A, null, 38); ctx.restore();
    text(ctx, ref, CX, yr + 2, 38, '#141414', { weight: 800, alpha: a3 });
  },

  ring(ctx, lt, dur, arg, A) {
    const [val, label] = parts(arg), n = num(val || '0') || { v: 0, pre: '', suf: '%', dec: 0 }, k = clamp((lt - 0.2) / max(0.8, min(1.6, dur - 0.9))), e = 1 - (1 - k) ** 3, R = 250;
    ctx.lineWidth = 46; ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.beginPath(); ctx.arc(CX, 700, R, 0, PI * 2); ctx.stroke();
    ctx.strokeStyle = A; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(CX, 700, R, -PI / 2, -PI / 2 + PI * 2 * clamp(n.v / 100) * e); ctx.stroke();
    text(ctx, `${fmt(n.v * e, n.dec)}%`, CX, 704, 150, INK);
    if (label) { const a = ease((lt - 0.7) / 0.4); text(ctx, label, CX, 1060, 64, INK, { alpha: a, maxW: 900, weight: 800 }); }
  },
};

// Fond du style (degrade, halos, grille). Utilise par createStage et par les plans "screen" du style blocs 3D.
export function motionBackdrop(ctx, t, A) {
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, BG0); g.addColorStop(1, BG1); ctx.fillStyle = g; ctx.fillRect(-W, 0, W * 3, H);
  for (const [i, col] of [[0, A], [1, '#5b3df5']]) {   // halos de couleur qui derivent
    const x = CX + 380 * sin(t * 0.21 + i * 2.4), y = 760 + 460 * cos(t * 0.17 + i * 1.7), r = ctx.createRadialGradient(x, y, 0, x, y, 620);
    r.addColorStop(0, col + '30'); r.addColorStop(1, col + '00'); ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
  }
  ctx.fillStyle = 'rgba(255,255,255,.05)'; for (let y = 60; y < H; y += 90) for (let x = 45; x < W; x += 90) ctx.fillRect(x, y + ((t * 12) % 90), 4, 4);
}
// Dessine UNE scene motion sur un contexte (repere 1080x1920), sans fond ni sous-titres. Fonction pure de lt.
export function drawMotion(ctx, scene, arg, lt, dur, accent = ACCENTS[0]) {
  const a = ease(lt / 0.22);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - a) * 50);
  (S[scene] || S.big)(ctx, lt, dur, arg || '', accent);
  ctx.restore();
}

export function createStage(canvas, sb) {
  const ctx = canvas.getContext('2d');
  const hud = createHud(sb);
  let cw = 1080, ch = 1920;
  const names = new Set();
  for (const s of sb.shots) for (const p of parts(s.sceneArg)) { const v = p.replace(/^\w+\s*:\s*/, '').replace(/@[\w-]+$/, '').trim(); if (isImg(v)) names.add(v); }
  const ready = Promise.all([...names].map((n) => new Promise((res) => { const im = new Image(); im.onload = () => { IMG[n] = im; res(); }; im.onerror = res; im.src = '/images/' + encodeURIComponent(n); })));
  function resize(w, h) { cw = w; ch = h; canvas.width = w; canvas.height = h; }
  function renderAt(t) {
    t = clamp(t, 0, sb.duration);
    const si = sb.shots.findIndex((s) => t < s.end), idx = si === -1 ? sb.shots.length - 1 : si, shot = sb.shots[idx];
    const lt = t - shot.start, dur = shot.end - shot.start, A = PAL[idx % PAL.length];
    ctx.setTransform(ch / H, 0, 0, ch / H, (cw - (W * ch) / H) / 2, 0);
    motionBackdrop(ctx, t, A);
    const a = ease(lt / 0.22);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - a) * 50);
    (S[shot.scene] || S.big)(ctx, lt, dur, shot.scene ? shot.sceneArg || '' : sb.title || '', A);
    ctx.restore();
    hud.update(t, shot);
  }
  return { renderAt, resize, ready };
}
