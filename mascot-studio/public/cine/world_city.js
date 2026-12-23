// Ville 3D : rue Main Street, immeubles des deux cotes, banque, mobilier urbain, voitures, fenetres instanciees.
import { THREE, Merger, stdMat, glowMat, rng, hash, clamp, lerp, sstep, V, ev, makeInstanced, setInst, unitBox, signTexture } from './world_util.js';

export const ST = { facNear: -3.8, roadN: -7.0, roadF: -19.0, facFar: -22.2, bankX: 58, x0: -70, x1: 56, collapse: [-44, -35] };
export const JAM = [
  { x: -22, z: -11.6, yaw: 0.35 }, { x: -9, z: -13.8, yaw: Math.PI - 0.5 }, { x: 8, z: -11.8, yaw: -0.25 }, { x: 18, z: -14.2, yaw: Math.PI + 0.3 },
  { x: 28, z: -12.3, yaw: 1.2 }, { x: 36, z: -14.0, yaw: Math.PI - 0.15 }, { x: 44, z: -11.7, yaw: 0.1 }, { x: -34, z: -13.9, yaw: Math.PI + 0.2 },
];
const BCOL = ['#b58a6a', '#8f7f9a', '#a9b6a0', '#c98f6a', '#7f93a8', '#c2b79a', '#9b6b5a', '#6f8a85', '#d0a56a', '#a37b8a'];
const CCOL = ['#d9534f', '#3b6fe0', '#f2c230', '#e9e9ee', '#2f9e8f', '#8b5cf6', '#ff9f43', '#4a4f5c', '#7fb0ff', '#9bc46a'];

// Fenetres dessinees par le shader sur toutes les faces verticales (dos et cotes des immeubles, ville lointaine) :
// plus de gros blocs nus en arriere-plan, et 0 objet en plus a dessiner. mode 0 = ville lointaine, 1 = rue (facades deja equipees exclues)
export const WINU = { uLit: { value: 0.12 }, uGlow: { value: 0 }, uDark: { value: new THREE.Color('#6f879f') }, uLitC: { value: new THREE.Color('#ffd49a') } };
export function windowGrid(mat, mode) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, WINU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWP; varying vec3 vWN; uniform float uLit, uGlow; uniform vec3 uDark, uLitC;
float winMask(out float lit){
  float vert = 1.0 - step(0.5, abs(vWN.y));
  float cw = ${mode ? '3.0' : '4.2'}, ch = ${mode ? '4.0' : '4.6'}, y0 = ${mode ? '6.2' : '3.0'};
  vec2 g = vec2(abs(vWN.x) > 0.5 ? vWP.z : vWP.x, vWP.y - y0);
  vec2 cell = floor(vec2(g.x / cw, g.y / ch)), c = fract(vec2(g.x / cw, g.y / ch));
  float w = step(0.2, c.x) * step(c.x, 0.8) * step(0.25, c.y) * step(c.y, 0.82) * vert * step(0.0, g.y);
  ${mode ? `if ((vWN.z < -0.5 && abs(vWP.z + 3.85) < 0.8) || (vWN.z > 0.5 && abs(vWP.z + 22.2) < 0.7) || vWP.x > 56.5 || (abs(vWP.x) < 12.6 && vWP.z > -4.3 && vWP.z < 15.0)) w = 0.0;` : ''}
  float r = fract(sin(dot(cell + vec2(${mode ? '0.0' : '17.0'}, 0.0), vec2(12.9898, 78.233))) * 43758.5453);
  lit = step(1.0 - uLit, r);
  return w;
}`).replace('#include <color_fragment>', `#include <color_fragment>
  float wLit; float wM = winMask(wLit);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(uDark, uLitC, wLit), wM * 0.92);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += uLitC * wM * wLit * uGlow;');
  };
  mat.customProgramCacheKey = () => 'wingrid' + mode;
  return mat;
}

function genRow(x0, x1, seed, skip) {
  const r = rng(seed), out = []; let x = x0;
  while (x < x1 - 4) {
    let w = 7 + Math.floor(r() * 7); if (x + w > x1 - 4) w = x1 - x;
    const h = [12, 16, 16, 20, 24, 28, 32][Math.floor(r() * 7)];
    out.push({ x0: x, x1: x + w, h, c: BCOL[Math.floor(r() * BCOL.length)], seed: Math.floor(r() * 1000) });
    x += w;
  }
  return out;
}

