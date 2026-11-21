// Style « Film muet 2 » : photoplay des annees 20, projete dans une salle (rideaux de velours, rampe lumineuse).
// Chaine d'image : peinture en gris (scene.js) -> passe Redraw (encre, lavis, hachures redessinees toutes les 2 images) -> iris
//   -> FilmPost (argent/sepia, scintillement, rayures, grain, brulure) -> cadre de projection + rideaux.
// Mouvement echantillonne a 16 ips (18 en poursuite) dans une sortie a 24 ips (« manivelle »). Pilote par le script balise : sb.film.
// Les modules ./silent2/*.js sont adaptes de la demo « silent-film » de Lemo-Opuscar (licence MIT, voir l'avis en tete de silent2/ink.js).
import { Redraw } from '/silent2/redraw.js';
import { FilmPost, damage } from '/silent2/film.js';
import { intertitle, iris } from '/silent2/cards.js';
import { createScene } from '/silent2/scene.js';

export const SCENES = [];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ss = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const MOODS = { normal: { str: .5, sepia: .26, fps: 16, crank: 1 }, trouble: { str: .85, sepia: .21, fps: 16, crank: 1.15 }, chase: { str: .85, sepia: .21, fps: 18, crank: 1.35 }, tender: { str: .32, sepia: .35, fps: 16, crank: 1 }, night: { str: .6, sepia: .3, fps: 16, crank: 1 } };
const CARD_LOOK = { title: { str: .55, sepia: .14 }, narration: { str: .55, sepia: .14 }, say: { str: .4, sepia: .26 }, shout: { str: .8, sepia: .1, crank: 1.3 }, tender: { str: .4, sepia: .3 }, end: { str: .45, sepia: .3 } };
const BODY = 'Old Standard TT', TITLE = 'Playfair Display SC';

async function loadFonts() {
  const defs = [[BODY, 'OldStandard-Regular.ttf', 'normal', '400'], [BODY, 'OldStandard-Italic.ttf', 'italic', '400'], [BODY, 'OldStandard-Bold.ttf', 'normal', '700'], [TITLE, 'PlayfairDisplaySC-Black.ttf', 'normal', '900'], [TITLE, 'PlayfairDisplaySC-Bold.ttf', 'normal', '700']];
  await Promise.all(defs.map(async ([fam, file, style, weight]) => { const f = new FontFace(fam, `url(/silent2/fonts/${file})`, { style, weight }); await f.load(); document.fonts.add(f); }));
}

