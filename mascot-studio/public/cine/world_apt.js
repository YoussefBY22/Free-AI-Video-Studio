// Appartement de Dex (4e etage de Maple Court) : piece, couloir, fenetre, porte animable, corps de l'immeuble.
import { THREE, Merger, stdMat, glowMat, rng, hash, clamp, lerp, sstep, V, ev, makeInstanced, setInst, unitBox } from './world_util.js';

export const FLOOR = 12;           // y du sol de l'appartement
export const ROOM = { x0: -4.5, x1: 4.5, z0: -3.5, z1: 3.5, h: 3.8 };
export const WIN = { x0: -1.2, x1: 2.8, y0: FLOOR + 0.9, y1: FLOOR + 3.0, zc: -3.65 };
export const DOOR = { x: 4.65, zc: 1.6, z0: 0.75, z1: 2.45, h: 3.1 };

// Coups dans la porte : enveloppe 0..1 et oscillation signee. lvl = numero du « event doorbang » (1, 2...) : chaque
// nouvelle serie frappe plus vite et plus fort, et les coups montent en force dans la serie.
// MEMES FORMULES dans lib/cine.js (doorKnocks) : le son de chaque coup tombe sur la secousse a l'image.
const BANG = (lvl) => (lvl >= 2 ? { first: 0.25, per: 0.46, jit: 0.16, s0: 0.85, s1: 0.15 } : { first: 0.5, per: 0.62, jit: 0.28, s0: 0.5, s1: 0.3 });
export const bangAt = (t0, k, lvl = 1) => { const B = BANG(lvl); return t0 + B.first + k * B.per + (hash(k + 7) - 0.5) * B.jit; };
export const bangPower = (k, lvl = 1) => { const B = BANG(lvl); return (B.s0 + B.s1 * hash(k * 3.1 + 1)) * (0.75 + 0.25 * Math.min(1, k / 3)); };
export const bangLevel = (state, e) => (state.events || []).filter((x) => x.name === 'doorbang' && x.t0 <= e.t0).length;
export function bang(t, t0, lvl = 1) {
  let env = 0, osc = 0;
  for (let k = 0; k < 60; k++) {
    const a = t - bangAt(t0, k, lvl);
    if (a < 0) break;
    if (a > 0.8) continue;
    const e = Math.exp(-a * 7) * Math.min(1, bangPower(k, lvl));
    if (e > env) env = e;
    osc += e * Math.cos(a * 36);
  }
  return { env, osc };
}
export function bangTimes(t0, n, lvl = 1) { const o = []; for (let k = 0; k < n; k++) o.push(bangAt(t0, k, lvl)); return o; }

