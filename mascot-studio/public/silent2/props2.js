/* Props for « Film muet 2 » (clock, watch, spring, coin, tool, letter, lantern, ball, gear), drawn in the demo's ink + wash language.
   Adapted from the Lemo-Opuscar silent-film demo, MIT License, Copyright (c) 2026 Lemomo (LemoLab) (licence text at the top of ./ink.js).
   drawProp(g, kind, x, y, r, rot, o): r = size in px (about the radius), o = { t (seconds), flat: '#rrggbb' to paint a colour mask, stretch, glow }. */
import { form, stroke, ink, catmull, ellipsePts, grey } from './ink.js';

const tint = (hex, v) => { const n = parseInt(hex.slice(1), 16), k = .5 + v * .62, c = (s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k))); return `rgb(${c(16)},${c(8)},${c(0)})`; };
function shape(g, pts, st, o) {
  if (o.flat) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fillStyle = tint(o.flat, st.v ?? .6); g.fill(); return; }
  form(g, pts, st);
}
const circ = (r, n = 28) => ellipsePts(0, 0, r, r, 0, n);
const lwOf = (r) => Math.max(1.3, r * .07);

export function drawProp(g, kind, x, y, r, rot = 0, o = {}) {
  g.save(); g.translate(x, y);
  const lw = lwOf(r), t = o.t || 0;
  if (kind === 'watch') {
    g.save(); g.rotate(rot);
    if (!o.flat) { const ch = catmull([[0, -r * .95], [r * .5, -r * 1.55], [r * 1.05, -r * 1.25], [r * 1.25, -r * .3], [r * .7, r * .1]], false, 6); stroke(g, ch, lw * 1.1, { seed: 7, color: grey(.3) }); }
    shape(g, [[-r * .14, -r * 1.2], [r * .14, -r * 1.2], [r * .16, -r * .92], [-r * .16, -r * .92]], { v: .5, line: lw * .8, seed: 3 }, o);
    shape(g, circ(r), { v: .62, line: lw * 1.2, grad: .3, seed: 1, shade: r * .12 }, o);
    shape(g, circ(r * .82), { v: .92, line: lw * .7, grad: .1, seed: 2 }, o);
    if (!o.flat) {
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; stroke(g, [[Math.cos(a) * r * .66, Math.sin(a) * r * .66], [Math.cos(a) * r * .76, Math.sin(a) * r * .76]], lw * (k % 3 ? .6 : 1), { seed: 20 + k, taper: 0 }); }
      const m = t * .8 + .3; for (const [len, w, ang] of [[.55, 1.1, -m * .08 - 1.9], [.72, .7, -m - .6]]) stroke(g, [[0, 0], [Math.cos(ang) * r * len, Math.sin(ang) * r * len]], lw * w, { seed: 30, taper: .1 });
    }
    g.restore();
  } else if (kind === 'clock') {
    const rr = r * 1.15;
    if (o.ring) g.rotate(Math.sin(t * 60) * .05);
    shape(g, [[-rr * 1.05, rr * 1.1], [-rr * 1.05, -rr * .4], [0, -rr * 1.42], [rr * 1.05, -rr * .4], [rr * 1.05, rr * 1.1]], { v: .3, line: lw * 1.3, grad: .2, seed: 5, shade: r * .1 }, o);
    shape(g, circ(rr * .8), { v: .66, line: lw, seed: 6 }, o); shape(g, circ(rr * .68), { v: .93, line: lw * .8, seed: 7 }, o);
    if (!o.flat) {
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; stroke(g, [[Math.cos(a) * rr * .54, Math.sin(a) * rr * .54], [Math.cos(a) * rr * .62, Math.sin(a) * rr * .62]], lw * .7, { seed: 40 + k, taper: 0 }); }
      const mn = (o.time ?? t) * Math.PI * 2 / 60; for (const [len, w, a] of [[.42, 1.3, mn / 12 - Math.PI / 2], [.6, .8, mn - Math.PI / 2]]) stroke(g, [[0, 0], [Math.cos(a) * rr * len, Math.sin(a) * rr * len]], lw * w, { seed: 50, taper: .1 });
      g.fillStyle = grey(.1); g.beginPath(); g.arc(0, 0, lw * .9, 0, 7); g.fill();
    }
  } else if (kind === 'spring') {
    g.rotate(rot); const L = r * (o.stretch ?? 1) * 2.6, n = 7, pts = [];
    for (let i = 0; i <= n * 8; i++) { const u = i / (n * 8), a = u * n * Math.PI * 2; pts.push([(u - .5) * L, Math.sin(a) * r * .45]); }
    if (o.flat) { g.strokeStyle = tint(o.flat, .6); g.lineWidth = lw * 2; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }
    else { stroke(g, pts, lw * 2.6, { seed: 9, color: grey(.5), taper: .02 }); stroke(g, pts, lw * 1.2, { seed: 10, color: grey(.16), taper: .02 }); }
  } else if (kind === 'coin') {
    g.rotate(rot); shape(g, circ(r * .8), { v: .72, line: lw, grad: .3, seed: 11, shade: r * .1 }, o);
    if (!o.flat) { stroke(g, ellipsePts(0, 0, r * .6, r * .6, 0, 22).concat([[r * .6, 0]]), lw * .6, { seed: 12, taper: 0, alpha: .8 }); stroke(g, [[-r * .2, r * .05], [0, -r * .25], [r * .2, r * .05]], lw * .8, { seed: 13 }); }
  } else if (kind === 'tool') {   // small hammer
    g.rotate(rot);
    shape(g, [[-r * 1.1, -r * .1], [r * .7, -r * .1], [r * .7, r * .12], [-r * 1.1, r * .12]], { v: .5, line: lw, seed: 14, cyl: 0 }, o);
    shape(g, [[r * .5, -r * .42], [r * 1.0, -r * .42], [r * 1.0, r * .42], [r * .5, r * .42]], { v: .3, line: lw * 1.1, seed: 15, shade: r * .1 }, o);
  } else if (kind === 'letter') {
    g.rotate(rot); const w = r * 1.5, h = r * 1;
    shape(g, [[-w, -h], [w, -h], [w, h], [-w, h]], { v: .92, line: lw, seed: 16, shade: r * .05 }, o);
    if (!o.flat) { stroke(g, [[-w, -h], [0, h * .15], [w, -h]], lw * .8, { seed: 17 }); stroke(g, [[-w, h], [-w * .2, -h * .1]], lw * .5, { seed: 18, alpha: .7 }); stroke(g, [[w, h], [w * .2, -h * .1]], lw * .5, { seed: 19, alpha: .7 }); g.fillStyle = grey(.2); g.beginPath(); g.arc(0, h * .15, r * .16, 0, 7); g.fill(); }
  } else if (kind === 'lantern') {
    if (o.glow && !o.flat) { const c = g.createRadialGradient(0, 0, 0, 0, 0, r * 3.2); c.addColorStop(0, 'rgba(255,255,255,.75)'); c.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = c; g.beginPath(); g.arc(0, 0, r * 3.2, 0, 7); g.fill(); }
    shape(g, [[-r * .5, -r * .8], [r * .5, -r * .8], [r * .62, r * .9], [-r * .62, r * .9]], { v: o.glow ? .95 : .8, line: lw * 1.2, grad: .2, seed: 21 }, o);
    shape(g, [[-r * .66, -r * .78], [r * .66, -r * .78], [0, -r * 1.3]], { v: .2, line: lw, seed: 22 }, o);
    if (!o.flat) { stroke(g, catmull([[-r * .4, -r * 1.05], [0, -r * 1.9], [r * .4, -r * 1.05]], false, 5), lw, { seed: 23 }); stroke(g, [[0, -r * .6], [0, r * .8]], lw * .6, { seed: 24, alpha: .7 }); }
  } else if (kind === 'gear') {
    g.rotate(rot); const n = 10, pts = [];
    for (let i = 0; i < n * 4; i++) { const a = i / (n * 4) * Math.PI * 2, tooth = (i % 4 === 1 || i % 4 === 2) ? 1 : .78; pts.push([Math.cos(a) * r * tooth, Math.sin(a) * r * tooth]); }
    shape(g, pts, { v: .5, line: lw, grad: .3, seed: 25, shade: r * .1 }, o);
    if (!o.flat) { form(g, circ(r * .3, 16), { v: .9, line: lw * .8, seed: 26 }); for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; stroke(g, [[Math.cos(a) * r * .3, Math.sin(a) * r * .3], [Math.cos(a) * r * .66, Math.sin(a) * r * .66]], lw * 1.3, { seed: 27 + k, taper: 0 }); } }
  } else {   // ball
    g.rotate(rot); shape(g, circ(r), { v: .45, line: lw * 1.2, grad: .32, seed: 31, shade: r * .16 }, o);
    if (!o.flat) { stroke(g, catmull([[-r * .9, -r * .3], [-r * .3, r * .05], [r * .3, r * .05], [r * .9, -r * .3]], false, 5), lw * .8, { seed: 32 }); stroke(g, [[0, -r * .95], [0, r * .95]], lw * .6, { seed: 33, alpha: .7 }); }
  }
  g.restore();
}
export const propBase = (kind) => ({ watch: .3, clock: .45, spring: .3, coin: .22, tool: .3, letter: .3, lantern: .3, ball: .3, gear: .3 })[kind] ?? .3;   // size in heads
export const ROLLS = new Set(['watch', 'coin', 'ball', 'gear']);
