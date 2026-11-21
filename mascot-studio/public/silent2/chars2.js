/* Character builder for « Film muet 2 ». Adapted from the Lemo-Opuscar silent-film demo (demo/chars.js), MIT License,
   Copyright (c) 2026 Lemomo (LemoLab), https://github.com/lemomo-ai/lemo-opuscar (full licence text at the top of ./ink.js).
   Instead of hand-written characters, makeChar(spec) builds a drawFigure() character from the script's « cast » line. */
import { form, stroke, catmull, grey, pathOf } from './ink.js';
import { torsoPoint } from './figure.js';
import { PROFILE_ADULT, PROFILE_CHILD, FRONT_CHILD } from './heads.js';

const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const loop = (pts, n = 5) => catmull(pts, true, n);
export function headShape(H, frontPts, profPts, backPts) {
  const w = ss(.35, .95, H.p);
  const base = H.front >= 0 ? frontPts : (backPts || frontPts);
  const fm = H.front >= 0 ? H.f : -H.f;
  return base.map((q, i) => { const r = profPts[i]; return [lerp(q[0] * fm, r[0] * H.f, w) * H.sc, lerp(q[1], r[1], w) * H.sc]; });
}

// ---- head gear: soft cap, beret, bowler ----
const capF = [[-.38, -.33], [-.41, -.41], [-.34, -.5], [-.14, -.55], [.1, -.55], [.3, -.52], [.44, -.46], [.45, -.4], [.4, -.34], [0, -.36]];
const capP = [[-.44, -.24], [-.5, -.34], [-.45, -.46], [-.24, -.55], [0, -.57], [.22, -.54], [.36, -.46], [.4, -.39], [.37, -.31], [0, -.35]];
const capBandF = [[-.37, -.22], [0, -.25], [.37, -.22], [.4, -.28], [.39, -.35], [0, -.37], [-.39, -.35], [-.4, -.28]];
const capBandP = [[-.44, -.14], [0, -.24], [.37, -.21], [.39, -.27], [.38, -.33], [0, -.36], [-.45, -.26], [-.46, -.19]];
const beretF = [[-.42, -.2], [-.5, -.34], [-.44, -.5], [-.2, -.62], [.12, -.64], [.4, -.56], [.55, -.42], [.5, -.28], [.36, -.22], [0, -.3]];
const beretP = [[-.4, -.14], [-.5, -.3], [-.44, -.48], [-.2, -.62], [.1, -.64], [.35, -.56], [.48, -.42], [.44, -.28], [.34, -.24], [0, -.3]];
const gHairF = [[-.42, .3], [-.4, -.1], [-.3, -.32], [0, -.38], [.3, -.32], [.4, -.1], [.42, .3], [.34, .1], [.3, -.12], [.1, -.2], [-.1, -.2], [-.3, -.12], [-.34, .1]];
const gHairP = [[-.3, .36], [-.44, .05], [-.38, -.3], [-.05, -.4], [.25, -.34], [.34, -.2], [.3, -.14], [.18, -.18], [.08, -.1], [0, 0], [-.05, .12], [-.12, .3], [-.2, .38]];
const topF = [[-.42, -.26], [-.4, -.7], [-.37, -1.2], [-.1, -1.24], [.1, -1.24], [.37, -1.2], [.4, -.7], [.42, -.26], [0, -.3]];
const topP = [[-.46, -.18], [-.42, -.7], [-.38, -1.2], [-.12, -1.24], [.12, -1.24], [.34, -1.2], [.4, -.7], [.5, -.24], [0, -.28]];
const bowF = [[-.42, -.26], [-.44, -.46], [-.32, -.7], [-.1, -.8], [.1, -.8], [.32, -.7], [.44, -.46], [.42, -.26], [0, -.3]];
const bowP = [[-.46, -.18], [-.48, -.42], [-.36, -.68], [-.12, -.8], [.12, -.8], [.34, -.68], [.44, -.44], [.5, -.24], [0, -.28]];
// beard (jaw + chin) and moustache, same point count front / profile
const beardF = [[-.34, .0], [-.34, .2], [-.28, .36], [-.15, .48], [0, .56], [.15, .48], [.28, .36], [.34, .2], [.34, .0], [.28, .18], [.2, .33], [.1, .4], [0, .39], [-.1, .4], [-.2, .33], [-.28, .18]];
const beardP = [[-.06, .0], [-.04, .25], [.08, .45], [.28, .56], [.44, .52], [.48, .42], [.45, .38], [.4, .4], [.37, .36], [.32, .3], [.25, .22], [.16, .14], [.08, .08], [.02, .04], [-.01, .02], [-.04, .0]];
const mustF = [[-.21, .27], [-.1, .245], [0, .265], [.1, .245], [.21, .27], [.17, .32], [.08, .3], [0, .31], [-.08, .3], [-.17, .32]];
const mustP = [[.04, .26], [.2, .22], [.38, .24], [.47, .26], [.45, .31], [.4, .3], [.3, .3], [.2, .3], [.1, .3], [.05, .3]];

