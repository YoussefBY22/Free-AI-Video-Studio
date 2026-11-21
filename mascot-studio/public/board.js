// Style "board" : tableau blanc. Le texte s'ecrit et les figures se tracent trait par trait, avec un feutre qui suit la pointe.
// Tout est fonction du temps : chaque plan est une liste d'elements (traits ou textes) reveles l'un apres l'autre.
import { createHud } from '/hud.js';

const W = 1080, H = 1920, CX = 540;
const INK = '#1d2433', BLUE = '#1f5fd0', RED = '#d8362f', GREEN = '#1c9a55', ORANGE = '#e8850c';
const COLORS = [BLUE, RED, GREEN, ORANGE];
const HAND = '"Segoe Print", "Ink Free", "Comic Sans MS", cursive';
const { sin, cos, max, min, PI, hypot } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const parts = (arg) => String(arg || '').split(';').map((s) => s.trim()).filter(Boolean);
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export const SCENES = ['write', 'draw', 'steps', 'versus', 'formula', 'chart'];
const BOARD = { x: 50, y: 170, w: 980, h: 1010 };   // la surface blanche ; les sous-titres passent en dessous

// ---------- traits : une ligne brisee rendue tremblante, comme tracee a la main ----------
function stroke(pts, color = INK, width = 9, seed = 1) {
  const r = rng(seed * 7919 + 13), out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], n = max(1, Math.round(hypot(x1 - x0, y1 - y0) / 16));
    for (let k = 0; k < n; k++) { const u = k / n; out.push([x0 + (x1 - x0) * u + (r() - 0.5) * 3.4, y0 + (y1 - y0) * u + (r() - 0.5) * 3.4]); }
  }
  out.push(pts[pts.length - 1]);
  let len = 0; for (let i = 1; i < out.length; i++) len += hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]);
  return { kind: 'path', pts: out, color, width, len: max(1, len) };
}
const line = (x0, y0, x1, y1, c, w, s) => stroke([[x0, y0], [x1, y1]], c, w, s);
const ring = (cx, cy, r, c, w, s) => stroke(Array.from({ length: 41 }, (_, i) => { const a = -PI / 2 + (i / 40) * PI * 2.06; return [cx + cos(a) * r, cy + sin(a) * r]; }), c, w, s);
const rect = (x, y, w, h, c, wd, s) => stroke([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y - 4]], c, wd, s);
function arrow(x0, y0, x1, y1, c = INK, w = 8, s = 1) {
  const a = Math.atan2(y1 - y0, x1 - x0), h = 34;
  return [line(x0, y0, x1, y1, c, w, s), stroke([[x1 - h * cos(a - 0.5), y1 - h * sin(a - 0.5)], [x1, y1], [x1 - h * cos(a + 0.5), y1 - h * sin(a + 0.5)]], c, w, s + 1)];
}