export function buildApartment(scene, ctx) {
  const q = ctx.quality;
  const group = new THREE.Group(); group.name = 'apartment'; scene.add(group);
  const M = new Merger();      // mobilier fixe (couleurs par sommet)
  const G = new Merger();      // emissif fixe
  const wallMat = new THREE.MeshStandardMaterial({ color: '#e6d6bd', roughness: 0.95 });
  const wallMatB = new THREE.MeshStandardMaterial({ color: '#d9c4a4', roughness: 0.95 });
  const mkWall = (name, normal) => { const g = new THREE.Group(); g.name = name; g.userData.normal = normal; group.add(g); return g; };
  const wbox = (g, w, h, d, x, y, z, mat = wallMat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  const F = FLOOR, H = ROOM.h, yc = F + H / 2;

  // ---- murs (wild) ----
  const wW = mkWall('wall-window', V(0, 0, 1));
  wbox(wW, 3.6, H, 0.3, -3.0, yc, -3.65); wbox(wW, 2.0, H, 0.3, 3.8, yc, -3.65);
  wbox(wW, 4.0, 0.9, 0.3, 0.8, F + 0.45, -3.65); wbox(wW, 4.0, 0.8, 0.3, 0.8, F + H - 0.4, -3.65);
  const wL = mkWall('wall-left', V(1, 0, 0)); wbox(wL, 0.3, H, 7.0, -4.65, yc, 0, wallMatB);
  const wB = mkWall('wall-back', V(0, 0, -1)); wbox(wB, 9.6, H, 0.3, 0, yc, 3.65);
  const wD = mkWall('wall-door', V(-1, 0, 0));
  wbox(wD, 0.3, H, DOOR.z0 + 3.5, 4.65, yc, (-3.5 + DOOR.z0) / 2, wallMatB); wbox(wD, 0.3, H, 3.5 - DOOR.z1, 4.65, yc, (DOOR.z1 + 3.5) / 2, wallMatB);
  wbox(wD, 0.3, H - DOOR.h, DOOR.z1 - DOOR.z0, 4.65, F + DOOR.h + (H - DOOR.h) / 2, DOOR.zc, wallMatB);
  const wC = mkWall('ceiling', V(0, -1, 0)); wbox(wC, 9.6, 0.3, 7.6, 0, F + H + 0.15, 0, new THREE.MeshStandardMaterial({ color: '#efe6d6', roughness: 1 }));
  const wild = [wW, wL, wB, wD, wC];

  // plinthes, affiches, lampe : enfants des murs (se masquent avec eux)
  const trimM = new Merger();
  trimM.box(0.06, 0.28, 7.0, '#f3ecde', -4.47, F + 0.14, 0, { r: 0.01 }); wL.add(trimM.build(stdMat(), false));
  const poster = (parent, x, y, z, ry, w, h, c1, c2, c3) => {
    const P = new Merger(); const s = 0.04;
    P.box(w + 0.12, h + 0.12, s, '#1d1a26', 0, 0, 0, { r: 0.015 }); P.box(w, h, s, c1, 0, 0, 0.02, { r: 0.01 });
    P.box(w * 0.7, h * 0.34, s, c2, 0, h * 0.12, 0.04, { r: 0.01 }); P.box(w * 0.4, h * 0.16, s, c3, -w * 0.12, -h * 0.26, 0.04, { r: 0.01 });
    const m = P.build(stdMat(), false); m.position.set(x, y, z); m.rotation.y = ry; parent.add(m);
  };
  poster(wL, -4.45, F + 2.5, -1.9, Math.PI / 2, 1.0, 1.4, '#2f4f8f', '#ffcf5a', '#ff6b6b');
  poster(wL, -4.45, F + 2.35, 1.2, Math.PI / 2, 0.8, 1.1, '#2a2a33', '#5df2a0', '#ffffff');
  poster(wB, -3.0, F + 2.5, 3.45, Math.PI, 1.3, 0.9, '#bf4f3f', '#f4e1b0', '#2f4f8f');
  poster(wB, 1.4, F + 2.3, 3.45, Math.PI, 0.9, 1.3, '#4f2f8f', '#ff9f43', '#7fb0ff');
  const lampM = new Merger(); lampM.cyl(0.02, 0.02, 0.5, '#2b2b33', 0, -0.25, 0); lampM.cyl(0.5, 0.3, 0.3, '#f0eadb', 0, -0.62, 0, { seg: 14 });
  const lampG = new Merger(); lampG.cyl(0.4, 0.4, 0.05, '#fff1d0', 0, -0.76, 0, { seg: 14 });
  const lampA = lampM.build(stdMat(), false), lampB = lampG.build(glowMat(), false); lampA.position.set(0, F + H, 0); lampB.position.set(0, F + H, 0); wC.add(lampA, lampB);

  // ---- sol, tapis, mobilier ----
  M.box(9.6, 0.1, 7.6, '#a8764c', 0, F - 0.05, 0, { r: 0.0 });
  for (let i = 0; i < 11; i++) M.box(0.04, 0.012, 7.5, '#8e6038', -4.4 + i * 0.88, F + 0.002, 0, { r: 0 });
  M.box(4.4, 0.03, 3.1, '#3f7d86', 0.4, F + 0.02, 0.4, { r: 0.012 }); M.box(3.9, 0.034, 2.6, '#e8d6a8', 0.4, F + 0.024, 0.4, { r: 0.01 }); M.box(3.4, 0.038, 2.1, '#3f7d86', 0.4, F + 0.028, 0.4, { r: 0.01 });
  // bureau (z -3.45 .. -1.97)
  M.box(3.2, 0.12, 1.5, '#8c5d3a', -2.8, F + 0.95, -2.72, { r: 0.03 });
  M.box(0.12, 0.95, 1.3, '#6f4930', -4.3, F + 0.47, -2.72, { r: 0.02 }); M.box(0.12, 0.95, 1.3, '#6f4930', -1.3, F + 0.47, -2.72, { r: 0.02 });
  M.box(3.0, 0.5, 0.06, '#6f4930', -2.8, F + 0.62, -3.38, { r: 0.01 });
  // chaise
  M.box(0.95, 0.14, 0.95, '#2d3a4f', -2.8, F + 0.62, -0.15, { r: 0.05 }); M.box(0.9, 0.9, 0.12, '#2d3a4f', -2.8, F + 1.12, 0.35, { r: 0.05 });
  M.cyl(0.06, 0.06, 0.5, '#222', -2.8, F + 0.32, -0.15); M.box(0.8, 0.07, 0.08, '#222', -2.8, F + 0.05, -0.15, { r: 0.02 }); M.box(0.08, 0.07, 0.8, '#222', -2.8, F + 0.05, -0.15, { r: 0.02 });
  // petits objets sur le bureau
  M.box(0.9, 0.05, 0.62, '#bfc4d0', -2.8, F + 1.04, -2.7, { r: 0.02 });
  M.box(0.26, 0.3, 0.26, '#ef8b4f', -1.75, F + 1.18, -2.8, { r: 0.05 }); M.box(0.5, 0.05, 0.36, '#3d8f86', -3.95, F + 1.04, -2.55, { r: 0.015 });
  M.box(0.34, 0.2, 0.3, '#2a2a33', -3.7, F + 1.1, -3.1, { r: 0.07 }); M.box(0.12, 0.04, 0.2, '#d8d8e0', -2.0, F + 1.04, -2.4, { r: 0.02 });
  // canape (dos au mur z=3.5)
  M.box(4.0, 0.5, 1.4, '#b95f45', -1.0, F + 0.25, 2.75, { r: 0.07 }); M.box(4.0, 0.95, 0.4, '#b95f45', -1.0, F + 0.9, 3.25, { r: 0.1 });
  for (const x of [-2.9, 0.9]) M.box(0.36, 0.8, 1.4, '#a8523a', x, F + 0.62, 2.75, { r: 0.09 });
  for (const x of [-2.1, -0.95, 0.2]) M.box(1.05, 0.28, 0.95, '#cf7452', x, F + 0.63, 2.6, { r: 0.08 });
  M.box(0.6, 0.55, 0.2, '#f2c230', -2.2, F + 1.05, 2.95, { r: 0.08, rz: 0.2 }); M.box(0.55, 0.5, 0.2, '#3f7d86', 0.1, F + 1.0, 2.98, { r: 0.08, rz: -0.15 });
  M.box(1.4, 0.35, 0.8, '#6f4930', 2.4, F + 0.2, 1.6, { r: 0.04 }); M.box(0.3, 0.12, 0.3, '#e8e2d2', 2.2, F + 0.45, 1.6, { r: 0.04 });
  // plante
  M.box(0.55, 0.5, 0.55, '#c9744a', -4.0, F + 0.25, 2.8, { r: 0.08 });
  for (let i = 0; i < 6; i++) M.box(0.55 - i * 0.04, 0.4, 0.5 - i * 0.04, i % 2 ? '#3f8f4a' : '#58a85a', -4.0 + Math.sin(i * 2.1) * 0.14, F + 0.7 + i * 0.28, 2.8 + Math.cos(i * 1.7) * 0.1, { r: 0.12, ry: i * 0.7 });
  // etagere
  const rb = rng(11);
  M.box(0.5, 2.7, 2.2, '#6d4c33', -4.2, F + 1.35, 0.2, { r: 0.03 });
  for (let s = 0; s < 4; s++) {
    M.box(0.44, 0.06, 2.14, '#8c6444', -4.12, F + 0.55 + s * 0.65, 0.2, { r: 0.01 });
    let z = -0.8; while (z < 1.1) { const w = 0.14 + rb() * 0.14; M.box(0.3, 0.38 + rb() * 0.18, w, ['#d9534f', '#3b6fe0', '#f2c230', '#eee', '#2f9e8f', '#8b5cf6', '#ff9f43'][Math.floor(rb() * 7)], -4.08, F + 0.8 + s * 0.65, z + w / 2, { r: 0.015 }); z += w + 0.02; }
  }
  // cadre de fenetre + chassis coulissant (moitie droite fermee, moitie gauche ouverte)
  const fc = '#f1ede4';
  M.box(4.3, 0.12, 0.4, fc, 0.8, WIN.y0 - 0.02, -3.62, { r: 0.02 }); M.box(0.16, 2.2, 0.36, fc, WIN.x0 - 0.05, (WIN.y0 + WIN.y1) / 2, -3.65, { r: 0.02 }); M.box(0.16, 2.2, 0.36, fc, WIN.x1 + 0.05, (WIN.y0 + WIN.y1) / 2, -3.65, { r: 0.02 });
  M.box(4.3, 0.14, 0.36, fc, 0.8, WIN.y1 + 0.03, -3.65, { r: 0.02 });
  M.box(0.1, 2.1, 0.12, fc, 0.8, (WIN.y0 + WIN.y1) / 2, -3.55, { r: 0.02 }); M.box(2.0, 0.08, 0.12, fc, 1.8, WIN.y1 - 0.04, -3.55, { r: 0.02 }); M.box(2.0, 0.08, 0.12, fc, 1.8, WIN.y0 + 0.04, -3.55, { r: 0.02 });
  M.box(0.08, 2.1, 0.12, fc, 2.76, (WIN.y0 + WIN.y1) / 2, -3.55, { r: 0.02 });
  // tringle de rideau
  M.box(5.8, 0.06, 0.06, '#2b2b33', 0.8, WIN.y1 + 0.22, -3.3, { r: 0.02 });
  for (const x of [-2.1, 3.7]) M.box(0.12, 0.12, 0.12, '#2b2b33', x, WIN.y1 + 0.22, -3.3, { r: 0.04 });   // embouts
  for (const x of [-2.05, 3.65]) M.box(0.05, 0.05, 0.36, '#2b2b33', x, WIN.y1 + 0.22, -3.47, { r: 0.01 });   // supports au mur

  // ---- couloir (froid) ----
  const hall = new Merger();
  hall.box(3.5, 0.1, 10.5, '#7d8793', 6.55, F - 0.05, 1.75, { r: 0 }); hall.box(0.06, 3.8, 10.2, '#aab4c0', 8.27, F + 1.9, 1.75, { r: 0 });
  hall.box(3.4, 0.06, 10.3, '#c6ced8', 6.55, F + 3.75, 1.75, { r: 0 }); hall.box(3.4, 3.8, 0.06, '#9aa6b4', 6.55, F + 1.9, 6.95, { r: 0 });
  hall.box(0.06, 3.8, 3.5, '#aab4c0', 4.84, F + 1.9, -1.8, { r: 0 }); hall.box(0.06, 3.8, 3.4, '#aab4c0', 4.84, F + 1.9, 5.3, { r: 0 });
  hall.box(0.06, 0.3, 10.2, '#6f7985', 8.2, F + 0.15, 1.75, { r: 0 });
  hall.box(1.4, 0.1, 0.9, '#3f4a58', 6.55, F + 0.02, 1.6, { r: 0.02 });   // paillasson
  const hallG = new Merger(); hallG.box(1.2, 0.07, 0.35, '#e6f1ff', 6.55, F + 3.7, 1.0, { r: 0.01 }); hallG.box(1.2, 0.07, 0.35, '#e6f1ff', 6.55, F + 3.7, 4.6, { r: 0.01 });
  // portes voisines
  for (const z of [-2.2, 4.8]) { hall.box(0.1, 3.1, 1.6, '#4f5f77', 8.2, F + 1.55, z, { r: 0.02 }); hall.box(0.12, 0.2, 0.3, '#d8d8e0', 8.17, F + 1.5, z + 0.5, { r: 0.03 }); }
  // cadre de la porte (cote piece)
  const df = '#e6dccb';
  M.box(0.2, DOOR.h, 0.14, df, 4.62, F + DOOR.h / 2, DOOR.z0 - 0.04, { r: 0.015 }); M.box(0.2, DOOR.h, 0.14, df, 4.62, F + DOOR.h / 2, DOOR.z1 + 0.04, { r: 0.015 });
  M.box(0.2, 0.14, DOOR.z1 - DOOR.z0 + 0.3, df, 4.62, F + DOOR.h + 0.05, DOOR.zc, { r: 0.015 });

  // ---- maison / corps de l'immeuble (Maple Court) -> fusionne dans la ville ----
  const C = ctx.cityM, brick = '#a85b45', trim = '#eadfc6', base = '#7e4a3b';
  C.box(24, 11.96, 17.8, base, 0, 5.98, 5.1, { r: 0 });                                            // rez + 3 etages sous le sol
  C.box(7.2, 4.1, 17.8, brick, -8.4, F + 2.05, 5.1, { r: 0 });                                     // bande gauche
  C.box(3.4, 4.1, 17.8, brick, 10.3, F + 2.05, 5.1, { r: 0 });                                     // bande droite
  C.box(9.6, 4.1, 10.2, brick, 0, F + 2.05, 8.9, { r: 0 });                                        // fond
  C.box(3.5, 4.1, 0.3, brick, 6.55, F + 2.05, -3.65, { r: 0 }); C.box(0.3, 4.1, 10.5, brick, 8.45, F + 2.05, 1.75, { r: 0 }); C.box(3.7, 4.1, 0.3, brick, 6.65, F + 2.05, 7.15, { r: 0 });
  C.box(3.5, 0.3, 10.5, '#8a5242', 6.55, F + H + 0.15, 1.75, { r: 0 });                           // toit du couloir
  C.box(24.6, 0.35, 18.2, trim, 0, F + H + 0.17, 5.1, { r: 0.04 });                                // corniche / toit (la piece est a decouvert, le plafond est dans wild)
  // corniches par etage (facade, z = -3.8)
  for (let k = 1; k <= 3; k++) C.box(24.3, 0.22, 0.3, trim, 0, 4 * k - 0.05, -3.9, { r: 0.04 });
  C.box(24.3, 0.5, 0.42, trim, 0, F + H - 0.05, -3.95, { r: 0.06 });
  for (const x of [-12, 12]) C.box(0.5, 16.2, 0.5, trim, x, 8.1, -3.9, { r: 0.05 });
  // entree + auvent + enseigne
  C.box(2.6, 3.0, 0.3, '#2c2f3a', 0, 1.5, -3.85, { r: 0.04 }); C.box(1.1, 2.6, 0.12, '#6f8fb8', -0.55, 1.4, -4.0, { r: 0.02 }); C.box(1.1, 2.6, 0.12, '#6f8fb8', 0.55, 1.4, -4.0, { r: 0.02 });
  C.box(3.4, 0.2, 1.8, '#2f6f5f', 0, 3.15, -4.7, { r: 0.05, rx: 0.12 }); for (const x of [-1.6, 1.6]) C.box(0.12, 3.0, 0.12, '#222', x, 1.5, -5.5, { r: 0.02 });
  C.box(3.4, 0.4, 3.0, '#9b9a99', 0, 0.2, -5.4, { r: 0.03 }); C.box(3.4, 0.2, 1.4, '#a9a8a6', 0, 0.1, -6.4, { r: 0.02 });
  const ms = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.7), new THREE.MeshBasicMaterial({ map: ctx.signTex('MAPLE COURT', '#1f3f35', '#f2e6b8', 256, 60, 'bold 32px Arial') }));
  ms.position.set(0, 3.8, -4.06); ms.rotation.y = Math.PI; group.add(ms);
  // fenetres de la facade (emplacements instancies, couleurs gerees par la ville)
  for (let k = 0; k < 4; k++) for (const x of [-10.5, -7.5, -4.5, -1.5, 1.5, 4.5, 7.5, 10.5]) {
    if (k === 0 && Math.abs(x) < 2) continue;
    if (k === 3 && Math.abs(x) < 8.7 && x > -5) continue;      // fenetre de l'appartement + couloir
    if (k === 3 && x === -4.5) continue;
    ctx.winSlots.push({ x, y: 4 * k + 2.2, z: -3.84, dir: -1, w: 1.7, h: 2.0, seed: 100 + k * 9 + x });
  }
  const aptMesh = M.build(stdMat()); group.add(aptMesh);
  group.add(G.build(glowMat(), false));
  const hallMesh = hall.build(stdMat({ roughness: 0.9 })); group.add(hallMesh);
  group.add(hallG.build(glowMat(), false));

  // ---- ecran du portable (canvas anime) ----
  const sc = document.createElement('canvas'); sc.width = 320; sc.height = 200;
  const sg = sc.getContext('2d'); const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace;
  const clips = []; { const r = rng(55); const cols = ['#ff6b6b', '#ffd83d', '#5df2a0', '#7fb0ff', '#c78bff', '#ff9f43']; for (let tr = 0; tr < 4; tr++) { let x = 6 + r() * 14; while (x < 300) { const w = 24 + r() * 60; clips.push({ tr, x, w, c: cols[Math.floor(r() * 6)] }); x += w + 4 + r() * 12; } } }
  let lastScr = -1;
  function drawScreen(t) {
    const f = Math.round(t * 20); if (f === lastScr) return; lastScr = f;
    sg.fillStyle = '#14161f'; sg.fillRect(0, 0, 320, 200);
    sg.fillStyle = '#232738'; sg.fillRect(8, 8, 150, 84); sg.fillStyle = '#7fb0ff'; sg.fillRect(14, 14, 138, 72); sg.fillStyle = '#ffd83d'; sg.fillRect(40 + 10 * Math.sin(t), 40, 30, 30);
    sg.fillStyle = '#232738'; sg.fillRect(166, 8, 146, 84); for (let i = 0; i < 5; i++) { sg.fillStyle = '#3b4160'; sg.fillRect(172, 16 + i * 15, 60 + (i * 37) % 70, 6); }
    sg.fillStyle = '#1b1e2c'; sg.fillRect(0, 100, 320, 100);
    for (const c of clips) { sg.fillStyle = c.c; sg.fillRect(c.x, 108 + c.tr * 22, c.w, 17); }
    const px = 20 + ((t * 18) % 280);
    sg.fillStyle = '#fff'; sg.fillRect(px, 100, 2, 100); sg.fillRect(px - 4, 100, 10, 5);
    stex.needsUpdate = true;
  }
  const lid = new THREE.Group(); lid.position.set(-2.8, F + 1.065, -3.0); lid.rotation.x = -0.26; group.add(lid);
  const lidBack = new THREE.Mesh(new RoundedBox(0.92, 0.62, 0.04), new THREE.MeshStandardMaterial({ color: '#c8ccd8', roughness: 0.4, metalness: 0.3 })); lidBack.position.y = 0.31; lidBack.castShadow = true; lid.add(lidBack);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.52), new THREE.MeshBasicMaterial({ map: stex, toneMapped: false })); scr.position.set(0, 0.31, 0.022); lid.add(scr);

  // ---- camera sur trepied + ring light ----
  const rig = new THREE.Group(); rig.position.set(-1.0, F, 1.0); rig.rotation.y = Math.atan2(-1.8, -2.4); group.add(rig);
  const R = new Merger(), RG = new Merger();
  // pieds du trepied : joints en haut, ecartes au sol (le haut penche vers l'axe)
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; R.box(0.06, 1.9, 0.06, '#262630', Math.sin(a) * 0.26, 0.86, Math.cos(a) * 0.26, { r: 0.015, rx: -Math.cos(a) * 0.25, rz: Math.sin(a) * 0.25 }); }
  R.cyl(0.08, 0.08, 0.2, '#15151c', 0, 1.78, 0); R.box(0.3, 0.1, 0.3, '#15151c', 0, 1.92, 0, { r: 0.03 });
  R.box(0.5, 0.42, 0.7, '#1c1c24', 0, 2.2, 0, { r: 0.07 }); R.box(0.34, 0.34, 0.28, '#101016', 0, 2.2, 0.45, { r: 0.05 }); R.cyl(0.15, 0.17, 0.26, '#0b0b10', 0, 2.2, 0.68, { rx: Math.PI / 2, seg: 14 });
  R.box(0.36, 0.3, 0.06, '#2a3a5a', 0.38, 2.2, -0.05, { r: 0.02 }); R.box(0.12, 0.1, 0.08, '#444', 0, 2.5, -0.1, { r: 0.02 });
  R.cyl(0.05, 0.05, 0.9, '#262630', 0.7, 1.6, 0.25); R.box(0.46, 0.5, 0.05, '#e8e8f0', 0.7, 2.3, 0.25, { r: 0.02 });   // petit mat + panneau
  R.cyl(0.03, 0.03, 0.9, '#262630', 0, 1.75, 0.8, { rx: 0 });
  const rigMesh = R.build(stdMat()); rig.add(rigMesh);
  // ring light : un vrai anneau lisse (tore) + son boitier, plus de petits blocs
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 12, 64), new THREE.MeshBasicMaterial({ color: '#fff1d8' })); ring.position.set(0, 2.2, 0.85); rig.add(ring);
  const ringBack = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.075, 10, 64), new THREE.MeshStandardMaterial({ color: '#2a2a32', roughness: 0.6 })); ringBack.position.set(0, 2.2, 0.8); ringBack.castShadow = true; rig.add(ringBack);
  const recMat = new THREE.MeshBasicMaterial({ color: '#ff1d1d' });
  const rec = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), recMat); rec.position.set(0.12, 2.42, 0.36); rig.add(rec);
  const recBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), recMat); recBack.position.set(0.38, 2.38, -0.09); rig.add(recBack);

  // ---- verre, fissures, rideaux ----
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.1), new THREE.MeshStandardMaterial({ color: '#cfe6ff', roughness: 0.1, transparent: true, opacity: 0.14, depthWrite: false }));
  glass.position.set(1.8, (WIN.y0 + WIN.y1) / 2, -3.6); glass.rotation.y = Math.PI; glass.userData.noBlock = true; group.add(glass);
  const cc = document.createElement('canvas'); cc.width = 256; cc.height = 256; const cg = cc.getContext('2d');
  { const r = rng(77); cg.strokeStyle = 'rgba(240,250,255,0.95)'; cg.lineWidth = 2; const cx = 150, cy = 120;
    for (let i = 0; i < 11; i++) { let a = i / 11 * 6.283 + r() * 0.4, x = cx, y = cy, len = 70 + r() * 140; cg.beginPath(); cg.moveTo(x, y); for (let s = 0; s < 6; s++) { a += (r() - 0.5) * 0.4; const l = len / 6; x += Math.cos(a) * l; y += Math.sin(a) * l; cg.lineTo(x, y); if (r() < 0.3) { cg.moveTo(x, y); cg.lineTo(x + Math.cos(a + 0.9) * 26, y + Math.sin(a + 0.9) * 26); cg.moveTo(x, y); } } cg.stroke(); }
    cg.lineWidth = 1.4; for (const rad of [18, 40, 68]) { cg.beginPath(); for (let i = 0; i <= 12; i++) { const a = i / 12 * 6.283, rr = rad * (0.85 + r() * 0.3); const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr; i ? cg.lineTo(px, py) : cg.moveTo(px, py); } cg.stroke(); } }
  const ctex = new THREE.CanvasTexture(cc); ctex.colorSpace = THREE.SRGBColorSpace;
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.1), new THREE.MeshBasicMaterial({ map: ctex, transparent: true, opacity: 0, depthWrite: false }));
  crack.position.set(1.8, (WIN.y0 + WIN.y1) / 2, -3.598); crack.rotation.y = Math.PI; group.add(crack);
  // rideaux accroches a la tringle par des anneaux (le haut du tissu touche la tringle)
  const curt = (x0, w, col, ph) => { const g = new THREE.Group(); g.position.set(x0, WIN.y1 + 0.2, -3.3); group.add(g); const m = new Merger();
    for (let i = 0; i < 4; i++) m.box(w / 4 + 0.02, 2.55 - (i % 2) * 0.08, 0.1, col, (i - 1.5) * w / 4, -1.3, (i % 2) * 0.04, { r: 0.04 });
    for (let i = 0; i < 5; i++) m.box(0.06, 0.12, 0.12, '#2b2b33', (i - 2) * w / 4.4, 0.02, 0, { r: 0.02 });
    g.add(m.build(stdMat(), true)); g.userData.ph = ph; return g; };
  const curtL = curt(-0.95, 0.95, '#d9a05a', 0.3), curtR = curt(3.15, 0.9, '#d9a05a', 2.0);

  // ---- porte (battant anime) ----
  const pivot = new THREE.Group(); pivot.position.set(DOOR.x - 0.06, F, DOOR.z1); group.add(pivot);
  const DM = new Merger();
  DM.box(0.1, DOOR.h - 0.05, 1.66, '#7a4f33', 0, DOOR.h / 2, -0.83, { r: 0.02 });
  DM.box(0.04, 1.1, 0.58, '#6a4129', -0.06, 2.1, -0.45, { r: 0.015 }); DM.box(0.04, 1.1, 0.58, '#6a4129', -0.06, 2.1, -1.22, { r: 0.015 }); DM.box(0.04, 1.1, 0.58, '#6a4129', -0.06, 0.8, -0.45, { r: 0.015 }); DM.box(0.04, 1.1, 0.58, '#6a4129', -0.06, 0.8, -1.22, { r: 0.015 });
  DM.box(0.06, 0.25, 0.2, '#d5b24a', -0.07, 2.65, -0.3, { r: 0.02 }); DM.box(0.05, 0.16, 0.16, '#c9a040', -0.07, 1.55, -1.5, { r: 0.02 });
  const leaf = DM.build(stdMat()); pivot.add(leaf);
  const knob = new THREE.Group(); knob.position.set(-0.1, 1.5, -1.5); pivot.add(knob);
  const KM = new Merger(); KM.box(0.08, 0.06, 0.3, '#d5b24a', -0.04, 0, 0.1, { r: 0.025 }); KM.cyl(0.05, 0.05, 0.1, '#d5b24a', -0.03, 0, 0, { rz: Math.PI / 2 }); knob.add(KM.build(stdMat({ metalness: 0.5, roughness: 0.4 }), false));
  const stub = new THREE.Group(); stub.visible = false; group.add(stub);   // restes de la porte arrachee
  { const SM = new Merger(); SM.box(0.09, 1.0, 0.18, '#7a4f33', DOOR.x - 0.1, F + 0.5, DOOR.z1 - 0.12, { r: 0.015, rz: 0.1 }); SM.box(0.09, 0.5, 0.15, '#7a4f33', DOOR.x - 0.12, F + 1.35, DOOR.z1 - 0.1, { r: 0.015, rz: -0.35 }); SM.box(0.1, 0.35, 0.1, '#d5b24a', DOOR.x - 0.05, F + 2.5, DOOR.z1 - 0.06, { r: 0.015 }); SM.box(0.1, 0.35, 0.1, '#d5b24a', DOOR.x - 0.05, F + 0.5, DOOR.z1 - 0.06, { r: 0.015 }); stub.add(SM.build(stdMat())); }
  // debris de porte
  const NDB = 26, dbMesh = makeInstanced(unitBox(0.15), new THREE.MeshStandardMaterial({ roughness: 0.85 }), NDB); dbMesh.visible = false; group.add(dbMesh);
  const deb = []; { const r = rng(4242); const cols = ['#7a4f33', '#6a4129', '#8a5c3a', '#d5b24a', '#5a3722'];
    for (let i = 0; i < NDB; i++) { const kind = i < 9 ? 'plank' : i < 12 ? 'hinge' : 'chip'; const sz = kind === 'plank' ? [0.9 + r() * 0.9, 0.08, 0.22 + r() * 0.3] : kind === 'hinge' ? [0.3, 0.1, 0.1] : [0.12 + r() * 0.1, 0.1, 0.12 + r() * 0.1];
      const p0 = V(DOOR.x - 0.1, F + 0.3 + r() * 2.6, DOOR.z0 + 0.1 + r() * 1.5); const v = V(-(4 + r() * 6.5), 1 + r() * 4.5, (r() - 0.5) * 4.5);
      const hh = sz[1] / 2 + 0.02, g = 15, disc = v.y * v.y + 2 * g * (p0.y - (F + hh)); const tl = (v.y + Math.sqrt(Math.max(disc, 0))) / g;
      deb.push({ sz, p0, v, tl, yaw0: r() * 6.28, yawRate: (r() - 0.5) * 7, rollN: (r() < 0.5 ? 1 : 2) * (r() < 0.5 ? 1 : -1), hh, tilt: (r() - 0.5) * 0.5, col: cols[Math.floor(r() * cols.length)] }); } }
  const _c = new THREE.Color(); deb.forEach((d, i) => dbMesh.setColorAt(i, _c.set(d.col)));
  const hallCol = new THREE.PointLight('#bcd6ff', 11, 5.5, 1.6); hallCol.position.set(6.5, F + 3.3, 1.5); group.add(hallCol);

  // ---- lumieres de l'interieur ----
  const spot = new THREE.SpotLight('#ffd7a0', 60, 0, 1.25, 0.85, 1.4); spot.position.set(0, F + 3.7, 0.3); spot.target.position.set(0, F, 0.2); group.add(spot, spot.target);
  spot.castShadow = true; spot.shadow.mapSize.set(q === 'final' ? 1024 : 512, q === 'final' ? 1024 : 512); spot.shadow.bias = -0.0005; spot.shadow.radius = 4; spot.shadow.camera.near = 0.3; spot.shadow.camera.far = 14;
  const fill = new THREE.PointLight('#ffcf9a', 10, 10, 1.4); fill.position.set(0.8, F + 2.6, -1.2); group.add(fill);
  const deskLamp = new THREE.PointLight('#a9c6ff', 3.5, 4.0, 1.5); deskLamp.position.set(-2.8, F + 1.8, -2.2); group.add(deskLamp);   // lueur de l'ecran

  const anchors = {
    desk: V(-2.8, F + 1.9, -2.7), laptop: V(-2.8, F + 1.4, -2.95), tripod: V(-1.0, F + 2.2, 1.0),
    // passage camera par la moitie OUVERTE de la fenetre (x -1.2..0.8) : jamais par le montant central ni la vitre
    'window-in': V(-0.2, F + 1.9, -3.1), 'window-out': V(-0.2, F + 1.9, -6.8), 'window-mid': V(-0.2, F + 1.95, -3.65),
    door: V(4.5, F + 1.5, DOOR.zc), hall: V(6.5, F + 1.9, 1.0),
  };
  const marks = {
    desk: { pos: V(-2.8, F, -1.35), facing: Math.PI },
    window: { pos: V(0.8, F, -2.4), facing: Math.PI },
    room: { pos: V(0.2, F, 0.2), facing: Math.PI },
    'door-in': { pos: V(3.3, F, DOOR.zc), facing: Math.PI / 2 },
    'door-out': { pos: V(6.2, F, DOOR.zc), facing: -Math.PI / 2 },
    couch: { pos: V(-1.0, F + 0.5, 2.7), facing: Math.PI, seat: F + 0.77 },   // seat = dessus du coussin (point d'assise)
    'couch-front': { pos: V(-1.0, F, 1.0), facing: 0 },
    'chair': { pos: V(-2.8, F + 0.62, -0.15), facing: Math.PI, seat: F + 0.62 },
  };

  const dummy = new THREE.Object3D();
  function update(t, state) {
    drawScreen(t);
    const chaos = state.city === 'chaos' || state.city === 'doom' ? 1.8 : 1;
    // clignotement REC (1 Hz, 60 % allume)
    recMat.color.set(((t * 1.0) % 1) < 0.6 ? '#ff1d1d' : '#3a0707');
    // rideaux
    for (const c of [curtL, curtR]) { const ph = c.userData.ph; c.rotation.x = chaos * (0.07 * Math.sin(t * 0.9 + ph) + 0.04 * Math.sin(t * 2.3 + ph * 2)) + 0.05; c.rotation.z = 0.03 * chaos * Math.sin(t * 1.3 + ph); }
    // verre
    const eg = ev(state, 'glass', t);
    crack.material.opacity = eg ? clamp((t - eg.t0) / 0.1) : 0;
    // porte
    const eb = ev(state, 'doorbang', t), ek = ev(state, 'doorbreak', t);
    const broken = !!ek;
    leaf.visible = !broken; knob.visible = !broken; stub.visible = broken; dbMesh.visible = broken;
    if (!broken) {
      let env = 0, osc = 0; if (eb) ({ env, osc } = bang(t, eb.t0, bangLevel(state, eb)));
      pivot.position.x = DOOR.x - 0.06 - 0.09 * env * Math.abs(osc) * 0.7; pivot.rotation.y = 0.016 * osc;
      knob.rotation.z = -0.55 * clamp(env * 2.2) * (Math.sin(t * 40) > -0.3 ? 1 : 0.2);
    }
    if (broken) {
      const tb = t - ek.t0; dbMesh.count = NDB;
      for (let i = 0; i < NDB; i++) {
        const d = deb[i]; const tt = Math.max(0, tb); const ta = Math.min(tt, d.tl), tg = Math.max(0, tt - d.tl);
        const x = d.p0.x + d.v.x * ta + d.v.x * 0.22 * (1 - Math.exp(-5 * tg)), z = d.p0.z + d.v.z * ta + d.v.z * 0.2 * (1 - Math.exp(-5 * tg));
        const y = d.p0.y + d.v.y * ta - 0.5 * 15 * ta * ta;
        dummy.position.set(x, Math.max(y, F + d.hh), z);
        const roll = d.rollN * Math.PI * (ta / Math.max(d.tl, 0.001));
        dummy.rotation.set(roll, d.yaw0 + d.yawRate * ta, d.tilt * Math.exp(-tg * 3), 'YXZ');
        dummy.scale.set(d.sz[0], d.sz[1], d.sz[2]); dummy.updateMatrix(); dbMesh.setMatrixAt(i, dummy.matrix);
      }
      dbMesh.instanceMatrix.needsUpdate = true; if (dbMesh.instanceColor) dbMesh.instanceColor.needsUpdate = true;
    }
  }
  crack.userData.noBlock = true;
  // obstacles au sol (rectangles x0,z0,x1,z1) : les personnages les contournent, le controle signale ceux qu'on traverse
  const obstacles = [
    { name: 'bureau', x0: -4.45, z0: -3.5, x1: -1.15, z1: -1.92, y0: F, y1: F + 1.2 },
    { name: 'chaise', x0: -3.3, z0: -0.65, x1: -2.3, z1: 0.45, y0: F, y1: F + 1.6 },
    { name: 'canape', x0: -3.15, z0: 2.0, x1: 1.15, z1: 3.5, y0: F, y1: F + 1.4 },
    { name: 'table basse', x0: 1.65, z0: 1.15, x1: 3.15, z1: 2.05, y0: F, y1: F + 0.55 },
    { name: 'plante', x0: -4.35, z0: 2.45, x1: -3.65, z1: 3.15, y0: F, y1: F + 2.4 },
    { name: 'etagere', x0: -4.5, z0: -0.95, x1: -3.9, z1: 1.35, y0: F, y1: F + 2.75 },
    { name: 'trepied', x0: -2.0, z0: 0.1, x1: -0.45, z1: 1.55, y0: F, y1: F + 2.8 },
  ];
  return { group, anchors, marks, wild, obstacles, update, lights: { spot, fill, deskLamp, hallCol }, doorBroken: (t, state) => !!ev(state, 'doorbreak', t) };
}

import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
function RoundedBox(w, h, d) { return new RoundedBoxGeometry(w, h, d, 2, Math.min(0.03, d * 0.49)); }
