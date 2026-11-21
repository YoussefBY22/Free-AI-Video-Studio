/* Reusable sets for « Film muet 2 » : shop (watchmaker's workshop with wall clocks), street (cobbles, lamp posts, travelling),
   square (town square with the great clock tower), roof (attic roof, chimney, ladder), room (modest room at night, candle).
   Original compositions in the demo's tonal language (grey values; the Redraw pass inks and hatches them).
   Uses sets_base.js (adapted from the Lemo-Opuscar silent-film demo, MIT, Copyright (c) 2026 Lemomo (LemoLab), licence text at the top of ./ink.js).
   Each set = { back(g, c), front(g, c), anchors(c) } ; c = { PW, PH, gy, s (px per head), camX, t, age }. World x of the script = X * PW. */
import { form, stroke, grey, rectPts, ellipsePts, mottle, catmull } from './ink.js';
import { sky, house, street, sidewalk, lampPost, contactShadow, rnd, window_ } from './sets_base.js';

export { contactShadow };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// round wall clock with a swinging pendulum (case, dial, hands, hanging weight); minute hand follows t
function wallClock(g, x, y, r, t, seed, o = {}) {
  const lw = Math.max(1.4, r * .06);
  form(g, [[x - r * 1.08, y + r * 1.9], [x - r * 1.08, y - r * .3], [x, y - r * 1.5], [x + r * 1.08, y - r * .3], [x + r * 1.08, y + r * 1.9]], { v: o.v ?? .3, line: lw * 1.3, grad: .2, seed, shade: r * .1 });
  form(g, ellipsePts(x, y, r * .86, r * .86, 0, 28), { v: .68, line: lw, seed: seed + 1 });
  form(g, ellipsePts(x, y, r * .74, r * .74, 0, 28), { v: .93, line: lw * .8, seed: seed + 2 });
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; stroke(g, [[x + Math.cos(a) * r * .58, y + Math.sin(a) * r * .58], [x + Math.cos(a) * r * .67, y + Math.sin(a) * r * .67]], lw * (k % 3 ? .6 : 1), { seed: seed + 3 + k, taper: 0 }); }
  const mn = (t * (o.speed ?? 30) + seed * 7) * Math.PI * 2 / 60;
  stroke(g, [[x, y], [x + Math.cos(mn / 12 - 1.57) * r * .44, y + Math.sin(mn / 12 - 1.57) * r * .44]], lw * 1.5, { seed: seed + 20, taper: .1 });
  stroke(g, [[x, y], [x + Math.cos(mn - 1.57) * r * .64, y + Math.sin(mn - 1.57) * r * .64]], lw, { seed: seed + 21, taper: .1 });
  if (o.pendulum !== false) {
    const sw = Math.sin(t * Math.PI * 2 / (o.period ?? 1.1) + seed) * .22, len = r * 1.7, px = x + Math.sin(sw) * len, py = y + r * 1.0 + Math.cos(sw) * len * .72;
    stroke(g, [[x, y + r * 1.0], [px, py]], lw * .9, { seed: seed + 22, taper: 0 });
    form(g, ellipsePts(px, py + r * .12, r * .3, r * .3, 0, 16), { v: .55, line: lw, grad: .3, seed: seed + 23, shade: r * .1 });
  }
}
function floorBoards(g, W, y, H, v = .5) {
  form(g, [[-40, y], [W + 40, y], [W + 40, H + 40], [-40, H + 40]], { v, line: 0, grad: .12, seed: 3 });
  for (let k = 0; k < 7; k++) { const yy = y + (H - y) * (k + 1) / 8 * (1 + k * .05); stroke(g, [[-20, yy], [W + 20, yy]], 1.6, { seed: 40 + k, alpha: .5 }); }
  for (let k = 0; k < 10; k++) { const xx = rnd(k, 5) * W; stroke(g, [[xx, y + 6], [xx - 30, H]], 1.2, { seed: 60 + k, alpha: .35 }); }
  form(g, [[-40, y - 24], [W + 40, y - 24], [W + 40, y + 4], [-40, y + 4]], { v: .38, line: 2, seed: 9 });
}

