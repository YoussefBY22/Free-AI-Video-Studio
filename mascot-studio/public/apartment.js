// Decor "apartment" du style blocs 3D : salon-bureau d'un monteur, fenetre sur la ville (window calm|smoke|chaos|doom), porte d'entree.
// Tout est une fonction pure du temps t (rendu image par image reproductible).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function box(w, h, d, color, r = 0.05, extra = {}) {
  const rad = Math.min(r, w * 0.49, h * 0.49, d * 0.49);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, rad), new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...extra }));
  m.castShadow = true; m.receiveShadow = true; return m;
}
const at = (m, x, y, z) => { m.position.set(x, y, z); return m; };

// ---------- geometrie de la piece ----------
export const APT = {
  wallZ: -2.6,
  win: { x0: 0.15, x1: 2.35, y0: 1.35, y1: 3.35 },
  door: { x0: -2.2, x1: -1.2, h: 2.5 },
  heroX: -0.45,
};
export const WINDOW_MODES = ['calm', 'smoke', 'chaos', 'doom'];

// ---------- la ville vue par la fenetre (canvas 2D, 704 x 640) ----------
const WW = 704, WH = 640, STREET = 505;
const FAR = [], MID = [];
{
  const r = rng(31);
  for (let x = -20; x < WW + 40; x += 38 + r() * 26) FAR.push({ x, w: 40 + r() * 34, h: 150 + r() * 150, c: r() });
  const mids = [[-14, 112, 300], [92, 86, 215], [170, 96, 345], [268, 108, 205], [372, 150, 255], [528, 92, 335], [612, 110, 245]];   // 4e = la banque
  mids.forEach(([x, w, h], i) => MID.push({ x, w, h, c: r(), tc: [1.1, 2.4, 3.6, 4.7, 0, 5.6, 2.9][i], jag: Array.from({ length: 9 }, () => r()), bank: i === 4 }));
}
export const COLLAPSE = MID.filter((b) => !b.bank).map((b) => b.tc);
const PEOPLE = Array.from({ length: 40 }, (_, i) => { const r = rng(900 + i * 7); return { x: r() * WW, row: i % 3, sp: 0.6 + r() * 0.9, ph: r() * 6.28, col: ['#e8c15a', '#5b8ee0', '#e86a6a', '#7bd08c', '#d98cf0', '#f2f2f2'][i % 6], z: r() }; });
const CARS = Array.from({ length: 6 }, (_, i) => { const r = rng(40 + i * 13); return { x: r() * WW, sp: 28 + r() * 32, dir: i % 2 ? 1 : -1, col: ['#d9534f', '#3b6fe0', '#f2c230', '#eee', '#2f9e8f', '#8b5cf6'][i], lane: i % 2 }; });
const CLOUDS = Array.from({ length: 5 }, (_, i) => { const r = rng(70 + i); return { x: r() * WW, y: 40 + r() * 140, w: 90 + r() * 110, sp: 4 + r() * 6 }; });
const EMBERS = Array.from({ length: 44 }, (_, i) => { const r = rng(300 + i); return { x: r() * WW, y: r(), sp: 0.05 + r() * 0.1, ph: r() * 6.28 }; });

function person(c, x, y, s, col, t, ph, kind) {   // kind : walk, run, zombie
  const sw = Math.sin(t * (kind === 'run' ? 11 : kind === 'zombie' ? 4.2 : 6) + ph);
  c.fillStyle = col === 'z' ? '#3e5d3a' : '#262633';   // jambes
  c.fillRect(x - 4 * s, y - 14 * s, 3.5 * s, 14 * s + sw * 1.5 * s); c.fillRect(x + 0.5 * s, y - 14 * s, 3.5 * s, 14 * s - sw * 1.5 * s);
  const lean = kind === 'zombie' ? 0.1 * s : 0;
  c.fillStyle = col === 'z' ? '#6e9a5a' : col; c.fillRect(x - 5.5 * s + lean, y - 28 * s, 11 * s, 15 * s);   // buste
  c.fillStyle = col === 'z' ? '#86b06e' : '#e8b48a'; c.fillRect(x - 4 * s + lean * 2, y - 37 * s, 8 * s, 8.5 * s);   // tete
  c.fillStyle = col === 'z' ? '#6e9a5a' : col;
  if (kind === 'zombie') { c.fillRect(x - 5 * s, y - 26 * s, 3 * s, 3 * s); c.fillRect(x - 5 * s, y - 26 * s, -9 * s, 3 * s); c.fillRect(x + 5.5 * s, y - 26 * s, 9 * s, 3 * s); }   // bras tendus
  else { c.fillRect(x - 8 * s, y - 27 * s + sw * 3 * s, 3 * s, 11 * s); c.fillRect(x + 5 * s, y - 27 * s - sw * 3 * s, 3 * s, 11 * s); }
}

function flame(c, x, y, s, t, ph) {
  const f = 0.75 + 0.25 * Math.sin(t * 13 + ph) + 0.1 * Math.sin(t * 27 + ph * 2);
  c.fillStyle = '#ff5a14'; c.beginPath(); c.moveTo(x - 11 * s, y); c.quadraticCurveTo(x - 6 * s, y - 24 * s * f, x - 1 * s, y - 38 * s * f); c.quadraticCurveTo(x + 7 * s, y - 20 * s * f, x + 11 * s, y); c.closePath(); c.fill();
  c.fillStyle = '#ffb02e'; c.beginPath(); c.moveTo(x - 6 * s, y); c.quadraticCurveTo(x - 2 * s, y - 16 * s * f, x + 1 * s, y - 24 * s * f); c.quadraticCurveTo(x + 5 * s, y - 12 * s * f, x + 6 * s, y); c.closePath(); c.fill();
}