export function buildCity(scene, ctx) {
  const q = ctx.quality, C = ctx.cityM, group = new THREE.Group(); group.name = 'city'; scene.add(group);
  const G = new Merger();                           // emissif fixe (enseignes etc.)
  const fz = (s) => (s === 'n' ? ST.facNear : ST.facFar), dirOf = (s) => (s === 'n' ? -1 : 1);

  // ---- sol, chaussee, trottoirs ----
  C.box(520, 0.2, 520, '#3d4047', 0, -0.2, -20, { r: 0 });
  C.box(190, 0.05, 12, '#383a41', -37, 0.025, -13, { r: 0 });
  C.box(190, 0.16, 3.2, '#a8a49c', -37, 0.08, -5.4, { r: 0 }); C.box(190, 0.16, 3.2, '#a8a49c', -37, 0.08, -20.6, { r: 0 });
  C.box(190, 0.2, 0.2, '#c9c3b5', -37, 0.1, -7.1, { r: 0 }); C.box(190, 0.2, 0.2, '#c9c3b5', -37, 0.1, -18.9, { r: 0 });
  for (let x = -128; x < 56; x += 5) C.box(2.4, 0.01, 0.2, '#e8c34a', x, 0.055, -13, { r: 0 });
  C.box(190, 0.01, 0.12, '#d9d9d0', -37, 0.055, -7.6, { r: 0 }); C.box(190, 0.01, 0.12, '#d9d9d0', -37, 0.055, -18.4, { r: 0 });
  for (let i = 0; i < 9; i++) C.box(3.2, 0.012, 0.7, '#e9e9e2', 14, 0.056, -8.3 - i * 1.15, { r: 0 });
  // plaques d'egout et marquages
  for (const [x, z] of [[-30, -11.7], [3, -14.3], [32, -11.8], [-58, -14.2]]) C.cyl(0.55, 0.55, 0.02, '#2a2c32', x, 0.06, z);

  // ---- immeubles ----
  const rowN = genRow(-70, -12, 501).concat(genRow(12, 52, 777));
  // la rangee du fond s'arrete a x=45 : une rue transversale (x 45..51) separe les immeubles de la banque, les voitures y tournent
  const rowF = genRow(-70, ST.collapse[0], 902).concat(genRow(ST.collapse[1], 45, 1203));
  C.box(6.2, 0.05, 44, '#383a41', 48.5, 0.03, -41, { r: 0 });
  for (let z = -22; z > -62; z -= 5) C.box(0.2, 0.01, 2.4, '#e8c34a', 48.5, 0.06, z, { r: 0 });
  C.box(1.6, 0.16, 44, '#a8a49c', 44.6, 0.08, -41, { r: 0 }); C.box(1.6, 0.16, 44, '#a8a49c', 52.4, 0.08, -41, { r: 0 });
  const signs = [];
  const place = (b, side) => {
    const dir = dirOf(side), zf = fz(side), d = 14, cx = (b.x0 + b.x1) / 2, w = b.x1 - b.x0, zc = zf - dir * d / 2;
    C.box(w, b.h, d, b.c, cx, b.h / 2, zc, { r: 0 });
    C.box(w + 0.4, 0.5, d + 0.4, '#e6dcc8', cx, b.h + 0.25, zc, { r: 0.05 });
    C.box(w + 0.2, 0.3, 0.5, '#e6dcc8', cx, 4, zf + dir * 0.25, { r: 0 });
    const rr = rng(b.seed);
    if (rr() < 0.7) C.box(2 + rr() * 2, 1.2 + rr(), 2 + rr() * 2, '#8d8e92', cx + (rr() - 0.5) * (w - 4), b.h + 1.1, zc + (rr() - 0.5) * 6, { r: 0.1 });
    if (rr() < 0.4) C.cyl(1.2, 1.2, 2.2, '#7a5a42', cx + (rr() - 0.5) * (w - 4), b.h + 1.6, zc + (rr() - 0.5) * 6, { seg: 10 });
    // vitrine + store
    const sw = w - 1.6, ac = ['#c94f3f', '#2f6f5f', '#3b5fa0', '#d9a03a', '#7a3f8f'][Math.floor(rr() * 5)];
    C.box(sw, 2.8, 0.3, '#232a38', cx, 1.5, zf + dir * 0.12, { r: 0.03 });
    C.box(sw, 0.16, 1.7, ac, cx, 3.2, zf + dir * 0.95, { r: 0.04, rx: dir * -0.18 });
    for (let i = 0; i < Math.floor(sw / 1.2); i++) C.box(0.6, 0.12, 1.45, i % 2 ? '#f4f0e4' : ac, cx - sw / 2 + 0.6 + i * 1.2, 3.12, zf + dir * 0.95, { r: 0.02, rx: dir * -0.18 });
    // fenetres
    const cols = Math.max(1, Math.floor((w - 1) / 3)), pad = (w - cols * 3) / 2;
    for (let k = 1; 4 * k + 3.2 < b.h; k++) for (let c = 0; c < cols; c++) ctx.winSlots.push({ x: b.x0 + pad + 1.5 + c * 3, y: 4 * k + 2.2, z: zf + dir * 0.05, dir, w: 1.7, h: 2.0, seed: b.seed * 31 + k * 7 + c });
    return { cx, w, zf, dir };
  };
  const placed = [];
  for (const b of rowF) placed.push({ ...place(b, 'f'), b, side: 'f' });
  for (const b of rowN) placed.push({ ...place(b, 'n'), b, side: 'n' });
  const near = (x, side) => placed.filter((p) => p.side === side).sort((a, b) => Math.abs(a.cx - x) - Math.abs(b.cx - x))[0];
  const addSign = (p, text, bg, fg, y = 4.9) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(p.w - 1, 5), 1.3), new THREE.MeshBasicMaterial({ map: signTexture(text, bg, fg, 256, 66, 'bold 40px Arial') })); m.position.set(p.cx, y, p.zf + p.dir * 0.12); if (p.dir < 0) m.rotation.y = Math.PI; group.add(m); };
  addSign(near(-24, 'f'), 'CAFE', '#3a2418', '#ffd9a0'); addSign(near(24, 'f'), 'PHARMACY', '#14503c', '#e8fff2');
  addSign(near(-38, 'n'), 'DINER', '#7a1f1f', '#fff1c8'); addSign(near(34, 'n'), 'LAUNDRY', '#1f3f7a', '#e0efff');

  // ---- banque (au bout de la rue) ----
  const BX = ST.bankX, stone = '#d9d0ba', stone2 = '#c7bda3';
  C.box(28, 15, 32, stone, BX + 14, 7.5, -19, { r: 0 }); C.box(28.6, 0.7, 32.6, stone2, BX + 14, 15.3, -19, { r: 0.05 });
  C.box(4, 2.2, 10, stone2, BX + 12, 16.7, -19, { r: 0.06 }); C.cyl(2.6, 3.2, 3, '#9aa8a0', BX + 12, 18.8, -19, { seg: 14 });
  C.box(6, 0.4, 28, stone2, BX - 3.5, 0.2, -19, { r: 0.03 });
  for (let i = 0; i < 4; i++) C.box(5.4 - i * 1.1, 0.2 * (i + 1) + 0.2, 17 - i * 0.8, '#bdb5a0', BX - 1.4 - (3 - i) * 0.0 - i * 0.55 + 1.2, 0.1 * (i + 1) + 0.2, -19, { r: 0.02 });
  for (let i = 0; i < 6; i++) { const z = -32 + i * 5.2 + 1.5; C.box(1.7, 0.5, 1.7, stone2, BX - 2.2, 0.8, z, { r: 0.05 }); C.cyl(0.7, 0.78, 11.2, stone, BX - 2.2, 6.6, z, { seg: 12 }); C.box(1.8, 0.45, 1.8, stone2, BX - 2.2, 12.4, z, { r: 0.05 }); }
  C.box(4.2, 1.5, 32, stone2, BX - 1.2, 13.4, -19, { r: 0.04 });
  { // fronton triangulaire
    const sh = new THREE.Shape(); sh.moveTo(-16, 0); sh.lineTo(16, 0); sh.lineTo(0, 3.6); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 3.6, bevelEnabled: false }); g.translate(0, 0, -1.8); g.rotateY(Math.PI / 2); C.geo(g, stone, BX - 1.2, 14.15, -19);
  }
  C.box(0.4, 6.2, 4.4, '#34303a', BX - 0.1, 3.1, -19, { r: 0.04 }); C.box(0.3, 4, 1.8, '#4b6a88', BX - 0.3, 2.6, -17.6, { r: 0.02 }); C.box(0.3, 4, 1.8, '#4b6a88', BX - 0.3, 2.6, -20.4, { r: 0.02 });
  for (const z of [-30, -25, -13, -8]) C.box(0.3, 5, 2.4, '#40607e', BX - 0.1, 3.2, z, { r: 0.02 });
  const bs = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.5), new THREE.MeshBasicMaterial({ map: signTexture('BANK', '#2b2f3a', '#f2d37a', 256, 48, 'bold 38px Arial') })); bs.position.set(BX - 3.35, 13.4, -19); bs.rotation.y = -Math.PI / 2; group.add(bs);

  // ---- mobilier urbain ----
  const lampPos = [];
  for (let x = -56; x <= 49; x += 14) { lampPos.push([x, -6.7, -1], [x + 7, -19.3, 1]); }
  for (const [x, z, s] of lampPos) {
    C.box(0.16, 4.6, 0.16, '#2a2e38', x, 2.3, z, { r: 0.03 }); C.box(0.5, 0.3, 0.5, '#2a2e38', x, 0.15, z, { r: 0.05 });
    C.box(0.12, 0.12, 1.5, '#2a2e38', x, 4.55, z + s * 0.7, { r: 0.03 }); C.box(0.7, 0.16, 0.4, '#343845', x, 4.55, z + s * 1.4, { r: 0.05 });
  }
  const bulbs = makeInstanced(new THREE.BoxGeometry(0.6, 0.1, 0.3), new THREE.MeshBasicMaterial({ color: '#ffe3a0' }), lampPos.length, false);
  lampPos.forEach(([x, z, s], i) => setInst(bulbs, i, x, 4.45, z + s * 1.4)); bulbs.count = lampPos.length; bulbs.instanceMatrix.needsUpdate = true; group.add(bulbs);
  const tl = [[-14, -7.3, -1], [14, -7.3, -1], [-14, -18.7, 1], [14, -18.7, 1]];
  const tlM = makeInstanced(new THREE.BoxGeometry(0.34, 0.34, 0.16), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 12, false);
  tl.forEach(([x, z, s], i) => {
    C.box(0.2, 5.0, 0.2, '#22262e', x, 2.5, z, { r: 0.04 }); C.box(0.14, 0.14, 2.4, '#22262e', x, 4.8, z + s * 1.1, { r: 0.03 });
    C.box(0.55, 1.5, 0.35, '#15171c', x, 4.55, z + s * 2.2, { r: 0.08 });
    for (let j = 0; j < 3; j++) setInst(tlM, i * 3 + j, x, 4.95 - j * 0.45, z + s * 2.2 - s * 0.19);
  });
  tlM.count = 12; tlM.instanceMatrix.needsUpdate = true; group.add(tlM);
  const tc = new THREE.Color(); const tlCol = (i, color) => { tlM.setColorAt(i, tc.set(color)); };
  // arbres automnaux
  const AU = ['#d98a3a', '#c94f2e', '#e3b13d', '#9f4a2a', '#6f8a3a'];
  const tree = (x, z, k) => { const r = rng(k * 13 + 5); C.box(0.34, 2.2, 0.34, '#5b3d2a', x, 1.1, z, { r: 0.06 }); C.box(0.5, 0.4, 0.5, '#4b3222', x, 0.2, z, { r: 0.08 });
    C.box(2.2, 1.6, 2.2, AU[Math.floor(r() * 5)], x, 3.0, z, { r: 0.5 }); C.box(1.8, 1.5, 1.8, AU[Math.floor(r() * 5)], x + (r() - 0.5) * 0.6, 4.3, z + (r() - 0.5) * 0.6, { r: 0.5 }); C.box(1.2, 1.1, 1.2, AU[Math.floor(r() * 5)], x, 5.3, z, { r: 0.4 }); };
  [-56, -42, -28, -14, 14, 28, 42].forEach((x, i) => tree(x, -6.0, i + 1)); [-28, -7, 14, 35].forEach((x, i) => tree(x, -20.0, i + 20));
  // bornes, bancs, poubelles, boites
  for (const x of [-26, -3.5, 22, 40]) { C.box(0.36, 0.9, 0.36, '#c9302c', x, 0.55, -6.6, { r: 0.1 }); C.box(0.2, 0.2, 0.5, '#d8d8d8', x, 0.8, -6.6, { r: 0.04 }); }
  for (const x of [-18, 6, 30]) { C.box(1.8, 0.14, 0.6, '#7a5a3a', x, 0.55, -4.6, { r: 0.03 }); C.box(1.8, 0.5, 0.1, '#7a5a3a', x, 0.9, -4.3, { r: 0.03 }); C.box(0.1, 0.5, 0.5, '#333', x - 0.8, 0.3, -4.6, { r: 0.02 }); C.box(0.1, 0.5, 0.5, '#333', x + 0.8, 0.3, -4.6, { r: 0.02 }); }
  for (const x of [-12, 4, 24, -48, 46]) C.box(0.7, 1.0, 0.7, '#3f5f4a', x, 0.6, -4.3, { r: 0.12 });
  C.box(0.9, 1.5, 0.7, '#2f5fa8', 9, 0.9, -6.5, { r: 0.12 }); C.box(0.9, 0.2, 0.7, '#e8e8f0', 9, 1.75, -6.5, { r: 0.08 });
  // couloir de bus
  C.box(5.0, 0.15, 1.8, '#3a3f4a', -33, 3.1, -20.2, { r: 0.03 }); for (const x of [-35.2, -30.8]) C.box(0.12, 3.0, 0.12, '#3a3f4a', x, 1.55, -20.9, { r: 0.02 });

  // ---- ciel lointain : blocs en cercle autour de la rue ----
  const sky = new Merger(), sg = new Merger(), rr = rng(2024);
  const FARC = ['#8296b4', '#93a2ba', '#7488a8', '#a3aec2', '#b4a990', '#8c9fae'];   // tons clairs de perspective aerienne (jour) ; la nuit les assombrit
  for (let i = 0; i < 230; i++) {
    const a = rr() * 6.283, rad = 120 + rr() * 110, x = Math.cos(a) * rad * 1.15 - 10, z = Math.sin(a) * rad - 20;
    if (x > -150 && x < 110 && z > -60 && z < 30) continue;
    const w = 8 + rr() * 16, h = 24 + rr() * 85, d = 8 + rr() * 14;
    sky.box(w, h, d, FARC[Math.floor(rr() * FARC.length)], x, h / 2, z, { r: 0 });
    if (rr() < 0.3) sky.box(w * 0.55, 6 + rr() * 10, d * 0.55, FARC[Math.floor(rr() * FARC.length)], x, h + 4, z, { r: 0 });   // gradins / tours en escalier
    for (let j = 0; j < 4; j++) { const wy = 6 + rr() * (h - 8), ox = (rr() - 0.5) * (w - 2), oz = (rr() - 0.5) * (d - 2); sg.box(1.3, 1.3, 1.3, rr() < 0.6 ? '#ffd9a0' : '#bfe0ff', x + ox, wy, z + oz, { r: 0 }); }
  }
  const farMesh = sky.build(windowGrid(stdMat({ roughness: 1 }), 0), false); farMesh.castShadow = false; group.add(farMesh);
  const farLights = sg.build(glowMat({ transparent: true, opacity: 0, fog: true }), false); group.add(farLights);

  // ---- fenetres instanciees ----
  const slots = ctx.winSlots, winMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const wins = makeInstanced(new THREE.BoxGeometry(1, 1, 0.14), winMat, slots.length, false); wins.castShadow = false; wins.receiveShadow = false;
  slots.forEach((s, i) => setInst(wins, i, s.x, s.y, s.z, 0, s.w, s.h, 1)); wins.count = slots.length; wins.instanceMatrix.needsUpdate = true;
  wins.setColorAt(0, tc.set('#fff')); group.add(wins);
  let winKey = '';
  const LITW = ['#ffd49a', '#ffe2b0', '#cfe6ff', '#ffc27a', '#ffeccc', '#b9d8ff'];
  function setWindows(time, city) {
    const key = time + city; if (key === winKey) return; winKey = key;
    const pLit = { day: 0.12, dusk: 0.5, night: 0.62 }[time] * (city === 'doom' ? 0.3 : city === 'chaos' ? 0.6 : 1);
    const dark = { day: '#6f879f', dusk: '#4a5273', night: '#0f1730' }[time];
    const dk = new THREE.Color(dark);
    slots.forEach((s, i) => { const h = hash(s.seed); const lit = h < pLit; if (lit) tc.set(LITW[Math.floor(hash(s.seed + 3.3) * LITW.length)]).multiplyScalar(time === 'day' ? 0.8 : 1); else { tc.copy(dk); tc.multiplyScalar(0.75 + 0.5 * hash(s.seed + 9)); } wins.setColorAt(i, tc); });
    wins.instanceColor.needsUpdate = true;
  }

  // ---- voitures instanciees ----
  const N_MAX = 40;
  const carMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 });
  const cb = makeInstanced(unitBox(0.22), carMat, N_MAX), cg = makeInstanced(unitBox(0.15), new THREE.MeshStandardMaterial({ color: '#27384f', roughness: 0.25, metalness: 0.3 }), N_MAX), cr = makeInstanced(unitBox(0.1), carMat, N_MAX);
  const cw = makeInstanced(new THREE.CylinderGeometry(0.46, 0.46, 0.4, 10).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#17171b', roughness: 0.9 }), N_MAX * 4);
  const cl = makeInstanced(new THREE.BoxGeometry(0.1, 0.22, 0.46), new THREE.MeshBasicMaterial({ color: '#fff' }), N_MAX * 4, false);
  const cbar = makeInstanced(new THREE.BoxGeometry(0.34, 0.16, 0.6), new THREE.MeshBasicMaterial({ color: '#fff' }), 12, false);
  group.add(cb, cg, cr, cw, cl, cbar);
  const cars = []; const rc = rng(31);
  for (let i = 0; i < 24; i++) { const side = i % 2; let x; for (let tries = 0; tries < 20; tries++) { x = -62 + rc() * 102; if (!cars.some((c) => c.kind === 'parked' && c.side === side && Math.abs(c.x - x) < 6.2)) break; } cars.push({ kind: 'parked', side, x, z: side ? -17.6 : -8.4, yaw: side ? Math.PI : 0, col: CCOL[Math.floor(rc() * 10)], jit: (rc() - 0.5) * 0.06 }); }
  // 09/12 : voitures garees jamais l'une dans l'autre (avant, deux paires se chevauchaient : le tirage au sort echouait 20 fois).
  // Espacement minimal de 5,8 m par cote de rue, sans depasser x = 43 (epave devant la banque).
  for (const side of [0, 1]) { const P = cars.filter((c) => c.kind === 'parked' && c.side === side).sort((a, b) => a.x - b.x);
    for (let i = 1; i < P.length; i++) if (P[i].x - P[i - 1].x < 5.8) P[i].x = P[i - 1].x + 5.8;
    if (P.length && P[P.length - 1].x > 43) { P[P.length - 1].x = 43; for (let i = P.length - 2; i >= 0; i--) if (P[i + 1].x - P[i].x < 5.8) P[i].x = P[i + 1].x - 5.8; } }
  for (let i = 0; i < 8; i++) cars.push({ kind: 'mover', lane: i % 2, x0: -90 + rc() * 140, v: 7 + rc() * 5, col: CCOL[Math.floor(rc() * 10)], jam: JAM[i] });
  // 09/12 : sur une voie, toutes les voitures roulent a la meme vitesse avec au moins 9 m d'ecart : aucune ne double a travers l'autre
  for (const ln of [0, 1]) { const M = cars.filter((c) => c.kind === 'mover' && c.lane === ln).sort((a, b) => a.x0 - b.x0); if (!M.length) continue;
    const v = M.reduce((k, c) => k + c.v, 0) / M.length; for (const c of M) c.v = v;
    for (let i = 1; i < M.length; i++) if (M[i].x0 - M[i - 1].x0 < 9) M[i].x0 = M[i - 1].x0 + 9; }
  cars.push({ kind: 'police', id: 'A', pos: { x: -9.5, z: -10.2, yaw: 0.45 } }, { kind: 'police', id: 'B', pos: { x: 12, z: -12.8, yaw: Math.PI + 0.4 } }, { kind: 'police', id: 'S' });
  cars.push({ kind: 'victim', x: 49.2, z: -8.9, yaw: 0.25, col: '#e9e9ee' });   // garee devant la banque : ecrasee par les debris de l'helicoptere
  // trajets des voitures qui roulent : tout droit puis virage a gauche dans la rue transversale (aucune ne rentre dans la banque)
  const lane = (pts) => { const P = []; for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)); for (let k = 0; k < n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } P.push(pts[pts.length - 1]);
    const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return { P, L, len: L[L.length - 1] }; };
  const arc = (cx, cz, r, a0, a1) => { const o = []; for (let k = 0; k <= 8; k++) { const a = a0 + (a1 - a0) * k / 8; o.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); } return o; };
  const LANES = [
    lane([[-110, -11.7], [44, -11.7], ...arc(44, -15.2, 3.5, Math.PI / 2, 0), [47.5, -75]]),
    lane([[49.6, -75], ...arc(46.1, -17.8, 3.5, 0, Math.PI / 2), [-110, -14.3]]),
  ];
  const lanePose = (ln, s) => { s = ((s % ln.len) + ln.len) % ln.len; let i = 1; while (i < ln.L.length - 1 && ln.L[i] < s) i++; const a = ln.P[i - 1], b = ln.P[i], k = (s - ln.L[i - 1]) / Math.max(1e-6, ln.L[i] - ln.L[i - 1]);
    const j = Math.min(ln.P.length - 1, i + 4), h = Math.max(0, i - 5); return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, yaw: Math.atan2(-(ln.P[j][1] - ln.P[h][1]), ln.P[j][0] - ln.P[h][0]) }; };
  const carRects = ctx.carRects = [];
  const col = new THREE.Color(), cm2 = new THREE.Color(); const police = { A: V(0, 1.6, 0), B: V(0, 1.6, 0), S: V(0, 1.6, 0), activeA: false, activeB: false, activeS: false };
  const SIREN_SPAN = 90, SIREN_V = 17;
  let timeKey = 'day';
  function updateCars(t, state) {
    const city = state.city, time = state.time || 'day'; timeKey = time;
    const lightsOn = time !== 'day' || city === 'doom';
    let nb = 0, nw = 0, nl = 0, nbar = 0; carRects.length = 0;
    // circulation sans chevauchement (09/12) : chaque voiture est d'abord posee dans Q, puis les voitures qui se touchent
    // sont ecartees (deux cercles par voiture), la moins prioritaire bouge (roulante < garee < police/epave), puis on dessine.
    const Q = []; const put = (...a) => Q.push(a);
    const draw = (x, z, yaw, c, isPolice, flashPhase, crush = 0) => {
      // rotation autour de y : x' = x cos + z sin ; z' = -x sin + z cos
      const P = (lx, lz) => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
      carRects.push({ x, z, yaw, hx: 2.6, hz: 1.25 });
      const cy = 1 - 0.55 * crush;   // toit enfonce
      let p = P(0, 0); setInst(cb, nb, p[0], 0.75 - 0.1 * crush, p[1], yaw, 4.8, 0.9 * (1 - 0.2 * crush), 2.2, 0.06 * crush, 0.04 * crush); cb.setColorAt(nb, col.set(isPolice ? '#eef0f6' : crush > 0.5 ? cm2.set(c).multiplyScalar(0.45) : c));
      p = P(-0.3, 0); setInst(cg, nb, p[0], 1.2 + 0.25 * cy, p[1], yaw, 2.5, 0.62 * cy, 2.0);
      setInst(cr, nb, p[0], 1.2 + 0.62 * cy, p[1], yaw, 2.3, 0.14, 1.9, 0.1 * crush, -0.08 * crush); cr.setColorAt(nb, col.set(isPolice ? '#1b2438' : crush > 0.5 ? cm2.set(c).multiplyScalar(0.4) : c));
      nb++;
      for (const [lx, lz] of [[1.5, 1.05], [1.5, -1.05], [-1.5, 1.05], [-1.5, -1.05]]) { const w = P(lx, lz); setInst(cw, nw++, w[0], 0.46, w[1], yaw); }
      for (const [lx, lz, head] of [[2.42, 0.75, 1], [2.42, -0.75, 1], [-2.42, 0.75, 0], [-2.42, -0.75, 0]]) { const w = P(lx, lz); setInst(cl, nl, w[0], 0.9, w[1], yaw); cl.setColorAt(nl, col.set(head ? (lightsOn ? '#fff4c8' : '#c9c9c0') : (lightsOn ? '#ff3a3a' : '#7a1c1c'))); nl++; }
      if (isPolice) { for (const [lz, k] of [[0.45, 0], [-0.45, 1]]) { const w = P(-0.3, lz); setInst(cbar, nbar, w[0], 2.02, w[1], yaw); cbar.setColorAt(nbar, col.set(((Math.floor(flashPhase * 6) + k) % 2) ? '#2a6bff' : '#ff2a2a')); nbar++; } }
    };
    const evS = ev(state, 'siren', t); const flash = t;
    for (const c of cars) {
      if (c.kind === 'parked') { const burn = city === 'doom' || city === 'chaos'; put(c.x + (burn ? c.jit * 20 : 0), c.z, c.yaw + c.jit + (city === 'chaos' || city === 'doom' ? c.jit * 5 : 0), c.col, false); }
      else if (c.kind === 'mover') {
        if (city === 'chaos' || city === 'doom' || city === 'smoke') put(c.jam.x, c.jam.z, c.jam.yaw, c.col, false);   // 09/12 : des que la police est la (smoke), la circulation est bloquee : plus de voitures qui la traversent
        else { const ln = LANES[c.lane], q = lanePose(ln, c.x0 + 110 + c.v * (city === 'smoke' ? 1.7 : 1) * t); put(q.x, q.z, q.yaw, c.col, false); }
      } else if (c.kind === 'victim') {
        const eh = ev(state, 'heli', t), tImp = eh ? (eh.at ?? eh.t0 + 4) : null;
        put(c.x, c.z, c.yaw, c.col, false, 0, tImp !== null && t > tImp + 0.95 ? clamp((t - tImp - 0.95) / 0.12) : 0);
      } else if (c.id === 'S') {
        police.activeS = false;
        if (evS && t >= evS.t0 && t < evS.t0 + 9.2) { const x = -75 + SIREN_V * (t - evS.t0); put(x, -11.7, 0, '', true, flash); police.S.set(x, 2.4, -11.7); police.activeS = true; }
      } else {
        const on = city !== 'calm'; const key = c.id === 'A' ? 'activeA' : 'activeB'; police[key] = on;
        if (on) { put(c.pos.x, c.pos.z, c.pos.yaw, '', true, flash + (c.id === 'B' ? 0.5 : 0)); police[c.id].set(c.pos.x, 2.4, c.pos.z); }
      }
    }
    const prio = (a) => (a[4] || a[6] ? 2 : 1);
    // test exact (rectangles orientes, meme test que le controle de public/cine.js) : on pousse par pas de 0,3 m jusqu'a ce que plus rien ne se touche
    const cor = (a) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, w]) => [a[0] + u * 2.65 * Math.cos(a[2]) + w * 1.3 * Math.sin(a[2]), a[1] - u * 2.65 * Math.sin(a[2]) + w * 1.3 * Math.cos(a[2])]);
    const touch = (A, B) => { const ca = cor(A), cb = cor(B); for (const P of [ca, cb]) for (let k = 0; k < 4; k++) { const [x1, z1] = P[k], [x2, z2] = P[(k + 1) % 4], nx = z1 - z2, nz = x2 - x1;
      const pa = ca.map(([x, z]) => x * nx + z * nz), pb = cb.map(([x, z]) => x * nx + z * nz); if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false; } return true; };
    for (let it = 0; it < 60; it++) { let moved = false;
      for (let i = 0; i < Q.length; i++) for (let j = i + 1; j < Q.length; j++) {
        const A = Q[i], B = Q[j]; if (Math.abs(A[0] - B[0]) > 6.5 || Math.abs(A[1] - B[1]) > 6.5 || !touch(A, B)) continue;
        let dx = B[0] - A[0], dz = B[1] - A[1], d = Math.hypot(dx, dz); if (d < 1e-3) { dx = Math.cos(A[2]); dz = -Math.sin(A[2]); d = 1; }
        const M = prio(B) <= prio(A) ? B : A, sg = M === B ? 1 : -1; M[0] += (dx / d) * 0.3 * sg; M[1] += (dz / d) * 0.3 * sg; moved = true; }
      if (!moved) break; }
    for (const a of Q) draw(...a);
    cb.count = cr.count = cg.count = nb; cw.count = nw; cl.count = nl; cbar.count = nbar;
    for (const m of [cb, cg, cr, cw, cl, cbar]) m.instanceMatrix.needsUpdate = true;
    for (const m of [cb, cr, cl, cbar]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  const mergedStatic = C;   // le fusionneur est construit par world.js
  function update(t, state) {
    const time = state.time || 'day', city = state.city || 'calm';
    setWindows(time, city);
    WINU.uLit.value = { day: 0.12, dusk: 0.5, night: 0.62 }[time] * (city === 'doom' ? 0.3 : 1); WINU.uGlow.value = time === 'day' ? 0 : time === 'dusk' ? 0.5 : 1.1;
    WINU.uDark.value.set({ day: '#6f879f', dusk: '#4a5273', night: '#0f1730' }[time]);
    bulbs.material.color.set(time === 'day' ? '#cfcfc4' : '#ffe3a0');
    farLights.material.opacity = time === 'day' ? 0 : time === 'dusk' ? 0.5 : 1;
    // feux de circulation
    for (let i = 0; i < 4; i++) {
      const ph = Math.floor(state.t0 || 0);
      let on; if (city === 'calm') { const p = (t + i % 2 * 6) % 24; on = p < 12 ? 2 : p < 15 ? 1 : 0; } else if (city === 'smoke') on = Math.floor(t * 1.2) % 2 ? 1 : -1; else on = city === 'chaos' && Math.floor(t * 2 + i) % 3 === 0 ? -1 : 0;
      for (let j = 0; j < 3; j++) { const lit = on === (j === 0 ? 0 : j === 1 ? 1 : 2); tlCol(i * 3 + j, lit ? ['#ff2a2a', '#ffc22a', '#3aff7a'][j] : '#1c1c22'); }
    }
    tlM.instanceColor.needsUpdate = true;
    updateCars(t, state);
  }
  return { group, update, police, JAM, slots };
}