// ============ SHOP: watchmaker's workshop ============
const SHOP = {
  back(g, c) {
    const { PW: W, PH: H, gy, t } = c, o = -c.camX;
    g.save(); g.translate(o, 0);
    form(g, rectPts(-300, -40, W + 600, gy + 40), { v: .66 - c.age * .05, line: 0, grad: .1, seed: 1 }); mottle(g, -300, 0, W + 600, gy, .16, 3);
    for (let x = -300; x < W + 300; x += 64) stroke(g, [[x, 0], [x, gy]], 1.2, { seed: 100 + x, alpha: .28 });
    form(g, rectPts(-300, gy - H * .22, W + 600, H * .22), { v: .5, line: 2, seed: 2, grad: .08 });   // wainscot
    // window on the left, light
    const wx = W * .06, wy = H * .24, ww = W * .2, wh = H * .34;
    form(g, rectPts(wx - 14, wy - 14, ww + 28, wh + 28), { v: .82, line: 2.2, seed: 4 }); form(g, rectPts(wx, wy, ww, wh), { v: .96, line: 1.6, grad: .06, seed: 5 });
    stroke(g, [[wx + ww / 2, wy], [wx + ww / 2, wy + wh]], 4, { color: grey(.5), seed: 6 }); stroke(g, [[wx, wy + wh * .45], [wx + ww, wy + wh * .45]], 4, { color: grey(.5), seed: 7 });
    form(g, rectPts(wx - 24, wy + wh + 14, ww + 48, 14), { v: .8, line: 1.8, seed: 8 });
    // rows of wall clocks (different sizes), each with its own pendulum period
    const R = H * .05, pos = [[.66, .13, 1.15, 1.3], [.86, .17, .9, 1.0], [.74, .31, .8, 1.15], [.93, .36, .62, .95]];
    pos.forEach(([fx, fy, k, per], i) => wallClock(g, W * fx, H * fy, R * k, t, 10 + i * 40, { v: .26 + (i % 3) * .06, period: per, speed: 20 + i * 7 }));
    // quiet wall behind the heads: a tool board (pegs and hanging tools, low contrast) so faces read against plain paper
    form(g, rectPts(W * .31, H * .2, W * .26, H * .24), { v: .58, line: 1.6, seed: 90, grad: .08 });
    for (let k = 0; k < 5; k++) { const tx = W * (.34 + k * .045); stroke(g, [[tx, H * .24], [tx + (k % 2 ? 4 : -4), H * .24 + 50 + k * 14]], 4, { seed: 91 + k, alpha: .55 }); }
    // shelf under the clocks
    form(g, rectPts(W * .62, H * .46, W * .36, 16), { v: .35, line: 2, seed: 12, shade: 4 });
    g.restore();
    floorBoards(g, W, gy, H, .52);
    // workbench in elevation, to the right
    const b = SHOP.anchors(c), bx0 = b.benchX0, bx1 = b.benchX1, by = b.benchY, th = H * .03;
    form(g, rectPts(bx0 + 20, by + th, 26, gy - by - th), { v: .34, line: 2, seed: 14, shade: 4 }); form(g, rectPts(bx1 - 46, by + th, 26, gy - by - th), { v: .34, line: 2, seed: 15, shade: 4 });
    form(g, rectPts(bx0 + 46, by + th, bx1 - bx0 - 92, (gy - by) * .55), { v: .44, line: 2, grad: .12, seed: 16, shade: 6 });
    form(g, rectPts(bx0 + 70, by + th + 16, (bx1 - bx0) * .3, 56), { v: .5, line: 1.8, seed: 17 }); form(g, rectPts(bx0 + (bx1 - bx0) * .5, by + th + 16, (bx1 - bx0) * .3, 56), { v: .5, line: 1.8, seed: 18 });
    g.fillStyle = grey(.7); for (const kx of [bx0 + 70 + (bx1 - bx0) * .15, bx0 + (bx1 - bx0) * .65]) { g.beginPath(); g.arc(kx, by + th + 44, 5, 0, 7); g.fill(); }
    form(g, rectPts(bx0, by, bx1 - bx0, th), { v: .72, line: 2.2, grad: .12, seed: 19, shade: 4 });
    // on the bench: a tray of parts, a magnifier lamp, a vise
    form(g, rectPts(bx0 + 60, by - 14, 120, 14), { v: .3, line: 1.6, seed: 20 });
    for (let k = 0; k < 6; k++) { g.fillStyle = grey(.78); g.beginPath(); g.arc(bx0 + 78 + k * 17, by - 18, 5, 0, 7); g.fill(); }
    form(g, rectPts(bx1 - 150, by - 40, 60, 40), { v: .25, line: 2, seed: 21, shade: 4 });
    stroke(g, catmull([[bx1 - 120, by - 40], [bx1 - 130, by - 110], [bx1 - 200, by - 150]], false, 6), 5, { seed: 22 });
    form(g, ellipsePts(bx1 - 204, by - 150, 30, 12, .3, 14), { v: .4, line: 2, seed: 23 });
  },
  front(g, c) {   // foreground depth : a hanging lamp cord and shade (top left) and the dark floor coming toward us
    const { PW: W, PH: H, gy } = c;
    stroke(g, [[W * .1, -20], [W * .1, H * .045]], 3, { seed: 95 });
    form(g, [[W * .1 - 46, H * .1], [W * .1 - 16, H * .045], [W * .1 + 16, H * .045], [W * .1 + 46, H * .1]], { v: .2, line: 2.2, seed: 96, shade: 6 });
    const gr = g.createLinearGradient(0, gy + (H - gy) * .35, 0, H); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = gr; g.fillRect(0, gy + (H - gy) * .35, W, H);
  },
  anchors(c) { const { PW: W, PH: H, gy } = c; return { floor: gy, benchY: gy - c.s * 3.5, benchX0: W * .44, benchX1: W * .98, surface: gy - c.s * 3.5 }; },
};