function heliPos(k) { return [lerp(210, 458, k) + 40 * Math.sin(k * 5), lerp(70, 318, k * k * 0.6 + k * 0.4)]; }
function drawHeli(c, x, y, rot, t, s) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  c.fillStyle = '#c9d2de'; c.beginPath(); c.roundRect(-30, -14, 60, 28, 8); c.fill();   // cabine
  c.fillStyle = '#e8453c'; c.fillRect(-30, 2, 60, 6);   // bande
  c.fillStyle = '#7fb6e8'; c.beginPath(); c.roundRect(8, -11, 20, 14, 4); c.fill();   // vitre
  c.fillStyle = '#c9d2de'; c.fillRect(-72, -6, 44, 9);   // poutre de queue
  c.fillStyle = '#8f9bad'; c.fillRect(-76, -20, 7, 22);
  c.fillStyle = '#2d3140'; c.fillRect(-4, -20, 8, 7);   // mat
  c.fillRect(-54, -24 + 0, 0.1, 0.1);
  c.fillRect(-36, 16, 76, 3); c.fillRect(-24, 14, 3, 5); c.fillRect(22, 14, 3, 5);   // patins
  const wob = Math.sin(t * 40);   // rotor : barre qui "clignote"
  c.fillStyle = '#2d3140'; c.fillRect(-52 * (0.5 + 0.5 * Math.abs(wob)) - 14, -22, 104 * (0.5 + 0.5 * Math.abs(wob)) + 28, 3);
  c.restore();
}

const SKY = {
  calm: ['#8fcbf2', '#e6f3fb'],
  smoke: ['#6a4a58', '#f2a762'],
  chaos: ['#3a1f2c', '#ff8a3c'],
  doom: ['#2a0709', '#b32a14'],
};

