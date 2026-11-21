// Style "diorama" : petite scene 3D posee sur un socle, fond papier, rendu pixel art (basse resolution, 64 couleurs, tramage) et contour encre.
// Inspire du depot MIT https://github.com/sloemo01/diorama (Copyright (c) sloemo01) : idee du rendu pixel + contour + palette reduite + camera trois-quarts,
// ici reecrit pour le studio (tout en geometrie construite, scenes pilotees par balises, rendu fonction pure du temps).
import * as THREE from 'three';
import { createHud } from '/hud.js';

const { sin, cos, abs, max, min, PI, floor, round, atan2, sqrt } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const back = (x) => { x = clamp(x); const c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const lerp = (a, b, k) => a + (b - a) * k;
const parts = (arg) => String(arg || '').split(';').map((s) => s.trim()).filter(Boolean);
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export const SCENES = ['title', 'bank', 'office', 'home', 'street', 'shop', 'cafe', 'vault', 'rain', 'end'];

// ---------- palette de 64 couleurs (le rendu final ne montre que celles-ci) ----------
const PAL = (() => {
  const out = [];
  const hsl = (h, s, l) => { const a = s * min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return l - a * max(-1, min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
  for (const h of [4, 24, 44, 90, 150, 195, 220, 265, 320]) for (const l of [0.22, 0.36, 0.5, 0.65, 0.8]) out.push(hsl(h, h === 44 ? 0.8 : 0.55, l));   // 45 teintes
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.substr(i, 2), 16) / 255);
  for (const c of ['#1c1a17', '#3b3833', '#5e5a52', '#85807415'.slice(0, 7), '#aaa597', '#cfc8b8', '#e6e0d2', '#f4f1ea', '#f0c49c', '#d49a6e', '#9a6a46', '#5a3a22', '#f5c542', '#c9962b', '#ffffff', '#7a4a2a', '#cfe3f0', '#456a8c', '#2c3e2f']) out.push(hex(c));
  while (out.length < 64) out.push(out[out.length - 1]);
  return out.slice(0, 64);
})();

// ---------- police pixel 5 x 7 (meme table que le style jeu pixel) ----------
const FONT = '000000000000005F00000007000700147F147F14242A7F2A12231308646236495522500005030000001C2241000041221C0014083E081408083E080800503000000808080808006060000020100804023E5149453E00427F400042615149462141454B311814127F1027454545393C4A49493001710905033649494936064949291E003636000000563600000814224100141414141400412214080201510906324979413E7E1111117E7F494949363E414141227F4141221C7F494949417F090909013E4149497A7F0808087F00417F41002040413F017F081422417F404040407F020C027F7F0408107F3E4141413E7F090909063E4151215E7F09192946464949493101017F01013F4040403F1F2040201F3F4038403F631408146307087008076151494543';
const clean = (str) => String(str).toUpperCase().replace(/[‘’]/g, "'").replace(/[^ -Z]/g, ' ');
const DOLLAR = ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'];

// ---------- materiaux et geometries partages (memoire raisonnable) ----------
const MATS = new Map(), GEOS = new Map();
const mat = (c, e) => { const k = c + (e || ''); if (!MATS.has(k)) MATS.set(k, new THREE.MeshLambertMaterial(e ? { color: c, emissive: e } : { color: c })); return MATS.get(k); };
const geo = (k, f) => { if (!GEOS.has(k)) GEOS.set(k, f()); return GEOS.get(k); };
function put(parent, g, m, x, y, z) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; }
// boite posee : (x, z) centre, y = dessous
const bx = (p, w, h, d, c, x, y, z, e) => put(p, geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), mat(c, e), x, y + h / 2, z);
const cy = (p, r, h, c, x, y, z, seg = 14, e) => put(p, geo(`c${r},${h},${seg}`, () => new THREE.CylinderGeometry(r, r, h, seg)), mat(c, e), x, y + h / 2, z);
const ball = (p, r, c, x, y, z) => put(p, geo(`s${r}`, () => new THREE.SphereGeometry(r, 10, 8)), mat(c), x, y, z);
function pix(p, rows, cell, c, x, y, z, e) { const g = new THREE.Group(); g.position.set(x, y, z); rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') bx(g, cell, cell, cell * 0.6, c, (i - (row.length - 1) / 2) * cell, (rows.length - 1 - j) * cell, 0, e); }); p.add(g); return g; }
const ground = (p, c) => bx(p, 5, 0.15, 5, c, 0, -0.15, 0);
function tree(p, x, z, s = 1) { bx(p, 0.18 * s, 0.6 * s, 0.18 * s, '#7a4a2a', x, 0, z); bx(p, 0.8 * s, 0.7 * s, 0.8 * s, '#4f9a4f', x, 0.5 * s, z); bx(p, 0.5 * s, 0.5 * s, 0.5 * s, '#68b862', x, 1.1 * s, z); }
function lamp(p, x, z, on = false) { cy(p, 0.05, 1.7, '#3b3833', x, 0, z, 6); bx(p, 0.26, 0.26, 0.26, on ? '#f5c542' : '#cfc8b8', x, 1.7, z, on ? '#7a5a10' : undefined); }

// ---------- petit personnage articule en blocs (pas de visage detaille) ----------
const SK = '#f0c49c', INK = '#1c1a17';
function makeToy(shirt, hair, long, pants = '#3b3f58') {
  const root = new THREE.Group(), o = { root };
  const leg = (sx) => { const p = new THREE.Group(); p.position.set(sx * 0.13, 0.55, 0); bx(p, 0.18, 0.55, 0.2, pants, 0, -0.55, 0); bx(p, 0.2, 0.1, 0.27, INK, 0, -0.55, 0.035); root.add(p); return p; };
  o.legL = leg(-1); o.legR = leg(1);
  bx(root, 0.5, 0.62, 0.3, shirt, 0, 0.55, 0);
  const arm = (sx) => { const p = new THREE.Group(); p.position.set(sx * 0.34, 1.1, 0); bx(p, 0.15, 0.4, 0.15, shirt, 0, -0.4, 0); bx(p, 0.14, 0.13, 0.14, SK, 0, -0.52, 0); root.add(p); return p; };
  o.armL = arm(-1); o.armR = arm(1);
  const head = new THREE.Group(); head.position.set(0, 1.17, 0);
  bx(head, 0.44, 0.4, 0.4, SK, 0, 0, 0); bx(head, 0.48, 0.14, 0.44, hair, 0, 0.3, 0);
  if (long) { bx(head, 0.48, 0.38, 0.1, hair, 0, -0.04, -0.2); bx(head, 0.1, 0.34, 0.1, hair, 0.28, -0.1, -0.1); }
  bx(head, 0.06, 0.07, 0.04, INK, -0.1, 0.2, 0.2); bx(head, 0.06, 0.07, 0.04, INK, 0.1, 0.2, 0.2);
  root.add(head); o.head = head; o.baseY = 0; o.bob = 0;
  root.scale.setScalar(0.92);
  return o;
}
// poses : a chaque image tout est recalcule depuis t
function pose(c, kind, t, speak, ph = 0) {
  const { legL, legR, armL, armR, head } = c;
  legL.rotation.x = legR.rotation.x = armL.rotation.x = armR.rotation.x = 0; armL.rotation.z = -0.08; armR.rotation.z = 0.08;
  head.rotation.set(0, 0, 0); let bob = 0;
  if (kind === 'walk') { const w = t * 8 + ph; legL.rotation.x = sin(w) * 0.7; legR.rotation.x = -sin(w) * 0.7; armL.rotation.x = -sin(w) * 0.6; armR.rotation.x = sin(w) * 0.6; bob = abs(sin(w)) * 0.06; }
  else if (kind === 'type') { armL.rotation.x = -1.2 + sin(t * 19 + ph) * 0.07; armR.rotation.x = -1.2 + sin(t * 17 + ph + 2) * 0.07; armL.rotation.z = 0.1; armR.rotation.z = -0.1; head.rotation.x = 0.14; legL.rotation.x = legR.rotation.x = -1.55; }
  else if (kind === 'sit') { legL.rotation.x = legR.rotation.x = -1.55; armL.rotation.x = armR.rotation.x = -0.7; armL.rotation.z = 0.12; armR.rotation.z = -0.12; head.rotation.y = sin(t * 0.7 + ph) * 0.12; }
  else if (kind === 'cheer') { armL.rotation.x = -2.7 + sin(t * 9 + ph) * 0.25; armR.rotation.x = -2.7 - sin(t * 9 + ph) * 0.25; armL.rotation.z = -0.25; armR.rotation.z = 0.25; bob = abs(sin(t * 6 + ph)) * 0.12; }
  else if (kind === 'slump') { head.rotation.x = 0.5; armL.rotation.z = -0.04; armR.rotation.z = 0.04; armL.rotation.x = armR.rotation.x = 0.1; bob = sin(t * 1.3) * 0.015; }
  else { armL.rotation.z = -0.1 - sin(t * 1.6 + ph) * 0.03; armR.rotation.z = 0.1 + sin(t * 1.6 + ph) * 0.03; head.rotation.y = sin(t * 0.8 + ph) * 0.15; bob = sin(t * 1.7 + ph) * 0.012; }
  if (speak && kind !== 'walk' && kind !== 'type' && kind !== 'cheer') { armR.rotation.x = -1.0 + sin(t * 7 + ph) * 0.45; armR.rotation.z = 0.32; if (kind === 'idle' || kind === 'sit') armL.rotation.x = -0.3 + sin(t * 5 + ph) * 0.2; head.rotation.x += sin(t * 9 + ph) * 0.07; }
  c.root.position.y = c.baseY + bob;
}
const faceTo = (c, dx, dz) => { c.root.rotation.y = atan2(dx, dz); };

const NAME_COL = { SAM: ['#3d7be0', '#5a3a22', false], ALEX: ['#e2603a', '#1c1a17', true] };
const EXTRA_COL = [['#3fa66b', '#8a5a2a', false], ['#8a5ad6', '#1c1a17', true], ['#e0b13a', '#5a3a22', false], ['#d6457a', '#3b3833', true]];

// ---------- les scenes : chacune construit un groupe une fois, puis update(lt, dur, t) le met en place ----------
const BUILD = {
  title(g, X) {
    ground(g, '#e9dcae');
    const coins = [];
    for (let i = 0; i < 8; i++) { const m = cy(g, 0.75 - (i % 2) * 0.03, 0.14, i % 3 === 1 ? '#c9962b' : '#f5c542', (i % 2) * 0.04, i * 0.14, (i % 3) * 0.03, 16); coins.push(m); }
    const big = new THREE.Group(); big.position.set(0, 2.25, 0); g.add(big);
    const bc = cy(big, 0.95, 0.2, '#f5c542', 0, -0.1, 0, 20); bc.rotation.x = PI / 2; bc.position.y = 0;
    const rim = cy(big, 0.7, 0.24, '#c9962b', 0, -0.12, 0, 20); rim.rotation.x = PI / 2; rim.position.y = 0;
    const sign = pix(big, DOLLAR, 0.17, '#7a5a10', 0, -0.6, 0.13);
    const sign2 = pix(big, DOLLAR, 0.17, '#7a5a10', 0, -0.6, -0.13); sign2.rotation.y = PI;
    const sacks = [[-1.7, 0.9], [1.8, 1.2], [1.3, -1.3]].map(([x, z]) => { const s = new THREE.Group(); s.position.set(x, 0, z); g.add(s); const b = ball(s, 0.45, '#b9925a', 0, 0.38, 0); b.scale.y = 0.85; bx(s, 0.22, 0.14, 0.22, '#7a4a2a', 0, 0.72, 0); pix(s, DOLLAR, 0.07, '#f4f1ea', 0, 0.2, 0.4); return s; });
    const loose = [[-1.1, 1.6], [0.9, 1.7], [-1.9, -0.5], [1.9, 0.0]].map(([x, z], i) => cy(g, 0.22, 0.06, '#f5c542', x, 0, z, 12));
    tree(g, -1.9, -1.8, 0.9); tree(g, 2, -1.9, 0.8);
    return (lt, dur, t) => {
      coins.forEach((m, i) => { const k = back((lt - 0.08 * i) / 0.3); m.scale.set(k, k, k); });
      big.position.y = 2.1 + 0.12 * sin(t * 2) ; big.rotation.y = t * 1.8; const k = back((lt - 0.5) / 0.4); big.scale.setScalar(max(k, 0.001));
      sacks.forEach((s, i) => { const kk = back((lt - 0.7 - i * 0.12) / 0.3); s.scale.setScalar(max(kk, 0.001)); });
      loose.forEach((m, i) => { const kk = back((lt - 0.9 - i * 0.1) / 0.3); m.scale.setScalar(max(kk, 0.001)); m.rotation.y = t * 2 + i; });
    };
  },
  bank(g, X) {
    ground(g, '#cfc8b8'); bx(g, 5, 0.01, 1.2, '#7aa86a', 0, 0, -2.0);
    bx(g, 3.4, 0.3, 1.5, '#e6e0d2', 0, 0, 0.45);                                  // socle
    bx(g, 2.2, 0.1, 0.5, '#e6e0d2', 0, 0, 1.65); bx(g, 2.8, 0.2, 0.4, '#e6e0d2', 0, 0, 1.35);   // marches
    bx(g, 3.2, 2.4, 2.0, '#f1e6c9', 0, 0.3, -0.5);                                 // corps
    bx(g, 3.5, 0.2, 2.4, '#8f8a7e', 0, 2.7, -0.4);                                 // toit
    const ped = put(g, geo('ped', () => new THREE.CylinderGeometry(1, 1, 1, 3).rotateX(-PI / 2).scale(2.0, 0.7, 0.6)), mat('#e6e0d2'), 0, 3.25, 0.6); ped.scale.set(1.0, 1.0, 1.0);
    bx(g, 3.4, 0.28, 0.8, '#e6e0d2', 0, 2.42, 0.78);                               // entablement
    for (const x of [-1.35, -0.45, 0.45, 1.35]) cy(g, 0.13, 2.1, '#f4f1ea', x, 0.3, 0.9, 10);
    bx(g, 1.7, 0.5, 0.06, '#27406a', 0, 1.95, 0.53); pix(g, DOLLAR, 0.07, '#f5c542', 0, 1.75 + 0.0, 0.58, '#7a5a10');
    for (const x of [-1.3, 1.3]) bx(g, 0.5, 0.7, 0.05, '#cfe3f0', x, 1.0, 0.52, '#3a5a70');
    const hinge = new THREE.Group(); hinge.position.set(-0.4, 0.3, 0.55); g.add(hinge); bx(hinge, 0.8, 1.3, 0.07, '#6a3d1f', 0.4, 0, 0);
    bx(g, 0.74, 1.24, 0.04, '#2a1a10', 0, 0.3, 0.5);
    tree(g, -2.0, -1.8, 1); tree(g, 2.0, -1.7, 0.9); lamp(g, -1.9, 1.7, true); lamp(g, 1.9, 1.7, true);
    bx(g, 0.8, 0.02, 1.2, '#b9b09c', 0, 0, 2.2);
    const A = X.mk(X.A), B = X.mk(X.B); g.add(A.root, B.root);
    const walk = (c, x0, x1, delay, ph, t, lt) => {
      const k = clamp((lt - delay) / 2.4), z0 = 2.3, z1 = 0.72, px = lerp(x0, x1, ease(k)), pz = lerp(z0, z1, k);
      c.root.position.x = px; c.root.position.z = pz; c.baseY = pz < 1.2 ? 0.3 : pz < 1.55 ? 0.2 : pz < 1.9 ? 0.1 : 0;
      faceTo(c, x1 - x0, z1 - z0); pose(c, k > 0 && k < 1 ? 'walk' : 'idle', t, false, ph);
      c.root.visible = k < 0.96; return k;
    };
    return (lt, dur, t) => {
      const ka = walk(A, -1.9, -0.2, 0.2, 0, t, lt), kb = walk(B, 1.9, 0.25, 0.9, 2, t, lt);
      hinge.rotation.y = -1.25 * ease(max(ka, kb) * 4 - 3);
    };
  },
  office(g, X) {
    ground(g, '#a9b8c6'); bx(g, 5, 2.7, 0.2, '#e6e0d2', 0, 0, -2.4); bx(g, 1.6, 1.0, 0.05, '#cfe3f0', -0.6, 1.2, -2.27, '#3a5a70'); bx(g, 0.1, 1.0, 0.07, '#85807a', -0.6, 1.2, -2.26);
    const desk = (x) => { bx(g, 1.7, 0.1, 0.85, '#9a6a46', x, 0.7, -1.7); for (const dx of [-0.75, 0.75]) bx(g, 0.1, 0.7, 0.75, '#7a4a2a', x + dx, 0, -1.7); };
    desk(-1.3); desk(1.3);
    bx(g, 0.62, 0.42, 0.05, '#3b3833', -1.3, 0.98, -1.95); bx(g, 0.54, 0.34, 0.03, '#456a8c', -1.3, 1.02, -1.92, '#1f3a52'); bx(g, 0.12, 0.2, 0.12, '#3b3833', -1.3, 0.8, -1.95);
    bx(g, 0.5, 0.05, 0.3, '#3b3833', -1.3, 0.8, -1.55); bx(g, 0.62, 0.42, 0.05, '#3b3833', 1.3, 0.98, -1.95); bx(g, 0.54, 0.34, 0.03, '#5d8f6a', 1.3, 1.02, -1.92, '#254a30');
    bx(g, 0.5, 0.08, 0.5, '#2b3a55', -1.3, 0.45, -0.95); bx(g, 0.5, 0.45, 0.08, '#2b3a55', -1.3, 0.5, -0.68); cy(g, 0.05, 0.45, '#3b3833', -1.3, 0, -0.95, 6);
    bx(g, 0.5, 1.1, 0.5, '#85807a', 2.1, 0, -0.5); for (const y of [0.35, 0.7]) bx(g, 0.44, 0.02, 0.02, '#3b3833', 2.1, y, -0.24);
    bx(g, 0.3, 0.3, 0.3, '#7a4a2a', -2.1, 0, -1.9); ball(g, 0.3, '#4f9a4f', -2.1, 0.55, -1.9); ball(g, 0.2, '#68b862', -2.0, 0.8, -1.85);
    const piles = [0, 1, 2, 3, 4, 5].map((i) => bx(g, 0.5, 0.06, 0.36, i % 2 ? '#ffffff' : '#e6e0d2', 1.3 + (i % 3 - 1) * 0.03, 0.8 + i * 0.06, -1.55));
    const floorP = [0, 1, 2, 3, 4].map((i) => bx(g, 0.4, 0.07, 0.3, '#ffffff', 0.2 + (i % 2) * 0.02, i * 0.07, 0.8));
    const A = X.mk(X.A), B = X.mk(X.B); g.add(A.root, B.root); bx(B.armR, 0.3, 0.04, 0.22, '#ffffff', 0, -0.62, 0.12);
    A.root.position.set(-1.3, 0, -0.95); A.baseY = 0.0; faceTo(A, 0, -1);
    return (lt, dur, t) => {
      pose(A, 'type', t, false, 0); A.root.position.y = abs(sin(t * 3)) * 0.01;
      const bxp = 0.5 + 1.3 * sin(t * 0.8), vx = cos(t * 0.8); B.baseY = 0; B.root.position.set(bxp, 0, -0.1); faceTo(B, vx, 0.0001); pose(B, 'walk', t, false, 2);
      piles.forEach((m, i) => { m.visible = lt > 0.5 + 0.45 * i; }); floorP.forEach((m, i) => { m.visible = lt > 1.2 + 0.7 * i; });
    };
  },
  home(g, X) {
    ground(g, '#b98a5c'); bx(g, 5, 2.6, 0.2, '#d8c8a8', 0, 0, -2.4); bx(g, 3.2, 0.02, 2.2, '#c9604a', 0, 0, 0.2);
    bx(g, 2.4, 0.45, 0.9, '#4a6fa5', 0, 0, -1.5); bx(g, 2.4, 0.55, 0.22, '#3b5a8a', 0, 0.45, -1.85); for (const sx of [-1, 1]) bx(g, 0.26, 0.62, 0.9, '#3b5a8a', sx * 1.25, 0, -1.5);
    bx(g, 1.2, 0.08, 0.6, '#7a4a2a', 0, 0.4, 0.0); for (const [dx, dz] of [[-0.5, -0.22], [0.5, -0.22], [-0.5, 0.22], [0.5, 0.22]]) bx(g, 0.08, 0.4, 0.08, '#5a3a22', dx, 0, dz);
    cy(g, 0.09, 0.11, '#f4f1ea', -0.3, 0.48, 0.0, 8); cy(g, 0.09, 0.11, '#f4f1ea', 0.3, 0.48, 0.0, 8);
    bx(g, 0.9, 0.7, 0.05, '#7a4a2a', -1.2, 1.4, -2.27); bx(g, 0.76, 0.56, 0.03, '#e0b86a', -1.2, 1.47, -2.25); bx(g, 0.4, 0.3, 0.03, '#5d8f6a', -1.2, 1.6, -2.23);
    lamp(g, 2.0, -1.9, true); tree(g, -2.1, -0.4, 0.8);
    const A = X.mk(X.A), B = X.mk(X.B); g.add(A.root, B.root);
    A.root.position.set(-0.55, 0, -1.4); B.root.position.set(0.55, 0, -1.4); A.baseY = B.baseY = -0.03; A.root.rotation.y = 0.4; B.root.rotation.y = -0.4;
    return (lt, dur, t) => { pose(A, 'sit', t, X.speaking(X.A, t), 0); pose(B, 'sit', t, X.speaking(X.B, t), 2); };
  },
  street(g, X) {
    ground(g, '#bdb6a6'); bx(g, 5, 0.02, 1.7, '#4a4a52', 0, 0, 0.35);
    for (let i = 0; i < 6; i++) bx(g, 0.5, 0.025, 0.1, '#f5c542', -2.1 + i * 0.85, 0, 0.35);
    bx(g, 5, 0.06, 0.12, '#e6e0d2', 0, 0, -0.5); bx(g, 5, 0.06, 0.12, '#e6e0d2', 0, 0, 1.2);
    [[-1.7, 1.5, 2.6, '#c97a5a'], [0, 1.7, 3.6, '#7aa0c0'], [1.75, 1.4, 2.2, '#e0b86a']].forEach(([x, w, h, c]) => { bx(g, w, h, 1.4, c, x, 0, -1.6); for (let j = 0; j < Math.floor(h / 0.8); j++) for (const dx of [-0.4, 0.4]) bx(g, 0.3, 0.4, 0.05, '#cfe3f0', x + dx, 0.5 + j * 0.8, -0.88, '#2f4a5c'); bx(g, 0.4, 0.55, 0.05, '#5a3a22', x, 0, -0.88); });
    tree(g, -2.2, 2.0, 0.9); lamp(g, 2.2, 1.6, true); lamp(g, -0.6, -0.4);
    const car = (c) => { const k = new THREE.Group(); bx(k, 1.1, 0.3, 0.55, c, 0, 0.1, 0); bx(k, 0.55, 0.28, 0.5, '#cfe3f0', -0.05, 0.4, 0); bx(k, 0.6, 0.06, 0.52, c, -0.05, 0.68, 0); for (const [x, z] of [[-0.35, 0.27], [0.35, 0.27], [-0.35, -0.27], [0.35, -0.27]]) { const w = cy(k, 0.13, 0.1, INK, x, 0, z, 8); w.rotation.x = PI / 2; w.position.y = 0.13; } g.add(k); return k; };
    const c1 = car('#d6453d'), c2 = car('#f5c542'); c2.rotation.y = PI;
    const A = X.mk(X.A), B = X.mk(X.B); g.add(A.root, B.root);
    return (lt, dur, t) => {
      c1.position.set(lerp(-3.6, 3.6, ((t / 3.4) % 1 + 1) % 1), 0.02, 0.9); c2.position.set(lerp(3.6, -3.6, (((t + 1.5) / 4.4) % 1 + 1) % 1), 0.02, 0.0);
      A.root.position.set(lerp(-2.3, 2.3, ((t / 5.5 + 0.1) % 1)), 0, 1.9); faceTo(A, 1, 0); pose(A, 'walk', t, false, 0);
      B.root.position.set(lerp(2.3, -2.3, ((t / 6.5 + 0.55) % 1)), 0, 2.25); faceTo(B, -1, 0); pose(B, 'walk', t, false, 1.7);
    };
  },
  shop(g, X) {
    ground(g, '#d8c8a0'); bx(g, 5, 2.7, 0.2, '#e8dcc0', 0, 0, -2.4);
    for (const [x, c] of [[-1.3, '#e0603a'], [0.2, '#3d7be0']]) { for (const y of [0.55, 1.15, 1.75]) { bx(g, 1.3, 0.07, 0.4, '#7a4a2a', x, y, -2.1); for (let i = 0; i < 4; i++) bx(g, 0.22, 0.3, 0.22, i % 2 ? c : '#f5c542', x - 0.5 + i * 0.33, y + 0.07, -2.1); } }
    bx(g, 1.7, 0.85, 0.65, '#8a5a2a', 1.4, 0, -1.2); bx(g, 1.8, 0.07, 0.75, '#5a3a22', 1.4, 0.85, -1.2); bx(g, 0.42, 0.28, 0.32, '#3b3833', 1.6, 0.92, -1.2); bx(g, 0.3, 0.1, 0.02, '#5d8f6a', 1.6, 1.2, -1.05, '#254a30'); bx(g, 0.5, 0.5, 0.05, '#d6453d', -2.2, 1.4, -2.27);
    bx(g, 5, 0.3, 0.25, '#d6453d', 0, 2.45, -2.3); for (let i = 0; i < 6; i++) if (i % 2) bx(g, 0.83, 0.3, 0.25, '#f4f1ea', -2.08 + i * 0.83, 2.45, -2.3);
    tree(g, 2.1, 1.7, 0.8);
    const bag = (p, c, x, y, z) => { bx(p, 0.26, 0.3, 0.16, c, x, y, z); bx(p, 0.16, 0.06, 0.02, '#ffffff', x, y + 0.3, z); };
    const A = X.mk(X.A), B = X.mk(X.B); g.add(A.root, B.root); bag(A.armL, '#e0603a', 0, -0.82, 0.04); bag(A.armR, '#8a5ad6', 0, -0.82, 0.04);
    B.root.position.set(1.4, 0, -1.95); B.baseY = 0;
    const floor = [0, 1, 2, 3].map((i) => { const k = new THREE.Group(); bag(k, ['#e0603a', '#5d8f6a', '#e0b13a', '#3d7be0'][i], 0, 0, 0); k.position.set(-1.9 + i * 0.28, 0, 1.0 + (i % 2) * 0.2); g.add(k); return k; });
    return (lt, dur, t) => {
      const k = clamp((lt - 0.1) / 1.4); A.root.position.set(lerp(-2.3, 0.2, ease(k)), 0, 0.1); faceTo(A, 1, 0.25 * (1 - k)); pose(A, k < 1 ? 'walk' : 'idle', t, X.speaking(X.A, t) && k >= 1, 0);
      faceTo(B, -0.3, 1); pose(B, 'idle', t, X.speaking(X.B, t), 2); floor.forEach((m, i) => { m.visible = lt > 1.5 + 0.9 * i; });
    };
  },
  cafe(g, X) {
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) bx(g, 1, 0.15, 1, (i + j) % 2 ? '#e6e0d2' : '#b9b09c', -2 + i, -0.15, -2 + j);
    cy(g, 0.75, 0.08, '#9a6a46', 0, 0.75, 0, 16); cy(g, 0.08, 0.75, '#3b3833', 0, 0, 0, 8); cy(g, 0.35, 0.05, '#3b3833', 0, 0, 0, 10);
    cy(g, 0.1, 0.12, '#f4f1ea', -0.3, 0.83, 0.1, 8); cy(g, 0.1, 0.12, '#f4f1ea', 0.3, 0.83, -0.1, 8); bx(g, 0.28, 0.02, 0.28, '#f4f1ea', 0, 0.83, 0.0);
    const steam = [0, 1].map((i) => bx(g, 0.05, 0.05, 0.05, '#ffffff', i ? 0.3 : -0.3, 1.0, i ? -0.1 : 0.1, '#888888'));
    for (const sx of [-1, 1]) { bx(g, 0.6, 0.08, 0.6, '#d6453d', sx * 1.3, 0.42, 0); bx(g, 0.08, 0.5, 0.6, '#d6453d', sx * 1.3 + sx * 0.26, 0.45, 0); for (const [dx, dz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) bx(g, 0.06, 0.42, 0.06, '#3b3833', sx * 1.3 + dx, 0, dz); }
    tree(g, -2.1, -2.0, 0.9); tree(g, 2.1, -2.0, 0.8); lamp(g, 2.1, 1.9, true); lamp(g, -2.1, 1.9, true);
    for (let i = 0; i < 7; i++) bx(g, 0.12, 0.12, 0.12, ['#f5c542', '#d6453d', '#3d7be0'][i % 3], -2.2 + i * 0.73, 2.1 + sin(i * 1.3) * 0.12, -2.35);
    const A = X.mk(X.A), B = X.mk(X.B); g.add(A.root, B.root);
    A.root.position.set(-1.1, 0, 0); B.root.position.set(1.1, 0, 0); A.baseY = B.baseY = -0.03; A.root.rotation.y = PI / 2; B.root.rotation.y = -PI / 2;
    return (lt, dur, t) => { pose(A, 'sit', t, X.speaking(X.A, t), 0); pose(B, 'sit', t, X.speaking(X.B, t), 2); steam.forEach((m, i) => { const f = ((t * 0.6 + i * 0.5) % 1); m.position.y = 0.95 + f * 0.5; m.scale.setScalar(1 - f * 0.6); }); };
  },
  vault(g, X) {
    ground(g, '#5e5a52'); bx(g, 5, 3.2, 0.25, '#3b3833', 0, 0, -2.4); bx(g, 0.25, 3.2, 5, '#3b3833', 2.4, 0, 0);
    const door = cy(g, 1.2, 0.3, '#85807a', 0, 0, -2.2, 24); door.rotation.x = PI / 2; door.position.set(0, 1.7, -2.2); const ring = cy(g, 0.95, 0.34, '#5e5a52', 0, 0, -2.2, 24); ring.rotation.x = PI / 2; ring.position.set(0, 1.7, -2.2);
    const wheel = new THREE.Group(); wheel.position.set(0, 1.7, -2.0); g.add(wheel); cy(wheel, 0.18, 0.12, '#f5c542', 0, -0.06, 0, 10).rotation.x = PI / 2; for (let i = 0; i < 4; i++) { const s = bx(wheel, 0.12, 0.8, 0.1, '#f5c542', 0, -0.4, 0); s.rotation.z = i * PI / 4; }
    const stacks = []; for (const x of [-1.4, 0, 1.4]) for (const z of [-0.1, 1.2]) { const m = cy(g, 0.42, 1, stacks.length % 2 ? '#c9962b' : '#f5c542', x, 0, z, 14, '#3a2a05'); stacks.push(m); }
    const bars = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3 - r; c++) bars.push(bx(g, 0.5, 0.2, 0.3, '#f5c542', -2.0 + c * 0.52 + r * 0.26, r * 0.2, -1.5, '#3a2a05'));
    const fall = [0, 1, 2, 3, 4, 5].map((i) => { const m = cy(g, 0.16, 0.05, '#f5c542', 0, 0, 0, 10, '#3a2a05'); m.rotation.z = 0.4; return m; });
    const upd = (lt, dur, t) => {
      stacks.forEach((m, i) => { const s = 0.15 + 1.5 * ease((lt - 0.2 - 0.12 * i) / max(1, dur - 1.4)) * (0.65 + 0.07 * (i % 5)); m.scale.y = s; m.position.y = s / 2; });
      bars.forEach((m, i) => { m.visible = lt > 0.4 + 0.25 * i; }); wheel.rotation.z = t * 0.4;
      fall.forEach((m, i) => { const f = ((t * 0.8 + i / 6) % 1); m.position.set(-1.4 + (i % 3) * 1.4, 3.6 - f * 3.1 + 0.2, (i % 2) * 1.2); m.rotation.y = t * 6 + i; m.visible = lt > 0.5; });
    };
    upd.light = [0.75, 2.0]; return upd;
  },
  rain(g, X) {
    ground(g, '#6a7f8f'); for (const [x, z, r] of [[-1.3, 1.0, 0.7], [1.4, 0.4, 0.5], [0.5, 1.7, 0.6]]) cy(g, r, 0.02, '#456a8c', x, 0, z, 14);
    lamp(g, 1.8, -1.2, true); bx(g, 1.3, 0.07, 0.4, '#5a3a22', -1.4, 0.45, -1.4); bx(g, 1.3, 0.4, 0.07, '#5a3a22', -1.4, 0.5, -1.6); for (const dx of [-0.55, 0.55]) bx(g, 0.07, 0.45, 0.35, '#3b3833', -1.4 + dx, 0, -1.4);
    const cloud = new THREE.Group(); g.add(cloud); [[-1.2, 0, 0, 1.6, 0.6], [0, 0.25, 0.1, 2.0, 0.8], [1.2, 0, -0.1, 1.5, 0.6], [0.2, 0.1, 0.8, 1.4, 0.5]].forEach(([x, y, z, w, h]) => bx(cloud, w, h, 1.2, '#aaa597', x, 4.2 + y, z));
    const r = rng(7), drops = []; for (let i = 0; i < 70; i++) drops.push({ m: bx(g, 0.03, 0.4, 0.03, '#cfe3f0', 0, 0, 0), x: (r() - 0.5) * 4.6, z: (r() - 0.5) * 4.6, s: 0.7 + r() * 0.6, o: r() });
    const A = X.mk(X.A); g.add(A.root); A.root.position.set(0, 0, 0.2); A.root.rotation.y = 0.35;
    const upd = (lt, dur, t) => { pose(A, 'slump', t, false, 0); cloud.position.x = sin(t * 0.3) * 0.2; drops.forEach((d) => { const f = ((t * d.s * 1.3 + d.o) % 1); d.m.position.set(d.x, 4.1 - f * 4.1 + 0.2, d.z); }); };
    upd.light = [0.62, 1.3]; return upd;
  },
  end(g, X) {
    ground(g, '#9fcf8a'); for (let i = 0; i < 5; i++) cy(g, 0.6 - i * 0.1, 0.12, i % 2 ? '#c9962b' : '#f5c542', 1.7, i * 0.12, -1.2, 14);
    bx(g, 0.1, 1.7, 0.1, '#7a4a2a', -1.9, 0, -1.2); bx(g, 1.0, 0.7, 0.1, '#27406a', -1.9, 1.0, -1.15); pix(g, ['..#..', '..##.', '#####', '..##.', '..#..'], 0.1, '#f5c542', -1.9, 1.15, -1.08, '#7a5a10');
    tree(g, 2.1, 1.7, 0.9); tree(g, -2.1, 1.8, 0.8);
    const A = X.mk(X.A), B = X.mk(X.B); g.add(A.root, B.root); A.root.position.set(-0.7, 0, 0.5); B.root.position.set(0.7, 0, 0.5); A.root.rotation.y = 0.3; B.root.rotation.y = -0.3;
    const r = rng(11), conf = []; for (let i = 0; i < 26; i++) conf.push({ m: bx(g, 0.1, 0.1, 0.04, ['#f5c542', '#d6453d', '#3d7be0', '#5d8f6a', '#ffffff'][i % 5], 0, 0, 0), x: (r() - 0.5) * 4.6, z: (r() - 0.5) * 4.6, s: 0.25 + r() * 0.2, o: r() });
    return (lt, dur, t) => { pose(A, 'cheer', t, false, 0); pose(B, 'cheer', t, false, 2); conf.forEach((c) => { const f = ((t * c.s + c.o) % 1); c.m.position.set(c.x, 4.2 - f * 4.2, c.z); c.m.rotation.set(t * 3 + c.o * 6, t * 2, 0); c.m.visible = lt > 0.4; }); };
  },
};