// ============ STREET: cobbles, facades, lamp posts (travelling) ============
const STREET = {
  back(g, c) {
    const { PW: W, PH: H, gy, camX } = c, sl = 0;
    sky(g, W, gy * .8, 6);
    // far row of facades (parallax .55), near row (parallax .85) ; world-anchored, drawn with the demo's house()
    for (const [par, seed0, hs, vv, off] of [[.55, 70, 1.0, .74, 120], [.85, 40, 1.15, .62, 0]]) {
      const pc = camX * par, hw = W * (par < .7 ? .34 : .4);
      for (let i = Math.floor(pc / hw) - 1; i < Math.floor(pc / hw) + Math.ceil(W / hw) + 2; i++) {
        const x = i * hw - pc, v = vv + rnd(i, 3) * .14, hh = H * (.34 + rnd(i, 5) * .12) * hs;
        house(g, { x, w: hw - 8, h: hh, v, floors: 2 + (rnd(i, 7) > .5 ? 1 : 0), base: gy - H * .03 + off * .2, slope: sl, seed: seed0 + ((i % 9) + 9) % 9, stone: rnd(i, 9) > .6,
          shop: par > .7 && rnd(i, 11) > .55 ? { text: ['CLOCKS', 'BAKER', 'NEWS', 'CAFÉ', 'TAILOR'][((i % 5) + 5) % 5], awning: 0 } : null, door: { at: .5 } });
      }
      if (par < .7) { g.fillStyle = 'rgba(244,240,232,.42)'; g.fillRect(0, 0, W, gy); }
    }
    sidewalk(g, W, gy - H * .035, H * .03, sl);
    g.save(); g.translate(-(camX % 120), 0); street(g, W + 240, gy - H * .02, H, sl, 9, .58); g.restore();
  },
  front(g, c) {   // foreground lamp posts sweep past (parallax 1.35)
    const { PW: W, PH: H, camX } = c, fc = camX * 1.35, sp = W * 1.05;
    for (let i = Math.floor(fc / sp) - 1; i < Math.floor(fc / sp) + 3; i++) { const x = i * sp - fc + W * .16; if (x > -80 && x < W + 80) lampPost(g, x, H + 40, H * .8, 1, 90); }
  },
  anchors(c) { return { floor: c.gy, benchY: c.gy - c.s * 3.5, benchX0: 0, benchX1: c.PW, surface: c.gy }; },
};