export function drawWindow(c, mode, t, T) {
  const lit = mode !== 'calm';
  const [s0, s1] = SKY[mode];
  const g = c.createLinearGradient(0, 0, 0, STREET); g.addColorStop(0, s0); g.addColorStop(1, s1);
  c.fillStyle = g; c.fillRect(0, 0, WW, WH);
  if (mode === 'calm') {   // soleil et nuages
    c.fillStyle = 'rgba(255,248,200,.95)'; c.beginPath(); c.arc(560, 110, 38, 0, 6.3); c.fill();
    c.fillStyle = 'rgba(255,255,255,.9)';
    for (const cl of CLOUDS) { const x = ((cl.x + t * cl.sp) % (WW + 300)) - 150; c.beginPath(); c.roundRect(x, cl.y, cl.w, 26, 13); c.roundRect(x + cl.w * 0.2, cl.y - 16, cl.w * 0.5, 26, 13); c.fill(); }
  } else {
    c.fillStyle = mode === 'doom' ? 'rgba(20,4,6,.55)' : 'rgba(40,20,24,.35)';   // gros nuages sombres
    for (let i = 0; i < 6; i++) { const x = ((i * 190 + t * (6 + i)) % (WW + 400)) - 200; c.beginPath(); c.roundRect(x, 30 + (i % 3) * 70, 220, 46, 23); c.fill(); }
  }
  // collapse progress de chaque immeuble
  const ruin = (b) => {
    if (b.bank) return mode === 'doom' ? 1 : mode === 'chaos' && T.impact != null ? ease((t - (T.impact + 0.25)) / 1.8) : 0;
    if (mode === 'doom') return 1; if (mode !== 'chaos' || T.chaos0 == null) return 0;
    return ease((t - (T.chaos0 + b.tc)) / 1.7);
  };
  // immeubles lointains
  for (const b of FAR) {
    c.fillStyle = mode === 'calm' ? `hsl(210,22%,${72 + b.c * 10}%)` : mode === 'smoke' ? `hsl(350,18%,${34 + b.c * 8}%)` : mode === 'chaos' ? `hsl(8,28%,${24 + b.c * 8}%)` : `hsl(0,40%,${12 + b.c * 6}%)`;
    const h = b.h * (mode === 'doom' ? 0.8 : 1); c.fillRect(b.x, 470 - h, b.w, h);
  }
  // fumee derriere les immeubles (colonnes qui montent)
  if (lit) {
    const cols = mode === 'smoke' ? [[150, 380], [560, 330]] : [[90, 360], [300, 380], [470, 300], [610, 330]];
    for (const [bx, by] of cols) for (let i = 0; i < 16; i++) {
      const a = (t * 0.16 + i / 16 + bx * 0.003) % 1, x = bx + Math.sin(a * 5 + i) * 14 + a * 80, y = by - a * 330, r = 16 + a * 58;
      c.fillStyle = `rgba(${mode === 'doom' ? '24,10,10' : '48,40,44'},${(1 - a) * 0.55})`; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill();
    }
  }
  // helicoptere (derriere les immeubles du premier plan)
  let heliK = null;
  if (mode === 'chaos' && T.impact != null) {
    const k = (t - (T.impact - 4.4)) / 4.4;
    if (k >= 0 && k < 1) {
      heliK = k;
      for (let j = 12; j >= 1; j--) {   // traine de fumee
        const kk = Math.max(0, k - j * 0.022), [px, py] = heliPos(kk);
        c.fillStyle = `rgba(30,24,26,${0.5 * (1 - j / 13)})`; c.beginPath(); c.arc(px - 6 * j, py - 4 * j * 0.3 + j * 1.5, 7 + j * 1.6, 0, 6.3); c.fill();
      }
      const [hx, hy] = heliPos(k); drawHeli(c, hx, hy, k * k * 17 + k * 2, t, 0.85 + 0.45 * k);
    }
  }
  // immeubles du premier plan
  for (const b of MID) {
    const p = ruin(b), h = b.h * (1 - 0.7 * p), top = STREET - h;
    c.fillStyle = mode === 'calm' ? `hsl(${20 + b.c * 30},${30 + b.c * 20}%,${58 + b.c * 14}%)` : mode === 'smoke' ? `hsl(${10 + b.c * 20},22%,${28 + b.c * 8}%)` : mode === 'chaos' ? `hsl(${8 + b.c * 14},24%,${19 + b.c * 8}%)` : `hsl(${b.c * 10},26%,${10 + b.c * 5}%)`;
    if (b.bank) c.fillStyle = mode === 'calm' ? '#c9b99c' : mode === 'smoke' ? '#5b4a45' : mode === 'chaos' ? '#3d2c2c' : '#1d1112';
    c.beginPath(); c.moveTo(b.x, STREET);
    c.lineTo(b.x, top + (p > 0 ? b.jag[0] * 40 * p : 0));
    for (let k = 1; k <= 8; k++) c.lineTo(b.x + (b.w * k) / 8, top + (p > 0 ? b.jag[k] * 46 * p : 0));
    c.lineTo(b.x + b.w, STREET); c.closePath(); c.fill();
    // fenetres
    const cols = Math.floor(b.w / 18), rows = Math.floor(h / 24);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const on = ((i * 7 + j * 13 + Math.floor(b.c * 50)) % 5) < 2, wy = top + 14 + j * 24;
      if (p > 0 && wy < top + 50 * p) continue;
      c.fillStyle = mode === 'calm' ? (on ? '#fff3b8' : '#8ab6d8') : on ? (mode === 'doom' ? '#ff5a24' : '#ffb347') : 'rgba(0,0,0,.5)';
      c.fillRect(b.x + 8 + i * 18, wy, 10, 14);
    }
    if (b.bank) { c.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 4; i++) c.fillRect(b.x + 16 + i * 30, STREET - 70, 9, 70); c.fillRect(b.x + 6, STREET - 78, b.w - 12, 8); }
    // debris qui tombent
    if (mode === 'chaos' && T.chaos0 != null) {
      const tc = b.bank ? (T.impact != null ? T.impact + 0.25 : 1e9) : T.chaos0 + b.tc, dt = t - tc;
      if (dt > 0 && dt < 1.9) for (let i = 0; i < 11; i++) {
        const r = rng(i * 31 + Math.floor(b.c * 1000)), bx = b.x + r() * b.w, v = dt * 0.9, sz = 6 + r() * 11;
        c.fillStyle = i % 3 ? '#4a3a3a' : '#8a7a70'; c.fillRect(bx + (r() - 0.5) * 30 * v, top + 10 + 0.5 * 190 * dt * dt * (0.5 + r()) , sz, sz);
      }
    }
    // flammes sur les ruines
    if (lit && (mode === 'doom' || p > 0.3)) for (let i = 0; i < 3; i++) flame(c, b.x + b.w * (0.2 + i * 0.3), top + (b.jag[i * 3] * 40) + 6, 0.9 + b.c * 0.5, t, i + b.c * 9);
    if (mode === 'smoke' && b.c > 0.6) flame(c, b.x + b.w * 0.5, top + 4, 0.8, t, b.c * 9);
  }
  // la rue
  const sg = c.createLinearGradient(0, STREET, 0, WH); sg.addColorStop(0, mode === 'calm' ? '#7d8089' : '#2b2528'); sg.addColorStop(1, mode === 'calm' ? '#5d6068' : '#181012'); c.fillStyle = sg; c.fillRect(0, STREET, WW, WH - STREET);
  c.fillStyle = mode === 'calm' ? '#bdbfc6' : '#4a3e40'; c.fillRect(0, STREET, WW, 8);
  c.fillStyle = 'rgba(255,255,255,.35)'; for (let x = -30; x < WW; x += 90) c.fillRect(x + ((t * 20) % 90), STREET + 78, 46, 5);
  const ROWY = [STREET + 40, STREET + 80, STREET + 118], ROWS = [0.8, 1.0, 1.25];
  // voitures
  if (mode === 'calm') for (const a of CARS) {
    const x = (((a.x + a.dir * a.sp * t) % (WW + 160)) + WW + 160) % (WW + 160) - 80, y = STREET + 52 + a.lane * 40;
    c.fillStyle = a.col; c.fillRect(x - 28, y - 14, 56, 14); c.fillRect(x - 16, y - 26, 32, 13); c.fillStyle = '#cfe6f5'; c.fillRect(x - 12, y - 24, 24, 9); c.fillStyle = '#1b1b22'; c.fillRect(x - 22, y - 2, 11, 5); c.fillRect(x + 11, y - 2, 11, 5);
    if (mode === 'calm' && a.lane === 0) { /* rien */ }
  }
  // gyrophares (smoke) : deux voitures de police
  if (mode === 'smoke') for (const [px, dir, ph] of [[190, 1, 0], [470, -1, 1.7]]) {
    const x = ((px + dir * 22 * t + WW) % WW), y = STREET + 70, on = Math.floor(t * 6 + ph) % 2;
    c.fillStyle = '#f5f5f8'; c.fillRect(x - 32, y - 15, 64, 15); c.fillRect(x - 18, y - 28, 36, 14); c.fillStyle = '#1a1c25'; c.fillRect(x - 30, y - 8, 60, 4); c.fillRect(x - 24, y - 2, 12, 5); c.fillRect(x + 12, y - 2, 12, 5);
    c.fillStyle = on ? '#2a6bff' : '#ff2a2a'; c.fillRect(x - 12, y - 33, 11, 6); c.fillStyle = on ? '#ff2a2a' : '#2a6bff'; c.fillRect(x + 1, y - 33, 11, 6);
    const gl = c.createRadialGradient(x, y - 30, 0, x, y - 30, 70); gl.addColorStop(0, on ? 'rgba(60,120,255,.6)' : 'rgba(255,50,50,.6)'); gl.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gl; c.fillRect(x - 80, y - 100, 160, 140);
  }
  if (mode === 'calm') for (let i = 0; i < 9; i++) { const p = PEOPLE[i]; person(c, ((p.x + p.sp * 14 * t) % (WW + 40)) - 20, ROWY[p.row], ROWS[p.row] * 0.8, p.col, t, p.ph, 'walk'); }
  if (mode === 'smoke') for (let i = 0; i < 8; i++) { const p = PEOPLE[i]; person(c, ((p.x - p.sp * 55 * t) % (WW + 40) + WW + 40) % (WW + 40) - 20, ROWY[p.row], ROWS[p.row] * 0.8, '#3a3340', t, p.ph, 'run'); }   // silhouettes qui courent
  if (mode === 'chaos') {
    for (let i = 0; i < 16; i++) { const p = PEOPLE[i]; person(c, ((p.x - p.sp * 85 * t) % (WW + 40) + WW + 40) % (WW + 40) - 20, ROWY[p.row], ROWS[p.row], p.col, t, p.ph, 'run'); }
    for (let i = 16; i < 22; i++) { const p = PEOPLE[i]; person(c, ((p.x - 40 * t) % (WW + 40) + WW + 40) % (WW + 40) - 20, ROWY[p.row], ROWS[p.row], 'z', t, p.ph, 'zombie'); }
  }
  if (mode === 'doom') {   // la rue pleine de zombies : 3 rangees, des plus loin aux plus proches
    for (let row = 0; row < 3; row++) for (let i = 0; i < 40; i++) {
      const p = PEOPLE[i]; if (p.row !== row || i >= 27) continue;
      person(c, ((p.x - 14 * p.sp * t) % (WW + 50) + WW + 50) % (WW + 50) - 25, ROWY[row] + Math.sin(t * 3 + p.ph) * 1.2, ROWS[row] * (0.9 + 0.15 * p.z), 'z', t, p.ph, 'zombie');
    }
  }
  // lueur et etincelles
  if (lit) {
    c.fillStyle = mode === 'doom' ? 'rgba(255,40,10,.16)' : mode === 'chaos' ? 'rgba(255,110,30,.13)' : 'rgba(255,150,60,.08)'; c.fillRect(0, 0, WW, WH);
    for (const e of EMBERS) { const y = ((e.y - t * e.sp) % 1 + 1) % 1, x = e.x + Math.sin(t * 0.8 + e.ph) * 14; c.fillStyle = e.ph > 3.2 ? 'rgba(255,170,60,.9)' : 'rgba(220,220,220,.6)'; c.fillRect(x, y * WH, 3, 3); }
  }
  // impact de l'helicoptere : boule de feu et onde de choc
  if (mode === 'chaos' && T.impact != null) {
    const dt = t - T.impact;
    if (dt >= 0 && dt < 3) {
      const x = 458, y = 318, k = clamp(dt / 1.1), r = 20 + 130 * Math.pow(k, 0.55);
      c.save(); c.globalCompositeOperation = 'lighter';
      const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,250,220,${0.95 * (1 - k * 0.5)})`); gr.addColorStop(0.35, `rgba(255,170,40,${0.85 * (1 - k * 0.6)})`); gr.addColorStop(1, 'rgba(255,60,0,0)');
      c.fillStyle = gr; c.fillRect(x - r, y - r, 2 * r, 2 * r);
      c.strokeStyle = `rgba(255,220,160,${0.7 * (1 - k)})`; c.lineWidth = 5; c.beginPath(); c.arc(x, y, 30 + 330 * k, 0, 6.3); c.stroke();
      c.restore();
      for (let i = 0; i < 12; i++) { const r2 = rng(i + 5), a = r2() * 6.28, sp = 70 + r2() * 200; c.fillStyle = i % 2 ? '#ffb02e' : '#3a2a2a'; c.fillRect(x + Math.cos(a) * sp * k, y + Math.sin(a) * sp * k + 150 * k * k, 8, 8); }   // debris du rotor et de la cabine
      if (dt < 0.14) { c.fillStyle = `rgba(255,255,240,${0.8 * (1 - dt / 0.14)})`; c.fillRect(0, 0, WW, WH); }
    }
    if (dt > 0) for (let i = 0; i < 12; i++) { const a = (t * 0.2 + i / 12) % 1; c.fillStyle = `rgba(20,14,14,${(1 - a) * 0.6})`; c.beginPath(); c.arc(458 + Math.sin(a * 4 + i) * 14 + a * 60, 318 - a * 280, 18 + a * 50, 0, 6.3); c.fill(); }
  }
}

// ---------- ecran du portable : timeline de montage animee ----------
export function drawTimeline(c, t) {
  c.fillStyle = '#14161f'; c.fillRect(0, 0, 512, 320);
  c.fillStyle = '#1e2230'; c.fillRect(0, 0, 512, 22); c.fillStyle = '#8b93ad'; c.font = '700 13px Arial'; c.fillText('productivity_tips_FINAL_v7.proj', 10, 15);
  const pg = c.createLinearGradient(0, 28, 0, 170); pg.addColorStop(0, '#4a6fd1'); pg.addColorStop(1, '#8f5bd6'); c.fillStyle = pg; c.fillRect(14, 30, 218, 130);   // apercu
  c.fillStyle = 'rgba(255,255,255,.85)'; c.font = '900 22px Arial'; c.fillText('10 TIPS', 70, 90); c.fillText('TO BE PRODUCTIVE', 28, 118);
  c.fillStyle = '#242a3b'; c.fillRect(250, 30, 248, 130); c.fillStyle = '#3a4260'; for (let i = 0; i < 6; i++) c.fillRect(260 + (i % 3) * 78, 40 + Math.floor(i / 3) * 56, 70, 46);
  const cols = ['#e86a6a', '#5b8ee0', '#f2c230', '#2f9e8f', '#c07bf0'];
  for (let tr = 0; tr < 5; tr++) {
    c.fillStyle = '#1b1f2c'; c.fillRect(8, 176 + tr * 27, 496, 24);
    let x = 14 + ((tr * 37) % 50); let i = 0;
    while (x < 496) { const w = 40 + ((tr * 53 + i * 71) % 80); c.fillStyle = cols[(tr + i) % 5]; c.fillRect(x, 178 + tr * 27, Math.min(w, 496 - x), 20); x += w + 5; i++; }
  }
  const ph = 20 + ((t * 38) % 470); c.fillStyle = '#ff4a4a'; c.fillRect(ph, 170, 2.5, 148); c.beginPath(); c.moveTo(ph - 6, 168); c.lineTo(ph + 8.5, 168); c.lineTo(ph + 1.2, 178); c.closePath(); c.fill();
}

// ---------- apartment ----------
const LIGHT = {
  calm:  { hemi: ['#fff4e0', '#c9a57a', 1.55], key: ['#fff1d6', 2.7], win: ['#d8ecff', 7], bg: '#d8cdbd' },
  smoke: { hemi: ['#ffd2a8', '#8a5a3a', 1.2], key: ['#ffb070', 2.0], win: ['#ff9a50', 9], bg: '#5a3f3a' },
  chaos: { hemi: ['#ffc0a6', '#7a3a2a', 1.2], key: ['#ffa070', 2.1], win: ['#ff6a28', 13], bg: '#4a2a26' },
  doom:  { hemi: ['#ffa896', '#6a2a28', 1.15], key: ['#ff9068', 2.0], win: ['#ff3a14', 15], bg: '#3a1a18' },
  cold:  { hemi: ['#c6dcea', '#3a4a58', 1.05], key: ['#d0e4ff', 1.5], win: ['#ff3a14', 5], bg: '#3a1a18' },   // porte ouverte : la lumiere froide du couloir
};

export function makeApartment(dotTex) {
  const g = new THREE.Group();
  const props = new THREE.Group(); g.add(props);
  const WZ = APT.wallZ, W = APT.win, D = APT.door;
  // sol, tapis, mur avec deux ouvertures (fenetre, porte)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#b98a5e', roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  for (let i = 0; i < 14; i++) g.add(at(box(40, 0.004, 0.012, '#a67848', 0), 0, 0.003, -3 + i * 0.5));   // lattes du parquet
  g.add(at(box(3.6, 0.03, 2.4, '#6b86c9', 0.01), -0.3, 0.02, 1.3));
  const shape = new THREE.Shape(); shape.moveTo(-14, 0); shape.lineTo(14, 0); shape.lineTo(14, 9); shape.lineTo(-14, 9); shape.closePath();
  const hole = (x0, y0, x1, y1) => { const h = new THREE.Path(); h.moveTo(x0, y0); h.lineTo(x0, y1); h.lineTo(x1, y1); h.lineTo(x1, y0); h.closePath(); shape.holes.push(h); };
  hole(W.x0, W.y0, W.x1, W.y1); hole(D.x0, 0, D.x1, D.h);
  const wall = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: '#ecdcc4', roughness: 1, side: THREE.DoubleSide }));
  wall.position.z = WZ; wall.receiveShadow = true; g.add(wall);
  g.add(at(box(40, 0.14, 0.05, '#fbf6ec', 0.01), 0, 0.07, WZ + 0.03));   // plinthe
  // fenetre : image de la ville derriere, cadre, croisillons, rideaux
  const wcv = document.createElement('canvas'); wcv.width = WW; wcv.height = WH;
  const wctx = wcv.getContext('2d'); const wtex = new THREE.CanvasTexture(wcv); wtex.colorSpace = THREE.SRGBColorSpace;
  const wcx = (W.x0 + W.x1) / 2, wcy = (W.y0 + W.y1) / 2, ww = W.x1 - W.x0, wh = W.y1 - W.y0;
  const city = new THREE.Mesh(new THREE.PlaneGeometry(ww + 0.1, wh + 0.1), new THREE.MeshBasicMaterial({ map: wtex, toneMapped: false })); city.position.set(wcx, wcy, WZ - 0.12); g.add(city);
  const fr = '#f7f1e6';
  g.add(at(box(ww + 0.22, 0.11, 0.2, fr, 0.02), wcx, W.y1 + 0.05, WZ + 0.02)); g.add(at(box(ww + 0.32, 0.1, 0.34, fr, 0.02), wcx, W.y0 - 0.04, WZ + 0.1));
  for (const x of [W.x0 - 0.05, W.x1 + 0.05]) g.add(at(box(0.11, wh + 0.2, 0.2, fr, 0.02), x, wcy, WZ + 0.02));
  g.add(at(box(0.06, wh, 0.1, fr, 0.01), wcx, wcy, WZ + 0.0)); g.add(at(box(ww, 0.06, 0.1, fr, 0.01), wcx, wcy + 0.1, WZ + 0.0));
  g.add(at(box(0.34, wh + 0.4, 0.16, '#d8806a', 0.06), W.x0 - 0.32, wcy, WZ + 0.2)); g.add(at(box(0.34, wh + 0.4, 0.16, '#d8806a', 0.06), W.x1 + 0.3, wcy, WZ + 0.2));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.05 })); glass.position.set(wcx, wcy, WZ + 0.08); g.add(glass);
  // porte d'entree (pivot a gauche), couloir derriere
  const door = new THREE.Group(); door.position.set(D.x0, 0, WZ + 0.02); g.add(door);
  door.add(at(box(D.x1 - D.x0 - 0.04, D.h - 0.04, 0.09, '#9b6a45', 0.02), (D.x1 - D.x0) / 2, D.h / 2, 0));
  door.add(at(box(0.07, 0.07, 0.14, '#e6c35a', 0.03), D.x1 - D.x0 - 0.13, 1.2, 0.06));
  door.add(at(box(0.62, 0.9, 0.02, '#8a5b3a', 0.02), 0.5, 1.7, 0.05)); door.add(at(box(0.62, 0.9, 0.02, '#8a5b3a', 0.02), 0.5, 0.65, 0.05));
  for (const x of [D.x0 - 0.06, D.x1 + 0.06]) g.add(at(box(0.12, D.h + 0.1, 0.2, fr, 0.02), x, D.h / 2, WZ + 0.02)); g.add(at(box(D.x1 - D.x0 + 0.24, 0.12, 0.2, fr, 0.02), (D.x0 + D.x1) / 2, D.h + 0.06, WZ + 0.02));
  const dcx = (D.x0 + D.x1) / 2, cor = new THREE.Group(); g.add(cor);
  const corM = (w, h, d, x, y, z, col) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: col, roughness: 1 })); m.position.set(x, y, z); m.receiveShadow = true; cor.add(m); };
  corM(3.2, 0.1, 4.2, dcx, -0.04, WZ - 2.2, '#4d5a60'); corM(3.2, 0.1, 4.2, dcx, 2.8, WZ - 2.2, '#5a676d'); corM(0.1, 2.9, 4.2, dcx - 1.6, 1.4, WZ - 2.2, '#617883'); corM(0.1, 2.9, 4.2, dcx + 1.6, 1.4, WZ - 2.2, '#617883'); corM(3.2, 2.9, 0.1, dcx, 1.4, WZ - 4.3, '#4a5d68');
  const corLamp = new THREE.PointLight('#bfe6ff', 0, 9); corLamp.position.set(dcx, 2.5, WZ - 1.6); g.add(corLamp);
  const corLamp2 = new THREE.PointLight('#cfe9ff', 0, 5); corLamp2.position.set(dcx, 1.3, WZ - 0.4); g.add(corLamp2);
  const fogs = [];
  for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: '#cfe0ea', transparent: true, opacity: 0.32, depthWrite: false })); s.scale.set(1.6, 0.8, 1); s.position.set(dcx + (i - 3) * 0.25, 0.28, WZ - 0.5 - i * 0.45); fogs.push({ s, i }); g.add(s); s.visible = false; }

  // bureau, clavier, portable ecran vers la camera (timeline), tasse
  const dk = '#8c5b3c';
  props.add(at(box(2.5, 0.1, 1.2, dk, 0.04), -0.5, 0.92, 0.9));
  for (const x of [-1.65, 0.65]) props.add(at(box(0.12, 0.9, 1.0, dk, 0.03), x, 0.45, 0.9));
  props.add(at(box(0.72, 0.03, 0.24, '#2c2f3c', 0.02), APT.heroX, 0.99, 0.72));   // clavier
  const lap = new THREE.Group(); lap.position.set(0.55, 0.97, 0.95); lap.rotation.y = -0.32; props.add(lap);
  lap.add(at(box(0.78, 0.04, 0.52, '#c8ccd8', 0.02, { roughness: 0.4, metalness: 0.3 }), 0, 0.02, 0));
  const lid = new THREE.Group(); lid.position.set(0, 0.03, -0.24); lid.rotation.x = -0.18; lap.add(lid);
  lid.add(at(box(0.84, 0.54, 0.03, '#d5d8e2', 0.02, { roughness: 0.4, metalness: 0.3 }), 0, 0.27, 0));
  const lcv = document.createElement('canvas'); lcv.width = 512; lcv.height = 320; const lctx = lcv.getContext('2d'); const ltex = new THREE.CanvasTexture(lcv); ltex.colorSpace = THREE.SRGBColorSpace;
  const lscr = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.49), new THREE.MeshBasicMaterial({ map: ltex, toneMapped: false })); lscr.position.set(0, 0.27, 0.0165); lid.add(lscr);
  const lpl = new THREE.PointLight('#a9c6ff', 0.7, 3); lpl.position.set(0.35, 1.4, 1.5); g.add(lpl);
  props.add(at(box(0.28, 0.34, 0.28, '#ef8b4f', 0.06), -1.3, 1.14, 0.95));   // tasse
  props.add(at(box(0.5, 0.05, 0.36, '#3d8f86', 0.02), -1.1, 0.98, 1.25));   // carnet
  // canape bleu, plante, affiche
  const sx = 2.6;
  g.add(at(box(2.2, 0.55, 0.95, '#3f6fb8', 0.1), sx, 0.3, -1.85)); g.add(at(box(2.2, 0.9, 0.3, '#3a66ac', 0.1), sx, 0.75, -2.35)); for (const x of [sx - 1.15, sx + 1.15]) g.add(at(box(0.25, 0.7, 0.95, '#35609f', 0.09), x, 0.4, -1.85));
  g.add(at(box(0.5, 0.4, 0.2, '#ffd166', 0.07), sx - 0.6, 0.76, -1.7));
  g.add(at(box(0.36, 0.42, 0.36, '#c8643c', 0.06), -3.0, 0.21, -1.9)); for (let i = 0; i < 5; i++) { const lf = at(box(0.2, 0.55, 0.1, i % 2 ? '#3f9d5a' : '#58b86c', 0.05), -3.0 + Math.sin(i * 1.3) * 0.22, 0.75 + (i % 3) * 0.14, -1.9 + Math.cos(i * 1.3) * 0.15); lf.rotation.z = Math.sin(i * 2.1) * 0.6; g.add(lf); }
  const post = document.createElement('canvas'); post.width = 192; post.height = 256; { const x = post.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#ff9a5c'); gr.addColorStop(1, '#5a2bff'); x.fillStyle = gr; x.fillRect(0, 0, 192, 256); x.fillStyle = '#fff'; x.font = '900 34px Arial'; x.textAlign = 'center'; x.fillText('CUT!', 96, 70); x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(40, 100, 112, 90); x.fillStyle = '#222'; x.beginPath(); x.moveTo(84, 120); x.lineTo(84, 170); x.lineTo(124, 145); x.fill(); }
  const ptex = new THREE.CanvasTexture(post); ptex.colorSpace = THREE.SRGBColorSpace;
  g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.2), new THREE.MeshBasicMaterial({ map: ptex })), -0.62, 3.25, WZ + 0.02)); g.add(at(box(1.0, 1.3, 0.04, '#2a2535', 0.02), -0.62, 3.25, WZ + 0.005));
  g.add(at(box(0.55, 0.07, 0.34, dk, 0.02), -3.3, 2.5, WZ + 0.2)); g.add(at(box(0.3, 0.38, 0.26, '#ff6a5c', 0.05), -3.35, 2.75, WZ + 0.2));
  // trepied, camera avec voyant REC, ring light (disparait quand Dex tient la camera : plans "gear")
  const tri = new THREE.Group(); tri.position.set(-1.55, 0, 0.5); g.add(tri);
  for (const a of [0, 2.1, 4.2]) { const leg = at(box(0.05, 1.3, 0.05, '#23252e', 0.015), Math.sin(a) * 0.26, 0.62, Math.cos(a) * 0.26); leg.rotation.set(Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2); tri.add(leg); }
  tri.add(at(box(0.05, 0.4, 0.05, '#23252e', 0.015), 0, 1.35, 0));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 12, 40), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff6e0', emissiveIntensity: 0.9, roughness: 0.4 })); ring.position.set(0, 1.72, -0.05); ring.castShadow = true; tri.add(ring);
  tri.add(at(box(0.05, 0.4, 0.05, '#23252e', 0.015), 0, 1.5, -0.05));
  const cam = new THREE.Group(); cam.position.set(0, 1.72, 0.02); tri.add(cam);
  cam.add(at(box(0.36, 0.26, 0.3, '#2b2d38', 0.05), 0, 0, 0)); cam.add(at(box(0.18, 0.18, 0.12, '#14151c', 0.06, { roughness: 0.3 }), 0, 0, 0.2)); cam.add(at(box(0.08, 0.08, 0.02, '#4a6fd1', 0.03, { roughness: 0.2, metalness: 0.5 }), 0, 0, 0.27));
  const ledMat = new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff0000', emissiveIntensity: 2, roughness: 0.3 });
  const led = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.07, 0.03, 2, 0.03), ledMat); led.position.set(0.13, 0.1, 0.17); cam.add(led);
  const ledGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: '#ff2a2a', transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })); ledGlow.scale.set(0.3, 0.3, 0.3); ledGlow.position.set(0.13, 0.1, 0.2); cam.add(ledGlow);
  const ringLight = new THREE.PointLight('#fff2dd', 5, 6); ringLight.position.set(-1.5, 1.7, 1.4); g.add(ringLight);

  // lumieres : fenetre (change avec le mode), gyrophares bleu/rouge qui balaient le mur, corridor
  const hemi = new THREE.HemisphereLight('#ffffff', '#c9a57a', 1.5); g.add(hemi);
  const key = new THREE.DirectionalLight('#fff1d6', 2.6); key.position.set(3.2, 6, 5.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0004; Object.assign(key.shadow.camera, { left: -5, right: 5, top: 6, bottom: -2, near: 0.5, far: 20 }); g.add(key);
  const winLight = new THREE.PointLight('#d8ecff', 7, 12); winLight.position.set(wcx, 2.4, WZ + 1.3); g.add(winLight);
  const blue = new THREE.PointLight('#2a5bff', 0, 10), red = new THREE.PointLight('#ff2a2a', 0, 10); g.add(blue, red);
  // cendres qui flottent devant la fenetre
  const ash = [];
  { const r = rng(55); for (let i = 0; i < 34; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: i % 3 ? '#d9d4d0' : '#ffa23a', transparent: true, opacity: 0.5 + r() * 0.4, depthWrite: false })); const sc = 0.03 + r() * 0.05; s.scale.set(sc, sc, sc); ash.push({ s, x: r(), y: r(), sp: 0.04 + r() * 0.07, ph: r() * 6.28 }); s.visible = false; g.add(s); } }
  // camera tenue en main (plans "gear") : la plus petite version, rattachee a Dex par engine.js
  const held = new THREE.Group();
  held.add(at(box(0.3, 0.22, 0.26, '#2b2d38', 0.05), 0, 0, 0)); held.add(at(box(0.15, 0.15, 0.1, '#14151c', 0.06, { roughness: 0.3 }), 0, 0, 0.17));
  const heldLed = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.06, 0.03, 2, 0.025), ledMat); heldLed.position.set(0.1, 0.08, 0.15); held.add(heldLed);

  const st = { mode: 'calm' };
  return {
    group: g, props, dots: [], def: { office: false, apt: true, bg: '#d8cdbd' }, screen: null, hidden: false, held, door, tri, ring: ringLight,
    update(t, shot, ctx) {   // ctx : { mode, gear, doorOpen, doorT, T:{chaos0, impact} }
      const mode = ctx.mode, L = LIGHT[ctx.doorOpen ? 'cold' : mode]; st.mode = mode;
      hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2];
      key.color.set(L.key[0]); key.intensity = L.key[1];
      winLight.color.set(L.win[0]); winLight.intensity = L.win[1] * (mode === 'calm' ? 1 : 0.85 + 0.15 * Math.sin(t * 9) * Math.sin(t * 4.3));
      const sm = mode === 'smoke' ? 1 : 0, sw = Math.sin(t * 5.2);
      blue.intensity = sm * 34 * Math.max(0, sw); red.intensity = sm * 34 * Math.max(0, -sw);
      blue.position.set(wcx + 1.8 * Math.sin(t * 2.6), 2.4, WZ + 1.0); red.position.set(wcx - 1.8 * Math.sin(t * 2.6), 2.2, WZ + 1.0);
      drawWindow(wctx, mode, t, ctx.T); wtex.needsUpdate = true;
      drawTimeline(lctx, t); ltex.needsUpdate = true;
      // voyant REC : clignote une fois par seconde
      const on = Math.floor(t * 1.6) % 2 === 0; ledMat.emissiveIntensity = on ? 2.4 : 0.08; ledMat.color.set(on ? '#ff2a2a' : '#5a0f0f'); ledGlow.visible = on;
      tri.visible = ring.visible = !ctx.gear; ringLight.intensity = ctx.gear ? 0 : 5; ringLight.visible = !ctx.gear;
      // porte : s'ouvre en 0,9 s vers le couloir
      const open = ctx.doorOpen ? ease(ctx.doorT / 0.9) : 0;
      door.rotation.y = open * 1.5;
      corLamp.intensity = ctx.doorOpen ? 15 * ease(ctx.doorT / 0.6) : 0; corLamp2.intensity = ctx.doorOpen ? 7 * ease(ctx.doorT / 0.6) : 0;
      for (const f of fogs) { f.s.visible = !!ctx.doorOpen; f.s.position.x = dcx + Math.sin(t * 0.5 + f.i) * 0.6; f.s.material.opacity = 0.26 + 0.08 * Math.sin(t + f.i); }
      // cendres
      for (const a of ash) {
        a.s.visible = mode !== 'calm' && !ctx.doorOpen;
        a.s.position.set(W.x0 - 0.1 + a.x * (ww + 0.3) + 0.12 * Math.sin(t * 0.9 + a.ph), W.y0 - 0.1 + (((a.y - t * a.sp) % 1 + 1) % 1) * (wh + 0.2), WZ + 0.45 + 0.4 * ((a.ph / 6.28)));
      }
    },
  };
}