export function createStage(canvas, sb) {
  const film = sb.film, tall = film.format !== 'wide';
  const PW = tall ? 1000 : 1440, PH = tall ? 1333 : 1080;
  const out = canvas.getContext('2d');
  const fc = document.createElement('canvas'), fg = fc.getContext('2d');
  const mc = document.createElement('canvas'), mg = mc.getContext('2d');
  const scene = createScene(film, PW, PH);
  let cw = 1080, ch = 1920, gate = null, RD = null, FP = null, hasMask = false;
  const ready = loadFonts().catch(() => {});

  function resize(w, h) {
    cw = w; ch = h; canvas.width = w; canvas.height = h;
    let gw, gh;
    if (tall) { gw = Math.min(w * 1000 / 1080, h * .7 * 3 / 4); gh = gw * 4 / 3; } else { gh = Math.min(h, w * 3 / 4); gw = gh * 4 / 3; }
    gw = Math.round(gw); gh = Math.round(gh);
    gate = { w: gw, h: gh, x: Math.round((w - gw) / 2), y: Math.round((h - gh) / 2), k: gw / PW };
    fc.width = mc.width = gw; fc.height = mc.height = gh;
    RD = new Redraw(gw, gh); FP = new FilmPost(gw, gh);
  }

  // ---------- intertitles ----------
  function cardSpec(plan) {
    const maxW = PW - (tall ? 200 : 300), lines = plan.lines || [];
    const mk = (text, font, base, o = {}) => {
      let size = base; fg.save(); fg.setTransform(1, 0, 0, 1, 0, 0);
      const f = (sz) => `${o.italic ? 'italic ' : ''}${o.weight ?? 400} ${sz}px "${font}"`;
      const txt = o.caps ? text.toUpperCase() : text;
      const width = (sz) => { fg.font = f(sz); if (o.spacing) fg.letterSpacing = o.spacing + 'px'; const w = fg.measureText(txt).width; fg.letterSpacing = '0px'; return w; };
      let res;
      if (width(size) <= maxW) res = [{ text, font, size, ...o }];
      else if (width(size * .62) <= maxW * 1.9 && txt.includes(' ')) {   // two lines, balanced
        const ws = text.split(' '); let best = 1, bd = 1e9;
        for (let i = 1; i < ws.length; i++) { const d = Math.abs(width(size * .8) * (ws.slice(0, i).join(' ').length / txt.length) - width(size * .8) * (ws.slice(i).join(' ').length / txt.length)); if (d < bd) { bd = d; best = i; } }
        const a = ws.slice(0, best).join(' '), b = ws.slice(best).join(' '); size = size * .8;
        while (Math.max(width2(a), width2(b)) > maxW && size > 24) size -= 2;
        function width2(x) { fg.font = f(size); return fg.measureText(o.caps ? x.toUpperCase() : x).width; }
        res = [{ text: a, font, size, ...o }, { text: b, font, size, ...o }];
      } else { while (width(size) > maxW && size > 22) size -= 2; res = [{ text, font, size, ...o }]; }
      fg.restore(); return res;
    };
    let spec;
    if (plan.kind === 'title') spec = { level: 1, gap: 1.35, lines: [...mk(lines[0] || '', TITLE, tall ? 104 : 112, { weight: 900 }), ...(lines[1] ? mk(lines[1], BODY, 40, { italic: true, spacing: 2 }) : [])] };
    else if (plan.kind === 'shout') spec = { level: 0, shake: .35, gap: 1.12, lines: lines.flatMap((l, i) => mk(l, TITLE, i === lines.length - 1 && lines.length > 1 ? 140 : 120, { weight: 900, caps: true })) };
    else if (plan.kind === 'say') spec = { level: 1, gap: 1.35, lines: lines.flatMap((l, i) => mk((i === 0 ? '“' : '') + l + (i === lines.length - 1 ? '”' : ''), BODY, 72, { italic: true })) };
    else if (plan.kind === 'tender') spec = { level: 2, gap: 1.35, lines: lines.flatMap((l) => mk(l, BODY, 70, { italic: true })) };
    else if (plan.kind === 'end') spec = { level: 2, gap: 1.5, dy: -10, lines: [...mk(lines[0] || 'The End', TITLE, 108, { weight: 900 }), ...lines.slice(1).flatMap((l) => mk(l, BODY, 36, { italic: true, spacing: 1 }))] };
    else spec = { level: 1, gap: 1.3, lines: lines.flatMap((l) => mk(l, BODY, 78, { italic: true })) };
    return spec;
  }
  const specs = new Map();

  // ---------- the theatre around the projection window ----------
  function velvet(g, x0, x1, y0, y1, spill, folds, foot) {
    const w = x1 - x0, n = Math.max(3, folds);
    for (let i = 0; i < n; i++) {
      const xa = x0 + i * w / n, cwid = w / n, gr = g.createLinearGradient(xa, 0, xa + cwid, 0), L = .04 + spill * .14 * (.55 + .45 * Math.abs(Math.sin(i * 1.9)));
      gr.addColorStop(0, `rgb(${L * 300 | 0},${L * 150 | 0},${L * 130 | 0})`); gr.addColorStop(.5, `rgb(${L * 125 | 0},${L * 62 | 0},${L * 56 | 0})`); gr.addColorStop(1, `rgb(${L * 280 | 0},${L * 140 | 0},${L * 125 | 0})`);
      g.fillStyle = gr; g.fillRect(xa, y0, cwid + 1, y1 - y0);
    }
    const tg = g.createLinearGradient(0, y0, 0, y1); tg.addColorStop(0, 'rgba(0,0,0,.7)'); tg.addColorStop(.3, 'rgba(0,0,0,.15)'); tg.addColorStop(1, 'rgba(0,0,0,.05)'); g.fillStyle = tg; g.fillRect(x0, y0, w, y1 - y0);
    const fl = g.createLinearGradient(0, y1, 0, y0 + (y1 - y0) * .35); fl.addColorStop(0, `rgba(255,160,100,${foot})`); fl.addColorStop(1, 'rgba(255,160,100,0)');
    g.save(); g.globalCompositeOperation = 'screen'; g.fillStyle = fl; g.fillRect(x0, y0, w, y1 - y0); g.restore();
  }
  function theatre(g, spill, K, t, frame) {
    const gx = gate.x, gy = gate.y, gw = gate.w, gh = gate.h, stageY = tall ? Math.min(ch - 40, gy + gh + ch * .012) : ch;
    // 1. the screen is drawn by the caller. Drapes (in front of the screen): sides open -> closed
    const wOpen = Math.max(14, gx + 8), half = cw / 2 + 3, w = wOpen + (half - wOpen) * (1 - K);
    const foot = .3 + spill * .3;
    velvet(g, 0, w, 0, stageY, spill, Math.round(w / 34) + 2, foot * .5); velvet(g, cw - w, cw, 0, stageY, spill, Math.round(w / 34) + 2, foot * .5);
    for (const [x0, dir] of [[w, 1], [cw - w, -1]]) { const gr = g.createLinearGradient(x0, 0, x0 + dir * 50, 0); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(Math.min(x0, x0 + dir * 50), 0, 50, stageY); }
    if (!tall) return;
    // 2. top valance (pelmet) with scalloped hem and fringe
    const vh = Math.max(20, gy - 6);
    velvet(g, 0, cw, 0, vh, spill, 22, .12);
    g.save(); g.fillStyle = '#050404'; const n = 9, sw = cw / n;
    for (let i = 0; i < n; i++) { g.beginPath(); g.ellipse(i * sw + sw / 2, vh, sw / 2, vh * .16, 0, 0, Math.PI); g.fill(); }
    g.restore();
    g.save(); g.fillStyle = `rgba(190,150,80,${.35 + spill * .3})`; for (let i = 0; i < n; i++) { const cx = i * sw + sw / 2; for (let k = -9; k <= 9; k++) { const xx = cx + k * sw / 20, yy = vh + Math.sqrt(Math.max(0, 1 - (k / 9.5) ** 2)) * vh * .16; g.fillRect(xx, yy, 1.6, 7 + (k % 2 ? 3 : 0)); } } g.restore();
    // 3. stage floor + footlights (the row of lamps that lights the curtains from below)
    const sy = stageY; g.fillStyle = '#0a0706'; g.fillRect(0, sy, cw, ch - sy);
    const wood = g.createLinearGradient(0, sy, 0, ch); wood.addColorStop(0, `rgb(${40 + spill * 60 | 0},${24 + spill * 30 | 0},16)`); wood.addColorStop(1, '#0a0706'); g.fillStyle = wood; g.fillRect(0, sy, cw, ch - sy);
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2; for (let k = 1; k < 7; k++) { const yy = sy + (ch - sy) * k * k / 49; g.beginPath(); g.moveTo(0, yy); g.lineTo(cw, yy); g.stroke(); }
    const nb = 11, by = sy + (ch - sy) * .1;
    g.fillStyle = '#1a1210'; g.fillRect(0, by - 14, cw, 28); g.fillStyle = '#34261a'; g.fillRect(0, by - 14, cw, 4);
    g.save(); g.globalCompositeOperation = 'screen';
    for (let i = 0; i < nb; i++) {
      const bx = cw * (i + .5) / nb, fl = .85 + .15 * Math.sin(frame * .7 + i * 2.1) * Math.sin(frame * .31 + i), gl = g.createRadialGradient(bx, by, 0, bx, by, cw * .16);
      gl.addColorStop(0, `rgba(255,190,120,${.55 * fl})`); gl.addColorStop(.25, `rgba(255,150,80,${.2 * fl})`); gl.addColorStop(1, 'rgba(255,120,60,0)'); g.fillStyle = gl; g.fillRect(bx - cw * .16, by - cw * .16, cw * .32, cw * .32);
      g.fillStyle = `rgba(255,236,190,${.95 * fl})`; g.beginPath(); g.arc(bx, by, 7, 0, 7); g.fill();
    }
    g.restore();
    // the piano player's lamp-lit shoulders at the very bottom, two heads of the audience
    g.fillStyle = '#030202'; for (const [fx, r] of [[.12, 70], [.9, 80], [.78, 60]]) { g.beginPath(); g.ellipse(cw * fx, ch + 6, r * 1.2, r * 1.5, 0, 0, 7); g.fill(); }
  }

  function renderAt(t) {
    t = clamp(t, 0, Math.max(0, sb.duration - 1e-4));
    const pi = Math.max(0, film.plans.findIndex((p) => t < p.t1)), plan = film.plans[pi] || film.plans[film.plans.length - 1];
    const lt = t - plan.t0, frame = Math.floor(t * 24 + 1e-6);
    const mood = MOODS[plan.mood || (plan.set === 'room' ? 'night' : 'normal')] || MOODS.normal;
    const kind = plan.kind, cardLook = CARD_LOOK[kind] || null;
    const base = cardLook || mood;
    const fps = (plan.type === 'plan' ? plan.fps || mood.fps : 16), ta = Math.floor(lt * fps + 1e-6) / fps;
    const k = gate.k;
    fg.setTransform(1, 0, 0, 1, 0, 0); fg.globalAlpha = 1; fg.globalCompositeOperation = 'source-over'; fg.filter = 'none';
    let src = fc, exposure = 1, useMask = false, expo = 1;
    const kk = gate.w / 1440, rdp = { frame, sigma: Math.max(.85, 1.1 * kk), gap: Math.max(3.2, 5.5 * kk), h1: .5, h2: .68, h3: .86 };
    let irisState = null;
    if (plan.type === 'plan') {
      fg.setTransform(k, 0, 0, k, 0, 0);
      mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, gate.w, gate.h); mg.setTransform(k, 0, 0, k, 0, 0);
      const res = scene.paint(fg, mg, plan, pi, ta, plan.t0 + ta);
      irisState = res.iris; useMask = Object.values(film.props).some((p) => p.color);
      fg.setTransform(1, 0, 0, 1, 0, 0);
      src = RD.render(fc, rdp);
    } else if (plan.type === 'curtain') {
      fg.fillStyle = '#0e0d0b'; fg.fillRect(0, 0, gate.w, gate.h);
      // film leader : a ring, a cross and the countdown, very faint
      const cxm = gate.w / 2, cym = gate.h / 2, n = 3 - Math.floor(Math.max(0, lt - .5) / .45);
      fg.strokeStyle = 'rgba(200,190,170,.16)'; fg.lineWidth = 5; fg.beginPath(); fg.arc(cxm, cym, gate.w * .27, 0, 7); fg.moveTo(cxm - gate.w * .36, cym); fg.lineTo(cxm + gate.w * .36, cym); fg.moveTo(cxm, cym - gate.w * .36); fg.lineTo(cxm, cym + gate.w * .36); fg.stroke();
      if (lt > .5 && n >= 1) { fg.fillStyle = 'rgba(210,200,180,.2)'; fg.font = `900 ${gate.w * .36}px "${TITLE}"`; fg.textAlign = 'center'; fg.textBaseline = 'middle'; fg.fillText(String(n), cxm, cym); }
      expo = .25 + .6 * ss((lt - .15) / .6);
    } else {
      let sp = specs.get(pi); if (!sp) { sp = cardSpec(plan); specs.set(pi, sp); }
      fg.setTransform(k, 0, 0, k, 0, 0); intertitle(fg, PW, PH, sp, lt); fg.setTransform(1, 0, 0, 1, 0, 0);
    }
    // iris: a mask made in the camera, so it ages with the print
    if (irisState) {
      if (src !== fc) { fg.setTransform(1, 0, 0, 1, 0, 0); fg.drawImage(src, 0, 0); src = fc; }
      iris(fg, gate.w, gate.h, irisState.x * k, irisState.y * k, irisState.r * k, 4);
      if (useMask) { mg.setTransform(1, 0, 0, 1, 0, 0); mg.globalCompositeOperation = 'destination-in'; mg.fillStyle = '#000'; mg.beginPath(); mg.arc(irisState.x * k, irisState.y * k, irisState.r * k, 0, 7); mg.fill(); mg.globalCompositeOperation = 'source-over'; }
    }
    const str = plan.age != null ? .25 + .7 * plan.age : base.str;
    const fp = { frame, strength: str, sepia: base.sepia ?? .26, crank: base.crank ?? 1, exposure: expo, ...(plan.type !== 'plan' ? { halation: 1.4 } : { vignette: 1.7, white: .9 }) };
    const dev = FP.render(src, fp, useMask ? mc : null);
    // curtains: open at the start, close at the end
    const K = plan.type === 'curtain' ? ss((lt - .3) / Math.max(.5, plan.dur - .55)) : plan.type === 'end' ? 1 - ss((lt - (plan.dur - 1.6)) / 1.4) : 1;
    out.setTransform(1, 0, 0, 1, 0, 0); out.fillStyle = '#050404'; out.fillRect(0, 0, cw, ch);
    // a faint warm spill behind the window
    const spill = Math.max(.25, FP.mean * (plan.type === 'curtain' ? expo : 1));
    out.save(); out.beginPath(); out.roundRect(gate.x, gate.y, gate.w, gate.h, Math.round(gate.w * .016)); out.clip();
    out.drawImage(dev, gate.x, gate.y);
    damage(out, gate.x, gate.y, gate.w, gate.h, frame, str);
    out.restore();
    theatre(out, spill, K, t, frame);
  }
  return { renderAt, resize, ready };
}