// ============ SQUARE: the great clock tower ============
const SQUARE = {
  back(g, c) {
    const { PW: W, PH: H, gy, t, camX } = c;
    sky(g, W, gy * .85, 11);
    const o = -camX * .9;
    g.save(); g.translate(o, 0);
    for (const [x, w, h, v, s] of [[-W * .25, W * .45, H * .34, .76, 31], [W * .22, W * .3, H * .3, .7, 32], [W * 1.1, W * .5, H * .36, .74, 33]]) house(g, { x, w, h, v, floors: 2, base: gy - H * .03, slope: 0, seed: s, chimney: true });
    g.fillStyle = 'rgba(244,240,232,.4)'; g.fillRect(o ? -2000 : 0, 0, 5000, gy); g.restore();
    // tower (fixed to the world at x = .66 W)
    g.save(); g.translate(-camX * .95, 0);
    const tx = W * .66, tw = W * .26, top = H * .08, base = gy - H * .03;
    form(g, rectPts(tx - tw / 2, top + H * .2, tw, base - top - H * .2), { v: .74, line: 2.6, grad: .12, seed: 50, shade: 10 }); mottle(g, tx - tw / 2, top + H * .2, tw, base - top, .14, 4);
    for (let yy = top + H * .24; yy < base - 20; yy += 34) stroke(g, [[tx - tw / 2, yy], [tx + tw / 2, yy]], 1.1, { seed: 51 + yy, alpha: .35 });
    form(g, [[tx - tw / 2 - 16, top + H * .2], [tx + tw / 2 + 16, top + H * .2], [tx + tw * .35, top + H * .12], [tx - tw * .35, top + H * .12]], { v: .5, line: 2.2, seed: 52 });
    form(g, [[tx - tw * .4, top + H * .12], [tx + tw * .4, top + H * .12], [tx, top - H * .06]], { v: .3, line: 2.4, seed: 53, shade: 6 });   // spire
    stroke(g, [[tx, top - H * .06], [tx, top - H * .1]], 3, { seed: 54 });
    const cy = top + H * .33, cr = tw * .36;                                                                                              // the great clock face
    form(g, ellipsePts(tx, cy, cr * 1.16, cr * 1.16, 0, 36), { v: .4, line: 3, seed: 55, shade: 10 }); form(g, ellipsePts(tx, cy, cr, cr, 0, 36), { v: .95, line: 2, grad: .08, seed: 56 });
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; stroke(g, [[tx + Math.cos(a) * cr * .78, cy + Math.sin(a) * cr * .78], [tx + Math.cos(a) * cr * .92, cy + Math.sin(a) * cr * .92]], k % 3 ? 3 : 6, { seed: 60 + k, taper: 0 }); }
    const mn = (c.clockTime ?? t * 1.0) * Math.PI * 2 / 60;
    stroke(g, [[tx, cy], [tx + Math.cos(mn / 12 - 1.57) * cr * .5, cy + Math.sin(mn / 12 - 1.57) * cr * .5]], 7, { seed: 80, taper: .1 }); stroke(g, [[tx, cy], [tx + Math.cos(mn - 1.57) * cr * .76, cy + Math.sin(mn - 1.57) * cr * .76]], 4.5, { seed: 81, taper: .1 });
    g.restore();
    street(g, W * 3, gy - H * .02, H, 0, 13, .62);
    form(g, [[0, gy - H * .035], [W, gy - H * .035], [W, gy - H * .01], [0, gy - H * .01]], { v: .78, line: 2, seed: 66 });
    // a small bench
    const bx = W * .3 - camX; form(g, rectPts(bx, gy - c.s * 1.5, c.s * 3.2, 12), { v: .4, line: 2, seed: 70, shade: 3 }); for (const dx of [10, c.s * 3.2 - 22]) form(g, rectPts(bx + dx, gy - c.s * 1.5 + 12, 12, c.s * 1.5 - 12), { v: .3, line: 1.6, seed: 71 });
  },
  front() {},
  anchors(c) { return { floor: c.gy, benchY: c.gy - c.s * 1.5, benchX0: 0, benchX1: c.PW, surface: c.gy }; },
};