// ---------- textes : ecrits de gauche a droite, ligne par ligne ----------
function wrap(ctx, str, maxW) {
  const lines = []; let cur = '';
  for (const w of String(str).split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines;
}
function label(ctx, str, x, y, size, color = INK, maxW = 880, align = 'center') {
  ctx.font = `700 ${size}px ${HAND}`;
  let lines = wrap(ctx, str, maxW);
  while (lines.length > 3 && size > 40) { size -= 6; ctx.font = `700 ${size}px ${HAND}`; lines = wrap(ctx, str, maxW); }
  const lh = size * 1.25;
  return lines.map((t, i) => { const w = ctx.measureText(t).width; return { kind: 'text', text: t, x: align === 'left' ? x : x - w / 2, y: y + (i - (lines.length - 1) / 2) * lh, w, size, color, len: max(60, w * 1.5) }; });
}

// ---------- figures, dans un carre de 600 centre sur (cx, cy) ----------
function figure(name, cx, cy, s, c, seed) {
  const k = s / 600, P = (pts) => pts.map(([x, y]) => [cx + (x - 300) * k, cy + (y - 300) * k]);
  const S = (pts, col = c, w = 9) => stroke(P(pts), col, w, seed++);
  const R = (x, y, r, col = c) => ring(cx + (x - 300) * k, cy + (y - 300) * k, r * k, col, 9, seed++);
  switch (name) {
    case 'triangle': return [S([[90, 500], [510, 500], [90, 130], [90, 506]]), S([[90, 455], [135, 455], [135, 500]], RED, 6)];
    case 'circle': return [R(300, 300, 220)];
    case 'square': return [S([[110, 110], [490, 110], [490, 490], [110, 490], [110, 104]])];
    case 'arrow': case 'up': return [S([[80, 520], [80, 90]], INK, 7), S([[80, 520], [540, 520]], INK, 7), S([[110, 470], [220, 380], [300, 410], [400, 250], [500, 130]]), S([[430, 130], [500, 130], [500, 200]])];
    case 'down': return [S([[80, 520], [80, 90]], INK, 7), S([[80, 520], [540, 520]], INK, 7), S([[110, 150], [220, 240], [300, 210], [400, 380], [500, 480]], RED), S([[430, 480], [500, 480], [500, 410]], RED)];
    case 'house': return [S([[110, 500], [110, 270], [300, 110], [490, 270], [490, 500], [104, 500]]), S([[250, 500], [250, 360], [350, 360], [350, 500]], INK, 7)];
    case 'person': return [R(300, 140, 62), S([[300, 204], [300, 390]]), S([[180, 280], [300, 250], [420, 280]]), S([[220, 540], [300, 390], [380, 540]])];
    case 'people': return [R(190, 170, 50), S([[190, 222], [190, 380]]), S([[120, 500], [190, 380], [260, 500]]), R(410, 170, 50), S([[410, 222], [410, 380]]), S([[340, 500], [410, 380], [480, 500]])];
    case 'bulb': case 'idea': return [R(300, 230, 150), S([[240, 400], [360, 400]]), S([[255, 445], [345, 445]]), S([[300, 40], [300, 5]], ORANGE, 7), S([[120, 100], [95, 75]], ORANGE, 7), S([[480, 100], [505, 75]], ORANGE, 7)];
    case 'coin': case 'money': return [R(300, 300, 215), S([[370, 210], [300, 180], [235, 215], [245, 285], [355, 320], [365, 390], [300, 425], [225, 395]], GREEN), S([[300, 140], [300, 465]], GREEN, 7)];
    case 'clock': case 'time': return [R(300, 300, 215), S([[300, 300], [300, 150]]), S([[300, 300], [400, 350]], RED)];
    case 'heart': return [S([[300, 500], [120, 320], [100, 210], [170, 130], [250, 140], [300, 220], [350, 140], [430, 130], [500, 210], [480, 320], [300, 500]], RED)];
    case 'star': return [S(Array.from({ length: 11 }, (_, i) => { const r = i % 2 ? 100 : 235, a = (i / 10) * PI * 2 - PI / 2; return [300 + cos(a) * r, 300 + sin(a) * r]; }), ORANGE)];
    case 'check': case 'yes': return [S([[110, 310], [250, 450], [500, 150]], GREEN, 14)];
    case 'cross': case 'no': return [S([[140, 140], [460, 460]], RED, 14), S([[460, 140], [140, 460]], RED, 14)];
    case 'target': case 'goal': return [R(300, 300, 225), R(300, 300, 140, RED), R(300, 300, 55, RED)];
    case 'book': return [S([[300, 150], [110, 110], [110, 450], [300, 490], [490, 450], [490, 110], [300, 150], [300, 490]])];
    case 'phone': return [S([[190, 70], [410, 70], [410, 530], [190, 530], [190, 64]]), S([[270, 480], [330, 480]], INK, 7)];
    default: return [R(300, 300, 215), ...[]];
  }
}

// ---------- scenes : chacune renvoie la liste des elements a tracer ----------
const SC = {
  // un titre ecrit, souligne, puis une phrase en dessous
  write(ctx, arg, A) {
    const [title, sub] = parts(arg), t = label(ctx, (title || '').toUpperCase(), CX, sub ? 560 : 640, 104, INK, 860);
    const last = t[t.length - 1], y = last ? last.y + last.size * 0.75 : 700, w = max(...t.map((x) => x.w), 200);
    return [...t, line(CX - w / 2, y, CX + w / 2, y + 4, A, 12, 3), ...(sub ? label(ctx, sub, CX, y + 150, 58, BLUE, 840) : [])];
  },
  // une figure tracee trait par trait, avec sa legende ; "triangle" pose aussi a, b, c (Pythagore)
  draw(ctx, arg, A) {
    const [name, cap] = parts(arg), f = (name || 'circle').toLowerCase(), items = figure(f, CX, 560, 600, f === 'triangle' ? INK : A, 5);
    if (f === 'triangle') items.push(...label(ctx, 'a', 285, 560, 76, BLUE), ...label(ctx, 'b', 540, 830, 76, GREEN), ...label(ctx, 'c', 620, 500, 76, RED));
    return [...items, ...(cap ? label(ctx, cap, CX, 1010, 64, INK, 860) : [])];
  },
  // des etapes numerotees, reliees par des fleches
  steps(ctx, arg) {
    const list = parts(arg).slice(0, 5), gap = min(210, 860 / max(1, list.length)), y0 = 675 - ((list.length - 1) * gap) / 2, out = [];
    list.forEach((txt, i) => {
      const y = y0 + i * gap, c = COLORS[i % COLORS.length];
      out.push(ring(170, y, 56, c, 9, 20 + i), ...label(ctx, String(i + 1), 170, y + 4, 62, c), ...label(ctx, txt, 270, y + 4, 60, INK, 700, 'left'));
      if (i < list.length - 1) out.push(...arrow(170, y + 72, 170, y + gap - 72, INK, 7, 40 + i));
    });
    return out;
  },
  // deux colonnes : a gauche ce qu'on barre, a droite ce qu'on garde
  versus(ctx, arg) {
    const [a, b] = parts(arg);
    return [line(CX, 300, CX, 1060, INK, 8, 4), ...label(ctx, a || '', 300, 460, 62, RED, 400), ...figure('cross', 300, 760, 260, RED, 8), ...label(ctx, b || '', 780, 460, 62, GREEN, 400), ...figure('check', 780, 760, 260, GREEN, 12)];
  },
  // une formule ou un chiffre, ecrit en grand puis encadre
  formula(ctx, arg, A) {
    const [f, cap] = parts(arg), t = label(ctx, f || '', CX, 580, 128, INK, 860), w = max(...t.map((x) => x.w), 200) + 110, h = t.length * 160 + 70;
    return [...t, rect(CX - w / 2, 580 - h / 2, w, h, A === BLUE ? RED : A, 11, 6), ...(cap ? label(ctx, cap, CX, 580 + h / 2 + 130, 60, BLUE, 840) : [])];
  },
  // un petit graphique en barres : "A=30; B=70; C=100"
  chart(ctx, arg) {
    const data = parts(arg).slice(0, 5).map((p) => { const [k, v] = p.split('='); return { k: (k || '').trim(), v: parseFloat(String(v || k).replace(/[^\d.-]/g, '')) || 0 }; });
    const top = max(...data.map((d) => d.v), 1), x0 = 170, yb = 980, bw = min(170, 700 / max(1, data.length)) * 0.62, gap = 700 / max(1, data.length);
    const out = [line(x0, 300, x0, yb, INK, 8, 2), line(x0, yb, 960, yb, INK, 8, 3)];
    data.forEach((d, i) => {
      const x = x0 + 60 + i * gap, hh = 600 * (d.v / top), c = COLORS[i % COLORS.length];
      out.push(stroke([[x, yb], [x, yb - hh], [x + bw, yb - hh], [x + bw, yb]], c, 9, 30 + i));
      for (let y = yb - 26; y > yb - hh + 10; y -= 44) out.push(line(x + 6, y, x + bw - 6, y - 22, c, 5, 60 + i));   // hachures
      out.push(...label(ctx, String(d.v), x + bw / 2, yb - hh - 50, 50, c), ...label(ctx, d.k, x + bw / 2, yb + 62, 44, INK, gap));
    });
    return out;
  },
};

export function createStage(canvas, sb) {
  const ctx = canvas.getContext('2d');
  const hud = createHud(sb);
  let cw = 1080, ch = 1920;
  const plans = new Map();
  const ready = document.fonts?.load ? Promise.all([document.fonts.load(`700 60px ${HAND}`)]).catch(() => {}) : null;
  function resize(w, h) { cw = w; ch = h; canvas.width = w; canvas.height = h; }
  function planOf(idx, shot) {
    if (!plans.has(idx)) {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      const items = (SC[shot.scene] || SC.write)(ctx, shot.scene ? shot.sceneArg || '' : sb.title || '', COLORS[idx % COLORS.length]);
      ctx.restore();
      plans.set(idx, { items, total: items.reduce((n, it) => n + it.len, 0) });
    }
    return plans.get(idx);
  }
  function marker(x, y, color, t) {   // le feutre, penche, avec la main qui le tient
    ctx.save(); ctx.translate(x, y); ctx.rotate(2.52 + 0.05 * sin(t * 14));
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(9, -26); ctx.lineTo(-9, -26); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e9ebf0'; ctx.strokeStyle = '#8b93a5'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-17, -250, 34, 226, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(-17, -250, 34, 46, 9); ctx.fill();
    ctx.fillStyle = '#f0c29c'; ctx.strokeStyle = '#b98863'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(8, -112, 62, 46, 0.35, 0, PI * 2); ctx.fill(); ctx.stroke();
    for (const fy of [-142, -116, -90]) { ctx.beginPath(); ctx.ellipse(-22, fy, 30, 14, 0.1, 0, PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }
  function renderAt(t) {
    t = clamp(t, 0, sb.duration);
    const si = sb.shots.findIndex((s) => t < s.end), idx = si === -1 ? sb.shots.length - 1 : si, shot = sb.shots[idx];
    const lt = t - shot.start, dur = shot.end - shot.start;
    ctx.setTransform(ch / H, 0, 0, ch / H, (cw - (W * ch) / H) / 2, 0);
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2b3a55'); g.addColorStop(1, '#172133'); ctx.fillStyle = g; ctx.fillRect(-W, 0, W * 3, H);
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.roundRect(BOARD.x + 8, BOARD.y + 14, BOARD.w, BOARD.h, 26); ctx.fill();
    ctx.fillStyle = '#fcfcf8'; ctx.strokeStyle = '#c3c8d2'; ctx.lineWidth = 12; ctx.beginPath(); ctx.roundRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h, 26); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#aab1bf'; ctx.beginPath(); ctx.roundRect(BOARD.x + 250, BOARD.y + BOARD.h - 2, 480, 26, 8); ctx.fill();   // la reglette
    const { items, total } = planOf(idx, shot);
    const T = clamp(total / 1500, 1.1, max(1.1, dur - 0.9));   // temps d'ecriture : fini avant la fin du plan
    let left = clamp((lt - 0.15) / T) * total, tip = null;
    ctx.save(); ctx.globalAlpha = ease(lt / 0.15) * (idx < sb.shots.length - 1 ? 1 - ease((lt - (dur - 0.12)) / 0.12) : 1);   // le tableau s'efface entre deux plans
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const it of items) {
      if (left <= 0) break;
      const k = clamp(left / it.len); left -= it.len;
      if (it.kind === 'path') {
        let need = k * it.len, [px, py] = it.pts[0];
        ctx.strokeStyle = it.color; ctx.lineWidth = it.width; ctx.beginPath(); ctx.moveTo(px, py);
        for (let i = 1; i < it.pts.length && need > 0; i++) {
          const [x, y] = it.pts[i], d = hypot(x - px, y - py), u = d ? min(1, need / d) : 1;
          px += (x - px) * u; py += (y - py) * u; ctx.lineTo(px, py); need -= d;
        }
        ctx.stroke();
        if (k < 0.995) tip = [px, py, it.color];
      } else {
        ctx.save(); ctx.font = `700 ${it.size}px ${HAND}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = it.color;
        ctx.beginPath(); ctx.rect(it.x - 10, it.y - it.size, (it.w + 20) * k, it.size * 2); ctx.clip();
        ctx.fillText(it.text, it.x, it.y); ctx.restore();
        if (k < 0.995) tip = [it.x + it.w * k, it.y + it.size * 0.18 * sin(k * it.w * 0.09) + it.size * 0.25, it.color];
      }
    }
    ctx.restore();
    if (tip) marker(tip[0], tip[1], tip[2], t);
    hud.update(t, shot);
  }
  return { renderAt, resize, ready };
}