export function makeChar(spec) {
  const kind = spec.kind || 'adult', child = kind === 'child', old = kind === 'old';
  const body = child ? 'child' : 'adult';
  const g = (k, d) => (spec[k] == null ? d : spec[k]);
  const skin = g('skin', child ? .84 : old ? .74 : .8);
  const shirt = g('shirt', .9), trousers = g('trousers', child ? .78 : .3), shoes = g('shoes', .12);
  const dress = spec.dress, coat = spec.coat, apron = spec.apron, vest = spec.vest;
  const torsoV = dress != null ? dress : coat != null ? coat : shirt, armV = dress != null ? dress : coat != null ? coat : shirt;
  const build = spec.build === 'stocky' ? 1.18 : spec.build === 'thin' ? .88 : 1;
  const ch = {
    name: 'actor', body, line: child ? .034 : .029, skin: { v: skin }, handW: child ? .36 : .31, neckW: child ? .3 : .4,
    leg: dress != null && !child ? { v: .35, w: [.5, .4, .34] } : { v: trousers, w: child ? [.34, .27, .24] : [.56, .44, .38], folds: !child, gap: 5.5 },
    shoe: { v: shoes },
    arm: { v: armV, w: child ? [.36, .33, .3] : coat != null ? [.5, .43, .36] : [.36, .31, .27], sleeve: spec.rolled ? .5 : 1, foreW: [.26, .19] },
    torso: { v: torsoV, grad: .18 },
    torsoW: (child ? 1.08 : 1) * build, torsoD: coat != null ? 1.2 : 1,
  };
  if (vest != null) ch.vest = { v: vest, shoulder: .6, bottom: .72 };
  if (apron != null) ch.skirt = { front: true, v: apron, top: .98, len: child ? 1.6 : 3.3, wz: .62, fx: .44, hemW: 1.42, hatch: 0, tie: true };
  else if (dress != null) ch.skirt = { front: true, v: dress, top: .95, len: child ? 1.55 : 3.2, wz: child ? .72 : .66, fx: .48, hemW: 1.35, hatch: .3 };
  else if (coat != null) ch.skirt = { front: false, v: coat - .01, top: 1.3, len: 2.9, wz: .8, fx: -.3, hemW: 1.2 };
  if (!child && vest != null && apron == null) ch.torsoDetail = vestDetail;
  if (spec.scarf != null) ch.collar = (g2, J, pr, s, lw) => {
    const n = pr.P(J.neck), pts = loop([[n[0] - s * .36, n[1] - s * .12], [n[0] + s * .36, n[1] - s * .12], [n[0] + s * .38, n[1] + s * .08], [n[0], n[1] + s * .14], [n[0] - s * .38, n[1] + s * .08]], 4);
    form(g2, pts, { v: spec.scarf, line: lw * .8, hatch: .1, seed: 301 });
    for (let i = -1; i <= 1; i++) stroke(g2, [[n[0] + i * s * .2 - s * .05, n[1] - s * .1], [n[0] + i * s * .2 + s * .03, n[1] + s * .1]], lw * 1.1, { seed: 302 + i, alpha: .6 });
  };
  else if (!child) ch.collar = collarWhite;
  // ----- head -----
  const hairV = g('hair', old ? .88 : .15), head = { skin: skin + .02, jaw: child ? .92 : 1, chinW: child ? .5 : .44, brow: child ? 1.2 : 2.0, lip: child ? .45 : .36, profile: child ? PROFILE_CHILD : PROFILE_ADULT, age: old ? .8 : 0 };
  if (child) Object.assign(head, { front: FRONT_CHILD, eyeH: 1.35, eyeY: 0, makeup: .7, nose: .85 });
  if (old) head.jaw = 1.04;
  if (spec.bald || (old && spec.hair == null && spec.cap == null)) head.hairMass = { v: hairV, top: -.12, nape: .2, temple: .1 };       // fringe of hair round a bald crown
  else if (spec.longhair || (child && spec.hair != null)) head.hairBack = (g2, H) => { form(g2, loop(headShape(H, gHairF, gHairP)), { v: hairV, line: H.lw * .8, grad: .12, hatch: .3, seed: 311 }); };
  else if (spec.hair != null || !child) head.hairMass = { v: hairV, top: -.2, nape: .22, temple: .2, fringe: true };
  const beardV = g('beard', null), mustV = g('mustache', null), glasses = !!spec.glasses;
  if (beardV != null || mustV != null || glasses) head.beard = (g2, H) => {
    if (beardV != null) form(g2, loop(headShape(H, beardF, beardP), 4), { v: beardV, line: H.lw * .8, grad: .1, hatch: .12, seed: 411 });
    const mv = mustV != null ? mustV : beardV;
    if (mv != null && H.front > -.2) form(g2, loop(headShape(H, mustF, mustP), 4), { v: mv, line: H.lw * .75, grad: .1, hatch: .1, seed: 412 });
    if (glasses && H.front > -.1) glassesDraw(g2, H);
  };
  if (spec.cap != null) head.hat = (g2, H) => {
    const band = loop(headShape(H, capBandF, capBandP, capBandF), 4), pouf = loop(headShape(H, capF, capP, capF), 5), v = spec.cap;
    form(g2, pouf, { v, line: H.lw, grad: .26, hatch: 0, seed: 221, shade: { off: H.sc * .08, a: .14, hatch: .25, seed: 229 } });
    for (let i = 0; i < 6; i++) { const u = (i + .5) / 6, a = headShape(H, [[lerp(-.36, .4, u), -.36]], [[lerp(-.36, .36, u), -.35]])[0], b = headShape(H, [[lerp(-.3, .44, u), -.55 - Math.sin(u * 3) * .03]], [[lerp(-.34, .4, u), -.57]])[0]; stroke(g2, [a, [lerp(a[0], b[0], .5) + .01 * H.sc, lerp(a[1], b[1], .5)], b], H.lw * .45, { seed: 223 + i, alpha: .55 }); }
    form(g2, band, { v: Math.max(0, v - .03), line: H.lw, grad: .2, hatch: 0, seed: 222 });
  };
  else if (spec.beret != null) head.hat = (g2, H) => {
    form(g2, loop(headShape(H, beretF, beretP), 5), { v: spec.beret, line: H.lw, grad: .2, hatch: .45, seed: 321 });
    const c = headShape(H, [[.08, -.64]], [[.05, -.64]])[0]; stroke(g2, [c, [c[0] + .02 * H.sc, c[1] - .07 * H.sc]], H.lw * 1.4, { seed: 322 });
  };
  else if (spec.tophat != null) head.hat = (g2, H) => {
    form(g2, loop(headShape(H, topF, topP), 4), { v: spec.tophat, line: H.lw, grad: .22, hatch: .3, seed: 431 });
    const band = headShape(H, [[-.41, -.42], [0, -.45], [.41, -.42]], [[-.44, -.4], [0, -.44], [.4, -.42]]); stroke(g2, catmull(band, false, 5), H.lw * 3.2, { color: grey(Math.min(1, spec.tophat + .35)), seed: 433 });
    const brim = headShape(H, [[-.56, -.28], [0, -.32], [.56, -.28]], [[-.5, -.18], [0, -.3], [.66, -.22]]); stroke(g2, catmull(brim, false, 5), H.lw * 2.4, { color: grey(Math.max(0, spec.tophat - .05)), seed: 432 });
  };
  else if (spec.bowler != null) head.hat = (g2, H) => {
    form(g2, loop(headShape(H, bowF, bowP), 5), { v: spec.bowler, line: H.lw, grad: .22, hatch: .3, seed: 421 });
    const brim = headShape(H, [[-.5, -.28], [0, -.31], [.5, -.28]], [[-.46, -.18], [0, -.3], [.6, -.22]]); stroke(g2, catmull(brim, false, 5), H.lw * 2.2, { color: grey(Math.max(0, spec.bowler - .05)), seed: 422 });
  };
  if (spec.bow != null && child) { const prev = head.hat; head.hat = (g2, H) => { if (prev) prev(g2, H); else bowDraw(g2, H, spec.bow); }; }
  ch.head = head;
  ch.kind = kind; ch.stoop = old ? .12 : 0;
  return ch;
}