// ============ ROOF: attic roof, chimney, ladder ============
const ROOF = {
  back(g, c) {
    const { PW: W, PH: H, gy, t } = c;
    sky(g, W, H, 21, .88);
    for (const [x, w, h, v, s] of [[-40, W * .3, H * .22, .6, 91], [W * .62, W * .5, H * .26, .55, 92]]) house(g, { x, w, h, v, floors: 2, base: gy - H * .06 + h * .5, slope: 0, seed: s, chimney: true });
    g.fillStyle = 'rgba(244,240,232,.35)'; g.fillRect(0, 0, W, gy * .75);
    // moon
    g.fillStyle = grey(.98); g.beginPath(); g.arc(W * .84, H * .12, H * .035, 0, 7); g.fill();
    // the roof slope behind and the flat ledge underfoot
    form(g, [[-30, gy - H * .02], [W * .45, gy - H * .34], [W + 30, gy - H * .12], [W + 30, gy - H * .02]], { v: .34, line: 2.6, grad: .16, seed: 81, shade: 12 });
    for (let k = 1; k < 6; k++) stroke(g, [[-30, gy - H * .02 - k * H * .05], [W + 30, gy - H * .02 - k * H * .03]], 1.4, { seed: 82 + k, alpha: .55 });
    form(g, rectPts(W * .12, gy - H * .3, W * .09, H * .22), { v: .5, line: 2.4, grad: .12, seed: 83, shade: 8 }); form(g, rectPts(W * .1, gy - H * .32, W * .13, 18), { v: .3, line: 2, seed: 84 });   // chimney
    // ladder leaning on the roof edge
    const lx = W * .72, lt = gy - H * .3;
    for (const dx of [0, 62]) stroke(g, [[lx + dx - 40, gy + 8], [lx + dx + 14, lt]], 8, { seed: 85 + dx, taper: .02 });
    for (let k = 0; k < 8; k++) { const u = k / 7.4 + .05; stroke(g, [[lerp(lx - 40, lx + 14, u), lerp(gy + 8, lt, u)], [lerp(lx + 22, lx + 76, u), lerp(gy + 8, lt, u)]], 5, { seed: 90 + k, taper: 0 }); }
    form(g, rectPts(-30, gy - H * .02, W + 60, H * .03), { v: .62, line: 2.4, seed: 99, shade: 5 });
    form(g, rectPts(-30, gy + H * .01, W + 60, H - gy), { v: .26, line: 0, grad: .1, seed: 100 });
    stroke(g, [[-30, gy + H * .01], [W + 30, gy + H * .01]], 3, { seed: 101 });
  },
  front() {},
  anchors(c) { return { floor: c.gy, benchY: c.gy - c.s * 2, benchX0: 0, benchX1: c.PW, surface: c.gy }; },
};