export function createStage(canvas, sb) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setClearColor(0xffffff, 1);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 9 / 16, 8, 60);
  const amb = new THREE.HemisphereLight('#ffffff', '#b9b0a0', 1.0), sun = new THREE.DirectionalLight('#fff2d8', 2.3);
  sun.position.set(5, 9, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 24 }); sun.shadow.camera.updateProjectionMatrix();
  scene.add(amb, sun, sun.target);
  const plinth = new THREE.Group(); scene.add(plinth);
  bx(plinth, 5.5, 0.45, 5.5, '#cfc8b8', 0, -0.6, 0); bx(plinth, 5.6, 0.12, 5.6, '#85807a', 0, -0.72, 0);

  // personnages : couleur de vetement par nom ; les repliques de l'ecran font gesticuler
  const names = Object.keys(sb.cast || {}).filter((n) => n !== 'NARRATOR' && n !== 'MAX');
  const A = names[0] || 'SAM', B = names[1] || (A === 'ALEX' ? 'SAM' : 'ALEX');
  const colOf = (n) => NAME_COL[n] || EXTRA_COL[max(0, names.indexOf(n)) % EXTRA_COL.length];
  const mk = (n) => { const [s, h, l] = colOf(n); return makeToy(s, h, l); };
  const speaking = (n, t) => (sb.lines || []).some((l) => l.speaker === n && t >= l.start - 0.05 && t < l.end);
  const X = { A, B, mk, speaking, names };

  const sceneOf = (s) => (BUILD[s.scene] ? s.scene : 'title');
  const used = [...new Set((sb.shots || []).map(sceneOf))];
  const built = {};
  for (const name of used) { const grp = new THREE.Group(); grp.visible = false; scene.add(grp); built[name] = { grp, update: BUILD[name](grp, X) }; }

  // image basse resolution + passe pixel (palette 64 couleurs, tramage ordonne, contour encre)
  const LH = 384; let LW = 216, CW = 1080, CH = 1920;
  const rt = new THREE.WebGLRenderTarget(LW, LH, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(LW, LH) });
  const ov = document.createElement('canvas'); ov.width = LW; ov.height = LH; const og = ov.getContext('2d');
  const ovTex = new THREE.CanvasTexture(ov); ovTex.minFilter = ovTex.magFilter = THREE.NearestFilter; ovTex.generateMipmaps = false;
  const uni = { tC: { value: rt.texture }, tD: { value: rt.depthTexture }, tT: { value: ovTex }, uRes: { value: new THREE.Vector2(LW, LH) }, uNear: { value: camera.near }, uFar: { value: camera.far }, uPal: { value: PAL.map((c) => new THREE.Vector3(...c)) } };
  const post = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({
    uniforms: uni, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tC, tD, tT; uniform vec2 uRes; uniform vec3 uPal[64]; uniform float uNear, uFar;
      float lin(float d){ return (2.0*uNear*uFar)/(uFar+uNear-(2.0*d-1.0)*(uFar-uNear)); }
      float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
      float bayer2(vec2 a){ a=floor(a); return fract(a.x*0.5+a.y*a.y*0.75); }
      float bayer4(vec2 a){ return bayer2(0.5*a)*0.25+bayer2(a); }
      float bayer8(vec2 a){ return bayer4(0.5*a)*0.25+bayer4(a); }
      vec3 col(vec2 uv){ return pow(max(texture2D(tC, uv).rgb, vec3(0.0)), vec3(1.0/2.2)); }
      void main(){
        vec2 px = 1.0/uRes, cell = floor(vUv*uRes), uv = (cell+0.5)*px;
        float d0 = texture2D(tD, uv).r; bool bg = d0 > 0.9999;
        float dc = bg ? uFar : lin(d0);
        vec3 c = bg ? vec3(0.957,0.945,0.918) : col(uv);
        float l0 = luma(c), closer = 0.0, bright = 0.0;
        vec2 o[4]; o[0]=vec2(px.x,0.0); o[1]=vec2(-px.x,0.0); o[2]=vec2(0.0,px.y); o[3]=vec2(0.0,-px.y);
        for(int i=0;i<4;i++){
          vec2 u = uv+o[i]; float dn = texture2D(tD,u).r; float dd = dn>0.9999 ? uFar : lin(dn);
          closer = max(closer, dc-dd);
          if(!bg && dn<=0.9999) bright = max(bright, luma(col(u))-l0);
        }
        float dith = bayer8(cell)-0.5;
        c += dith*0.045;
        if(bright>0.07) c = mix(c, vec3(0.11,0.10,0.09), 0.55);
        vec3 best = uPal[0]; float bd = 1e9;
        for(int i=0;i<64;i++){ vec3 d = (c-uPal[i])*vec3(1.0,1.12,0.93); float k = dot(d,d); if(k<bd){ bd=k; best=uPal[i]; } }
        c = best;
        if(closer>0.3) c = vec3(0.11,0.10,0.09);
        vec4 t = texture2D(tT, uv); c = mix(c, t.rgb, t.a);
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  post.frustumCulled = false;
  const postScene = new THREE.Scene(); postScene.add(post); const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function resize(w, h) {
    CW = w; CH = h; renderer.setSize(w, h, false); LW = max(60, round(LH * w / h));
    rt.setSize(LW, LH); rt.depthTexture.image.width = LW; rt.depthTexture.image.height = LH; ov.width = LW; ov.height = LH; uni.uRes.value.set(LW, LH);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  // texte en pixels sur l'image basse resolution (contour encre)
  const fontBits = (ch) => { const o = (ch.charCodeAt(0) - 32) * 10, a = []; for (let i = 0; i < 5; i++) a.push(parseInt(FONT.substr(o + i * 2, 2), 16)); return a; };
  const tw = (str, k) => clean(str).length * 6 * k - k;
  function ptext(str, x, y, col, k, align = 'center', outline = INK) {
    str = clean(str); const w = tw(str, k), x0 = round(align === 'center' ? x - w / 2 : x), y0 = round(y);
    for (const [dx, dy, c] of outline ? [[-k, 0, outline], [k, 0, outline], [0, -k, outline], [0, k, outline], [k, k, outline], [-k, -k, outline], [k, -k, outline], [-k, k, outline], [0, 0, col]] : [[0, 0, col]]) {
      og.fillStyle = c;
      for (let n = 0; n < str.length; n++) { const bits = fontBits(str[n]); for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) if (bits[i] & (1 << j)) og.fillRect(x0 + (n * 6 + i) * k + dx, y0 + j * k + dy, k, k); }
    }
  }
  function wrapTitle(str, maxW) {
    const words = clean(str).split(/\s+/).filter(Boolean);
    for (const k of [4, 3, 2]) {
      const lines = []; let cur = '';
      for (const w of words) { const tt = cur ? cur + ' ' + w : w; if (cur && tw(tt, k) > maxW) { lines.push(cur); cur = w; } else cur = tt; }
      if (cur) lines.push(cur);
      if (lines.every((l) => tw(l, k) <= maxW) && lines.length <= 4) return { k, lines };
    }
    return { k: 2, lines: [clean(str).slice(0, 14)] };
  }

  const hud = createHud(sb);
  function renderAt(t) {
    t = clamp(t, 0, sb.duration);
    const si = sb.shots.findIndex((s) => t < s.end), idx = si === -1 ? sb.shots.length - 1 : si, shot = sb.shots[idx];
    const lt = t - shot.start, dur = shot.end - shot.start;
    const name = sceneOf(shot), arg = shot.scene ? shot.sceneArg || '' : '';
    for (const [n, b] of Object.entries(built)) b.grp.visible = n === name;
    const b = built[name], k = back(lt / 0.4);
    b.grp.scale.setScalar(max(0.02, lerp(0.7, 1, k))); b.grp.position.y = (1 - clamp(k)) * 0.3;
    b.update(lt, dur, t);
    // camera trois-quarts qui tourne tres lentement autour du socle
    const dir = idx % 2 ? 1 : -1, ang = dir * (0.55 - 0.11 * lt), el = 0.52;
    const dist = clamp(3.45 / (Math.tan(17 * PI / 180) * camera.aspect), 13, 26) * (1.03 - 0.03 * ease(lt / max(dur, 0.1)));
    camera.position.set(sin(ang) * dist * cos(el), sin(el) * dist + (name === 'title' || name === 'end' ? 0.9 : 0.3), cos(ang) * dist * cos(el)); camera.lookAt(0, name === 'title' || name === 'end' ? 0.95 : 0.35, 0);
    // texte en pixels
    og.clearRect(0, 0, LW, LH);
    if (name === 'title' || name === 'end') {
      const txt = arg || (name === 'end' ? 'TO BE CONTINUED' : sb.title || ''), { k: sk, lines } = wrapTitle(txt, LW - 20);
      lines.forEach((l, i) => { const a = back((lt - 0.15 - i * 0.12) / 0.35); if (a <= 0.02) return; ptext(l, LW / 2, 34 + i * (sk * 9 + 5) + (1 - clamp(a)) * -14, i % 2 ? '#ffffff' : '#f5c542', sk); });
    } else if (arg) {
      const a = ease((lt - 0.2) / 0.3); if (a > 0.01) { const str = (() => { const m = /^([^\d-]*)(-?[\d,.]+)(.*)$/.exec(arg); if (name === 'vault' && m) { const v = parseFloat(m[2].replace(/,/g, '')) * ease(lt / max(1, dur - 0.9)); return m[1] + Math.round(v).toLocaleString('en-US') + m[3]; } return arg; })(); const kk = tw(str, 2) <= LW - 24 ? 2 : 1; og.fillStyle = INK; og.fillRect(round((LW - tw(str, kk)) / 2) - 6, 26, tw(str, kk) + 12, 7 * kk + 10); ptext(str, LW / 2, 31, '#f4f1ea', kk, 'center', null); }
    }
    ovTex.needsUpdate = true;
    const L = b.update.light || [1.0, 2.3]; amb.intensity = L[0]; sun.intensity = L[1];
    renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    hud.update(t, shot);
  }
  return { renderAt, resize };
}