function bowDraw(g, H, v) {   // hair ribbon at the crown
  const c = headShape(H, [[.0, -.5]], [[-.02, -.5]])[0];
  for (const sg of [-1, 1]) form(g, loop([[c[0], c[1]], [c[0] + sg * H.sc * .2, c[1] - H.sc * .12], [c[0] + sg * H.sc * .24, c[1] + H.sc * .02]], 4), { v, line: H.lw * .8, hatch: .1, seed: 331 + sg });
}
function glassesDraw(g, H) {
  const { P, D, sc, lw } = H, eyeY = H.spec.eyeY ?? .045, eyeZ = H.spec.eyeZ ?? .155, prof = H.p > .86;
  g.save();
  const pts = [];
  for (const z of [eyeZ, -eyeZ]) {
    const c = P(.37, eyeY, z), vis = D(.37, z) > -.12, rx = .105 * sc * Math.max(.18, Math.abs(H.cy)), ry = .1 * sc;
    pts.push(c);
    if (!vis && !prof) continue;
    g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.ellipse(c[0], c[1], Math.max(rx, prof ? .02 * sc : 0), ry, 0, 0, 7); g.fill();
    g.strokeStyle = grey(.1); g.lineWidth = Math.max(1, lw * .75); g.beginPath(); g.ellipse(c[0], c[1], Math.max(rx, prof ? .02 * sc : 0), ry, 0, 0, 7); g.stroke();
  }
  if (!prof) { g.beginPath(); g.moveTo(pts[0][0] - sc * .11 * Math.abs(H.cy), pts[0][1]); g.lineTo(pts[1][0] + sc * .11 * Math.abs(H.cy), pts[1][1]); g.stroke(); }
  else { const a = P(.37, eyeY, eyeZ), b = P(-.05, eyeY + .02, eyeZ); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  g.restore();
}
function vestDetail(g, J, pr, s, lw) {
  if (s < 14 || pr.cy < -.25) return;
  const T = (xf, y, xs) => torsoPoint(J, pr, xf, y, xs);
  const v = [T(-.3, 2.3, .14), T(0, 1.62, .42), T(.3, 2.3, .3), T(.12, 2.36, .24), T(-.12, 2.36, .1)];
  form(g, loop(v, 3), { v: .9, line: lw * .8, grad: .1, seed: 236 });
  stroke(g, [T(0, 1.62, .42), T(.02, .8, .4)], lw * .8, { seed: 237 });
  for (let i = 0; i < 4; i++) { const q = T(.06, 1.5 - i * .2, .43); g.fillStyle = grey(.62); g.beginPath(); g.arc(q[0], q[1], s * .02, 0, 7); g.fill(); }
}
function collarWhite(g, J, pr, s, lw) {
  const T = (xf, y, xs) => torsoPoint(J, pr, xf, y, xs);
  const c = pr.cy > -.3 ? loop([T(-.26, 2.33, -.22), T(-.05, 2.28, .16), T(0, 2.4, .22), T(.05, 2.28, .2), T(.26, 2.33, .24), T(.24, 2.5, .2), T(0, 2.47, -.03), T(-.24, 2.5, -.24)], 4)
    : loop([T(-.26, 2.33, -.22), T(.26, 2.33, .24), T(.24, 2.5, .2), T(-.24, 2.5, -.24)], 4);
  form(g, c, { v: .92, line: lw * .85, grad: .18, hatch: 0, seed: 243 });
}