// ============ ROOM: modest room at night, one candle ============
const ROOM = {
  back(g, c) {
    const { PW: W, PH: H, gy, t } = c, fl = .93 + Math.sin(t * 17) * .03 + Math.sin(t * 29) * .02;
    form(g, rectPts(-40, -40, W + 80, gy + 40), { v: .3, line: 0, grad: .08, seed: 1 }); mottle(g, 0, 0, W, gy, .2, 5);
    for (let x = 0; x < W; x += 70) stroke(g, [[x, 0], [x, gy]], 1.2, { seed: 100 + x, alpha: .25 });
    form(g, rectPts(W * .62, H * .14, W * .24, H * .3), { v: .52, line: 2.4, seed: 4, shade: 8 }); form(g, rectPts(W * .62 + 14, H * .14 + 14, W * .24 - 28, H * .3 - 28), { v: .22, line: 1.6, grad: .1, seed: 5 });   // night window
    stroke(g, [[W * .74, H * .14 + 14], [W * .74, H * .44 - 14]], 4, { color: grey(.5), seed: 6 }); g.fillStyle = grey(.8); g.beginPath(); g.arc(W * .8, H * .22, H * .012, 0, 7); g.fill();
    form(g, rectPts(W * .1, H * .2, W * .1, H * .16), { v: .4, line: 2, seed: 7 }); form(g, rectPts(W * .1 + 10, H * .2 + 10, W * .1 - 20, H * .16 - 20), { v: .62, line: 1.4, seed: 8 });                        // a small picture
    form(g, [[-40, gy], [W + 40, gy], [W + 40, H + 40], [-40, H + 40]], { v: .22, line: 0, grad: .1, seed: 9 }); stroke(g, [[-40, gy], [W + 40, gy]], 3, { seed: 10 });
    // table + candle (the light of the scene)
    const a = ROOM.anchors(c), tx0 = a.benchX0, tx1 = a.benchX1, ty = a.benchY;
    form(g, rectPts(tx0, ty, tx1 - tx0, 18), { v: .42, line: 2.2, seed: 11, shade: 4 }); for (const dx of [14, tx1 - tx0 - 30]) form(g, rectPts(tx0 + dx, ty + 18, 16, gy - ty - 18), { v: .3, line: 2, seed: 12 });
    const cx = (tx0 + tx1) / 2, cy = ty;
    form(g, rectPts(cx - 10, cy - 54, 20, 54), { v: .85, line: 1.8, grad: .2, seed: 13 }); form(g, ellipsePts(cx, cy - 2, 30, 7, 0, 14), { v: .35, line: 1.6, seed: 14 });
    ROOM.candle = [cx, cy - 66, fl];
  },
  front(g, c) {    // the candle's pool of light, laid over the actors too (they stand in it)
    const [cx, cy, fl] = ROOM.candle || [c.PW * .7, c.PH * .5, 1], r = c.PH * .55 * fl;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.12, 'rgba(255,255,255,.55)'); gr.addColorStop(.5, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.save(); g.globalCompositeOperation = 'soft-light'; g.fillStyle = gr; g.fillRect(cx - r, cy - r, 2 * r, 2 * r); g.globalCompositeOperation = 'source-over'; g.globalAlpha = .45; g.fillStyle = gr; g.fillRect(cx - r, cy - r, 2 * r, 2 * r); g.restore();
    const fh = 20 * fl; g.fillStyle = grey(.99); g.beginPath(); g.ellipse(cx, cy - fh * .1, 7, fh, 0, 0, 7); g.fill(); stroke(g, [[cx, cy + 8], [cx, cy - 4]], 2, { seed: 15 });
  },
  anchors(c) { const { PW: W, gy } = c; return { floor: gy, benchY: gy - c.s * 3.1, benchX0: W * .5, benchX1: W * .94, surface: gy - c.s * 3.1 }; },
};

export const SETS = { shop: SHOP, street: STREET, square: SQUARE, roof: ROOF, room: ROOM };
