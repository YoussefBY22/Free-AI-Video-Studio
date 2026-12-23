// Moteur de scene : tout est une fonction pure du temps t (rendu image par image reproductible).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { drawMotion, motionBackdrop } from '/motion.js';   // scenes 2D des autres styles, dessinees sur un canvas (plans "screen" et "monitor")
import { drawStick, stickBackdrop, drawStickman, setHideMain } from '/stick.js';
import { makeApartment, APT, COLLAPSE } from '/apartment.js';   // decor apartment (fenetre sur la ville, porte, camera REC)

const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function box(w, h, d, color, r = 0.06, extra = {}) {
  const rad = Math.min(r, w * 0.49, h * 0.49, d * 0.49);
  const m = new THREE.Mesh(
    new RoundedBoxGeometry(w, h, d, 4, rad),
    new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...extra }),
  );
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
const at = (m, x, y, z) => { m.position.set(x, y, z); return m; };
const flat = (color) => ({ roughness: 1, emissive: color, emissiveIntensity: 0.0 });

// ---------- Expressions ----------
// bl / br : sourcil gauche / droit [decalage vertical, rotation] ; eye : ouverture ; mw / mh : bouche
export const EMO = {
  neutral:   { bl: [0, 0],        br: [0, 0],        eye: 1,    mw: 0.30, mh: 0.045, mr: 0,     mx: 0,    teeth: 0, py: 0 },
  happy:     { bl: [0.04, 0.08],  br: [0.04, -0.08], eye: 1,    mw: 0.42, mh: 0.15,  mr: 0,     mx: 0,    teeth: 1, py: 0 },
  tired:     { bl: [-0.03, 0.3],  br: [-0.03, -0.3], eye: 0.42, mw: 0.30, mh: 0.04,  mr: 0.14,  mx: 0,    teeth: 0, py: -0.02 },
  surprised: { bl: [0.1, 0.05],   br: [0.1, -0.05],  eye: 1.25, mw: 0.17, mh: 0.16,  mr: 0,     mx: 0,    teeth: 0, py: 0 },
  angry:     { bl: [-0.05, -0.38], br: [-0.05, 0.38], eye: 0.8,  mw: 0.32, mh: 0.05,  mr: 0,     mx: 0,    teeth: 0, py: 0 },
  thinking:  { bl: [0.08, 0.1],   br: [-0.02, 0.12], eye: 0.9,  mw: 0.2,  mh: 0.04,  mr: -0.1,  mx: 0.08, teeth: 0, py: 0.03 },
  sad:       { bl: [0, 0.32],     br: [0, -0.32],    eye: 0.85, mw: 0.26, mh: 0.04,  mr: 0,     mx: 0,    teeth: 0, py: -0.03 },
};
export function mixEmo(a, b, k) {
  const o = {};
  for (const key of Object.keys(a)) {
    o[key] = Array.isArray(a[key]) ? [lerp(a[key][0], b[key][0], k), lerp(a[key][1], b[key][1], k)] : lerp(a[key], b[key], k);
  }
  return o;
}

// ---------- Poses (bras [rotX, rotZ], tete, buste) ----------
export function pose(g, t) {
  const p = { aL: [0, -0.06], aR: [0, 0.06], hx: 0, hz: 0, bx: 0, by: 0.012 * Math.sin(t * 1.7) };
  switch (g) {
    case 'talk':
      p.aR = [-0.45 - 0.18 * Math.sin(t * 5.2), 0.28 + 0.06 * Math.sin(t * 3.1)];
      p.aL = [-0.12, -0.1];
      break;
    case 'typing':
      p.aL = [-1.27 + 0.05 * Math.sin(t * 19), 0.16];
      p.aR = [-1.27 + 0.05 * Math.sin(t * 19 + 2.1), -0.16];
      p.hx = 0.1;
      break;
    case 'nod': p.hx = 0.16 * Math.sin(t * 7.5); break;
    case 'cheer':
      p.aL = [0, -2.65 + 0.16 * Math.sin(t * 11)];
      p.aR = [0, 2.65 - 0.16 * Math.sin(t * 11)];
      p.by = 0.07 * Math.abs(Math.sin(t * 6.5));
      break;
    case 'wave': p.aR = [0, 2.45 + 0.32 * Math.sin(t * 9.5)]; break;
    case 'lean': p.bx = 0.2; p.hx = -0.08; p.aL = [-0.5, -0.1]; p.aR = [-0.5, 0.1]; break;
    case 'fall': p.aL = [0, -2.3 + 0.35 * Math.sin(t * 13)]; p.aR = [0, 2.3 - 0.35 * Math.sin(t * 13 + 1)]; p.hx = -0.3; break;
    case 'shrug': p.aL = [-0.25, -0.75]; p.aR = [-0.25, 0.75]; p.by = 0.04; p.hz = 0.1; break;
    default: break;
  }
  return p;
}
export function mixPose(a, b, k) {
  return {
    aL: [lerp(a.aL[0], b.aL[0], k), lerp(a.aL[1], b.aL[1], k)],
    aR: [lerp(a.aR[0], b.aR[0], k), lerp(a.aR[1], b.aR[1], k)],
    hx: lerp(a.hx, b.hx, k), hz: lerp(a.hz, b.hz, k), bx: lerp(a.bx, b.bx, k), by: lerp(a.by, b.by, k),
  };
}

// ---------- Personnages ----------
export function makeHuman(color, look = {}) {
  const g = new THREE.Group(); g.rotation.order = 'YXZ';   // bascule (geste fall) autour de l'axe gauche-droite du personnage
  const skin = look.skin || '#e6a97c', hair = look.hair || '#241a1c', dark = '#1c1418';
  const body = new THREE.Group(); g.add(body);
  const torso = box(0.95, 0.85, 0.6, color, 0.1); body.add(at(torso, 0, 0.83, 0));
  body.add(at(box(0.03, 0.22, 0.02, '#f4f4f4', 0.01), -0.1, 1.02, 0.31));
  body.add(at(box(0.03, 0.22, 0.02, '#f4f4f4', 0.01), 0.1, 1.02, 0.31));
  const pocket = box(0.5, 0.2, 0.03, new THREE.Color(color).multiplyScalar(0.82), 0.05); body.add(at(pocket, 0, 0.62, 0.3));
  // jambes sur pivots a la hanche (immobiles ici ; le style cine les fait marcher) : meme geometrie qu'avant
  const leg = (side) => {
    const piv = new THREE.Group(); piv.position.set(side * 0.23, 0.42, 0);
    piv.add(at(box(0.36, 0.42, 0.42, look.pants || '#272b47', 0.08), 0, -0.21, 0));
    piv.add(at(box(0.38, 0.14, 0.56, look.shoes || '#f1f1f4', 0.06), 0, -0.35, 0.08));
    g.add(piv); return piv;
  };
  const legL = leg(-1), legR = leg(1);

  const sleeves = [];
  const arm = (side) => {
    const piv = new THREE.Group();
    piv.position.set(side * 0.585, 1.17, 0);
    const sl = box(0.23, 0.6, 0.25, color, 0.08); sleeves.push(sl);
    piv.add(at(sl, 0, -0.24, 0));
    piv.add(at(box(0.21, 0.18, 0.23, skin, 0.07), 0, -0.6, 0));
    body.add(piv);
    return piv;
  };
  const armL = arm(-1), armR = arm(1);

  // casque autour du cou
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 10, 28, Math.PI * 1.25), new THREE.MeshStandardMaterial({ color: dark, roughness: 0.6 }));
  band.rotation.set(Math.PI / 2, 0, Math.PI * 0.875 + Math.PI / 2);
  band.position.set(0, 1.27, -0.02); band.castShadow = true;
  if (look.headphones !== false) {
    body.add(band);
    body.add(at(box(0.16, 0.24, 0.24, dark, 0.07), -0.34, 1.24, 0.2));
    body.add(at(box(0.16, 0.24, 0.24, dark, 0.07), 0.34, 1.24, 0.2));
  }

  const head = new THREE.Group(); head.position.set(0, 1.74, 0); body.add(head);
  head.add(box(1.0, 0.94, 0.9, skin, 0.14));
  const r = rng(7);
  head.add(at(box(1.06, 0.26, 0.96, hair, 0.1), 0, 0.42, 0));
  head.add(at(box(1.06, 0.6, 0.2, hair, 0.08), 0, 0.18, -0.4));
  if (!look.beanie) for (let i = 0; i < 4; i++) {   // meches en pointes (cachees sous un bonnet)
    const b = at(box(0.3, 0.2, 0.34, hair, 0.06), -0.39 + i * 0.26, 0.56 + r() * 0.05, 0.22 + r() * 0.1);
    b.rotation.set(-0.35 + r() * 0.3, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5);
    head.add(b);
  }
  if (!look.beanie) for (let i = 0; i < 3; i++) {
    const b = at(box(0.32, 0.18, 0.36, hair, 0.06), -0.3 + i * 0.3, 0.58, -0.15);
    b.rotation.set(0.2, (r() - 0.5) * 0.4, (r() - 0.5) * 0.4);
    head.add(b);
  }
  head.add(at(box(0.1, 0.1, 0.08, new THREE.Color(skin).multiplyScalar(0.9), 0.04), 0, -0.06, 0.47));
  if (look.beard) head.add(at(box(1.02, 0.24, 0.9, hair, 0.1), 0, -0.37, 0));
  if (look.glasses) {
    for (const side of [-1, 1]) head.add(at(box(0.28, 0.33, 0.02, '#15161c', 0.08, { roughness: 0.4 }), side * 0.225, 0.06, 0.449));
    head.add(at(box(0.2, 0.045, 0.02, '#15161c', 0.02), 0, 0.1, 0.449));
  }

  const zomb = !!look.zombie;
  const eye = (side) => {
    const e = new THREE.Group(); e.position.set(side * 0.225, 0.06, 0.455);
    if (zomb) head.add(at(box(0.27, 0.08, 0.02, '#4d6a52', 0.03), side * 0.225, -0.09, 0.452));   // cernes
    e.add(box(0.19, 0.24, 0.03, zomb ? '#dfe8b0' : '#ffffff', 0.07, { roughness: 0.4 }));
    const pup = at(box(0.1, 0.14, 0.03, '#17121a', 0.045, { roughness: 0.3 }), 0, -0.01, 0.012);
    pup.add(at(box(0.03, 0.03, 0.01, '#ffffff', 0.01, flat('#fff')), 0.022, 0.035, 0.016));
    e.add(pup); e.userData.pup = pup;
    head.add(e);
    return e;
  };
  const eyeL = eye(-1), eyeR = eye(1);
  const brow = (side) => { const b = at(box(0.26, 0.065, 0.05, hair, 0.03), side * 0.225, 0.3, 0.465); head.add(b); return b; };
  const browL = brow(-1), browR = brow(1);

  const mouth = new THREE.Group(); mouth.position.set(0, -0.26, 0.455); head.add(mouth);
  const lips = box(1, 1, 0.03, '#2a1318', 0.3, { roughness: 0.5 }); mouth.add(lips);
  const teeth = at(box(0.82, 0.3, 0.02, zomb ? '#cfcc94' : '#ffffff', 0.08, { roughness: 0.4 }), 0, 0.28, 0.012); mouth.add(teeth);

  // options de look : casque, casquette, sac, cicatrice, bandana, robe de chambre
  const hex = (v, d) => (typeof v === 'string' && v[0] === '#' ? v : d);
  if (look.cap) { const cc = hex(look.cap, '#d8433a'); head.add(at(box(1.08, 0.24, 0.98, cc, 0.08), 0, 0.55, 0)); const br = at(box(0.9, 0.05, 0.5, cc, 0.02), 0, 0.46, 0.62); br.rotation.x = 0.12; head.add(br); }
  // bonnet en laine (bord retourne + pompon), macarons de cheveux sur les cotes, cils, grains de beaute (Wren, LAST BLOCK)
  if (look.beanie) { const bc = hex(look.beanie, '#8a8f99'), dk = new THREE.Color(bc).multiplyScalar(0.82);
    head.add(at(box(1.12, 0.4, 1.02, bc, 0.16), 0, 0.6, -0.01)); head.add(at(box(1.15, 0.16, 1.05, dk, 0.07), 0, 0.42, 0));
    head.add(at(box(0.26, 0.24, 0.26, dk, 0.12), 0, 0.86, -0.02)); }
  if (look.buns) for (const side of [-1, 1]) { head.add(at(box(0.36, 0.38, 0.36, hair, 0.16), side * 0.6, 0.3, -0.18)); head.add(at(box(0.14, 0.12, 0.2, hair, 0.05), side * 0.5, 0.22, -0.12)); }
  if (look.lashes) for (const side of [-1, 1]) { const l = at(box(0.09, 0.04, 0.03, '#15101a', 0.015), side * 0.32, 0.19, 0.468); l.rotation.z = side * 0.45; head.add(l); }
  if (look.moles) for (const [x, y] of [[0.3, -0.15], [0.36, -0.22]]) head.add(at(box(0.035, 0.035, 0.02, '#4a2a22', 0.015), x, y, 0.452));
  if (look.scar) { const sc = at(box(0.05, 0.3, 0.02, '#b53a3a', 0.015), 0.36, -0.02, 0.452); sc.rotation.z = 0.55; head.add(sc); head.add(at(box(0.16, 0.03, 0.02, '#b53a3a', 0.01), 0.35, -0.02, 0.453)); }
  if (look.bandana) body.add(at(box(0.98, 0.2, 0.74, hex(look.bandana, '#c0392b'), 0.06), 0, 1.3, 0));
  if (look.backpack) { body.add(at(box(0.72, 0.8, 0.3, hex(look.backpack, '#3f6f4f'), 0.09), 0, 0.85, -0.45)); body.add(at(box(0.08, 0.7, 0.04, '#2a3d30', 0.02), -0.28, 0.9, 0.31)); body.add(at(box(0.08, 0.7, 0.04, '#2a3d30', 0.02), 0.28, 0.9, 0.31)); }
  // robe de chambre : s'arrete au-dessus des genoux pour laisser voir les jambes et les chaussons
  if (look.robe) { g.add(at(box(1.04, 0.36, 0.7, new THREE.Color(color).multiplyScalar(0.9), 0.1), 0, 0.56, 0)); body.add(at(box(0.98, 0.1, 0.64, '#e8d9f0', 0.04), 0, 0.5, 0)); }
  // tenue "gear" : sweat rouge, casque de velo orange, batte, camera en main (activee par setGear)
  const helmet = new THREE.Group(); head.add(helmet);
  helmet.add(at(box(1.1, 0.42, 1.04, '#f08a24', 0.16), 0, 0.6, 0)); helmet.add(at(box(0.16, 0.44, 0.8, '#ffe6c4', 0.05), 0, 0.64, 0)); helmet.add(at(box(0.9, 0.06, 0.3, '#c8651a', 0.02), 0, 0.42, 0.5));
  for (const sd of [-1, 1]) { helmet.add(at(box(0.04, 0.34, 0.04, '#222', 0.01), sd * 0.45, 0.2, 0.2)); helmet.add(at(box(0.04, 0.34, 0.04, '#222', 0.01), sd * 0.45, 0.2, -0.12)); }
  helmet.visible = !!look.helmet;
  // batte tenue par la poignee dans la main : elle part de la main vers l'exterieur (jamais a travers le bras ou le corps)
  const bat = new THREE.Group(); armR.add(bat); bat.position.set(0, -0.64, 0.02); bat.rotation.x = -0.3;
  bat.add(at(box(0.11, 0.5, 0.11, '#c28a52', 0.05), 0, -0.2, 0)); bat.add(at(box(0.2, 0.7, 0.2, '#d29a5c', 0.09), 0, -0.75, 0)); bat.add(at(box(0.14, 0.08, 0.14, '#2a2a2a', 0.04), 0, 0.08, 0));
  bat.visible = false;
  const heldCam = new THREE.Group(); armL.add(heldCam); heldCam.position.set(0, -0.62, 0.18); heldCam.visible = false;
  heldCam.add(at(box(0.32, 0.24, 0.28, '#2b2d38', 0.05), 0, 0, 0)); heldCam.add(at(box(0.17, 0.17, 0.12, '#14151c', 0.06, { roughness: 0.3 }), 0, 0, 0.19));
  const heldLedMat = new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff0000', emissiveIntensity: 2.4, roughness: 0.3 });
  heldCam.add(at(new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.07, 0.03, 2, 0.025), heldLedMat), 0.11, 0.1, 0.15));
  const homeColor = new THREE.Color(color), gearColor = new THREE.Color(look.gearhoodie || '#d8433a');
  const setGear = (on) => {
    const col = on ? gearColor : homeColor;
    torso.material.color.copy(col); for (const sl of sleeves) sl.material.color.copy(col); pocket.material.color.copy(col).multiplyScalar(0.82);
    helmet.visible = on || !!look.helmet; bat.visible = on; heldCam.visible = on;
  };

  return { type: 'human', group: g, body, head, armL, armR, legL, legR, torso, sleeves, helmet, bat, eyeL, eyeR, browL, browR, mouth, teeth, headY: 1.74, setGear, heldCam, heldLedMat, zombie: zomb };
}

function makeBuddy(color) {
  const g = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 0.6; g.add(body);
  body.add(box(1.1, 0.76, 0.62, color, 0.1));
  const dk = '#1d1516';
  const eye = (side) => { const e = at(box(0.13, 0.19, 0.03, dk, 0.05, { roughness: 0.3 }), side * 0.26, 0.09, 0.315); body.add(e); return e; };
  const eyeL = eye(-1), eyeR = eye(1);
  const mouth = new THREE.Group(); mouth.position.set(0, -0.14, 0.315); body.add(mouth);
  mouth.add(box(1, 1, 0.03, dk, 0.3, { roughness: 0.5 }));
  const arm = (side) => {
    const piv = new THREE.Group(); piv.position.set(side * 0.57, 0.0, 0);
    piv.add(at(box(0.15, 0.32, 0.16, color, 0.05), side * 0.06, -0.12, 0));
    body.add(piv); return piv;
  };
  const armL = arm(-1), armR = arm(1);
  for (const [x, z] of [[-0.33, 0.16], [0.33, 0.16], [-0.33, -0.16], [0.33, -0.16]]) g.add(at(box(0.14, 0.26, 0.14, new THREE.Color(color).multiplyScalar(0.9), 0.05), x, 0.13, z));
  return { type: 'buddy', group: g, body, head: body, armL, armR, eyeL, eyeR, mouth, headY: 0.6 };
}

// ---------- Decors ----------
function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function posterTexture(c1, c2, word) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 512;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, c2); gr.addColorStop(1, c1);
  x.fillStyle = gr; x.fillRect(0, 0, 384, 512);
  x.fillStyle = 'rgba(255,236,170,0.95)'; x.beginPath(); x.arc(192, 300, 110, 0, Math.PI * 2); x.fill();
  x.fillStyle = 'rgba(0,0,0,0.28)'; for (let i = 0; i < 5; i++) x.fillRect(60, 300 + i * 26, 264, 9);
  x.fillStyle = '#fff'; x.font = '900 64px Segoe UI, Arial'; x.textAlign = 'center'; x.fillText(word, 192, 110);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const DECOR = {
  'office-night': { bg: '#0b0a22', wall: '#1d1946', floor: '#191536', desk: '#3d2c50', hemi: ['#7f8cff', '#2a1a4a', 1.25], key: ['#e6e9ff', 2.4], rim: ['#ff48d0', 26], fill: ['#3d73ff', 16], poster: ['#ff3fa4', '#5a2bff', 'DREAM'], screen: 0.7, dots: ['#8fa8ff', '#ff8ae6', '#ffffff'], office: true },
  'office-day':   { bg: '#cfe6f7', wall: '#efe7da', floor: '#d1ab80', desk: '#8c5b3c', hemi: ['#ffffff', '#c9a57a', 1.5], key: ['#fff1d6', 2.6], rim: ['#ffd9a0', 6], fill: ['#bfe0ff', 6], poster: ['#ffb347', '#ff6b6b', 'BUILD'], screen: 0.3, dots: null, office: true },
  'apartment':    { bg: '#d8cdbd', office: false, apt: true },
  'studio':       { bg: '#0d1445', wall: '#131c5c', floor: '#101750', desk: null, hemi: ['#7f95ff', '#0a0d30', 1.0], key: ['#ffffff', 2.0], rim: ['#56a8ff', 22], fill: ['#8a5bff', 14], poster: null, screen: 0, dots: ['#7fb0ff', '#ff9ad5', '#ffe08a', '#ffffff'], office: false },
};

function makeDecor(name, dotTex, screenTex) {
  if (name === 'apartment') return makeApartment(dotTex);
  const d = DECOR[name];
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: d.floor, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 16), new THREE.MeshStandardMaterial({ color: d.wall, roughness: 1 }));
  wall.position.set(0, 8, d.office ? -2.6 : -7); wall.receiveShadow = true; g.add(wall);

  g.add(new THREE.HemisphereLight(d.hemi[0], d.hemi[1], d.hemi[2]));
  const key = new THREE.DirectionalLight(d.key[0], d.key[1]);
  key.position.set(3.2, 6, 5.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 6, bottom: -2, near: 0.5, far: 20 });
  g.add(key);
  const rim = new THREE.PointLight(d.rim[0], d.rim[1], 14); rim.position.set(-2.6, 3.0, -1.4); g.add(rim);
  const fill = new THREE.PointLight(d.fill[0], d.fill[1], 14); fill.position.set(3.0, 2.2, 1.5); g.add(fill);

  const props = new THREE.Group(); g.add(props);   // bureau et ordinateur : tournes d'un demi-tour dans les plans monitor (l'ecran regarde la camera)
  let screen = null;
  if (d.office) {
    props.add(at(box(3.6, 0.1, 1.3, d.desk, 0.04), 0, 0.92, 0.8));
    for (const x of [-1.65, 1.65]) props.add(at(box(0.12, 0.9, 1.1, d.desk, 0.03), x, 0.45, 0.8));
    // ordinateur portable (le dos de l'ecran fait face a la camera)
    props.add(at(box(0.78, 0.04, 0.5, '#c8ccd8', 0.02, { roughness: 0.4, metalness: 0.3 }), 0, 0.99, 0.72));
    const lid = new THREE.Group(); lid.position.set(0, 1.0, 0.96); lid.rotation.x = 0.22;
    lid.add(at(box(0.78, 0.44, 0.03, '#d5d8e2', 0.02, { roughness: 0.4, metalness: 0.3 }), 0, 0.22, 0));
    lid.add(at(box(0.12, 0.12, 0.01, '#ffffff', 0.03, { emissive: '#ffffff', emissiveIntensity: 0.6 }), 0, 0.24, 0.02));
    if (screenTex) { screen = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.4), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false })); screen.rotation.y = Math.PI; screen.position.set(0, 0.22, -0.0165); lid.add(screen); }
    props.add(lid);
    if (d.screen) { const s = new THREE.PointLight('#a9c6ff', d.screen, 4); s.position.set(0, 1.3, 0.2); g.add(s); }
    props.add(at(box(0.3, 0.42, 0.3, '#ef8b4f', 0.06), 1.3, 1.18, 0.6)); // tasse / objet au premier plan
    props.add(at(box(0.5, 0.06, 0.36, '#3d8f86', 0.02), -1.25, 1.0, 1.05));
    // affiche lumineuse
    const p = d.poster;
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.0), new THREE.MeshBasicMaterial({ map: posterTexture(p[0], p[1], p[2]) }));
    poster.position.set(1.05, 2.7, -2.55); g.add(poster);
    g.add(at(box(1.62, 2.12, 0.06, '#15122a', 0.03), 1.05, 2.7, -2.59));
    const pl = new THREE.PointLight(p[0], name === 'office-night' ? 10 : 0, 8); pl.position.set(1.05, 2.6, -1.8); g.add(pl);
    // etagere
    g.add(at(box(1.3, 0.08, 0.4, d.desk, 0.03), -1.7, 2.3, -2.35));
    g.add(at(box(0.36, 0.36, 0.3, '#ff6a5c', 0.05, { emissive: '#ff3b2f', emissiveIntensity: name === 'office-night' ? 0.7 : 0 }), -1.95, 2.52, -2.35));
    g.add(at(box(0.2, 0.5, 0.24, '#5b7cff', 0.04), -1.45, 2.59, -2.35));
  }

  const dots = [];
  if (d.dots) {
    const r = rng(name.length * 97 + 3);
    for (let i = 0; i < 46; i++) {
      const mat = new THREE.SpriteMaterial({ map: dotTex, color: d.dots[i % d.dots.length], transparent: true, opacity: 0.12 + r() * 0.4, depthWrite: false, blending: THREE.AdditiveBlending });
      const s = new THREE.Sprite(mat);
      const sc = 0.06 + r() * r() * 0.5; s.scale.set(sc, sc, sc);
      const base = new THREE.Vector3((r() - 0.5) * 7, 0.4 + r() * 4.2, d.office ? -2.3 + r() * 3.6 : -5 + r() * 5.5);
      dots.push({ s, base, ph: r() * 6.28, sp: 0.2 + r() * 0.4 });
      g.add(s);
    }
  }
  return { group: g, dots, def: d, props, screen, hidden: false };
}

// ---------- Scene ----------
export function createStage(canvas, sb) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 9 / 16, 0.1, 80);

  // ---- melange des styles : scene 2D derriere le personnage ("screen"), sur l'ecran du PC ("monitor"), silhouette qui sort ("jumpout")
  const isMon = (s) => !!(s.screen && s.screen.mode === 'monitor'), isBack = (s) => !!(s.screen && s.screen.mode === 'back');
  const effDecor = (s) => (isMon(s) && !DECOR[s.decor].office ? 'office-night' : s.decor);   // pas de PC dans le decor studio : bureau de nuit
  const ACC = ['#ffd83d', '#5df2a0', '#7fb0ff', '#ff7ab6', '#ff9f43'];
  const W2 = 1080, H2 = 1920;
  let CW = 1080, CH = 1920;
  const mkLayer = () => { const c = document.createElement('canvas'); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none;pointer-events:none'; return c; };
  const back = sb.shots.some(isBack) ? mkLayer() : null, front = sb.shots.some((s) => s.jumpout) ? mkLayer() : null;
  if (back) canvas.parentNode.insertBefore(back, canvas);
  if (front) canvas.parentNode.insertBefore(front, canvas.nextSibling);
  const backCtx = back && back.getContext('2d'), frontCtx = front && front.getContext('2d');
  const screenCv = document.createElement('canvas'); screenCv.width = 1280; screenCv.height = 720;
  const screenCtx = screenCv.getContext('2d');
  const screenTex = sb.shots.some(isMon) ? new THREE.CanvasTexture(screenCv) : null;
  if (screenTex) screenTex.colorSpace = THREE.SRGBColorSpace;
  const BACK_LIFT = { bars: 210 };
  function drawLayer(c2, spec, lt, dur, t, idx) {
    if (spec.engine === 'stick') { stickBackdrop(c2); drawStick(c2, spec.scene, spec.arg, lt, dur); }
    else {
      const A = ACC[idx % ACC.length]; motionBackdrop(c2, t, A);
      const lift = spec.mode === 'back' ? BACK_LIFT[spec.scene] || 0 : 0;   // plan screen : cartes dont les libelles seraient caches par la tete de MAX, montees dans l'image
      if (lift) { c2.save(); c2.translate(0, -lift); }
      drawMotion(c2, spec.scene, spec.arg, lt, dur, A);
      if (lift) c2.restore();
    }
  }

  const pxCv = document.createElement('canvas'), pxCtx = pxCv.getContext('2d'), smCv = document.createElement('canvas'), smCtx = smCv.getContext('2d', { willReadFrequently: true });
  // moments d'un plan jumpout : "out" = il quitte l'ecran, "hit" = il atteint MAX (debut de la replique fall). Le pipeline les fournit (shot.jt), sinon calcul identique.
  const jumpTimes = (s, i) => {
    if (s.jt) return s.jt;
    const fl = sb.lines.find((l) => l.shot === i && l.gesture === 'fall'), hit = fl ? fl.start : s.start + 0.6 * (s.end - s.start);
    return { out: Math.max(s.start + 0.2, hit - 1.15), hit };
  };
  // effet "pixelate" : l'image de src est decoupee en gros carres qui s'effacent et derivent (p de 0 a 1)
  function pixelate(src, dst, p) {
    const b = Math.max(4, Math.round(lerp(8, 40, p) * CH / 1920)), w = Math.ceil(CW / b), h = Math.ceil(CH / b);
    if (smCv.width !== w || smCv.height !== h) { smCv.width = w; smCv.height = h; }
    smCtx.clearRect(0, 0, w, h); smCtx.drawImage(src, 0, 0, w, h);
    const d = smCtx.getImageData(0, 0, w, h).data;
    dst.setTransform(1, 0, 0, 1, 0, 0); dst.clearRect(0, 0, CW, CH);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 4, a = d[k + 3]; if (a < 50) continue;
      const th = ((Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1 + 1) % 1, life = clamp((p - th * 0.55) / 0.45);
      if (life >= 1) continue;
      dst.fillStyle = `rgba(${d[k]},${d[k + 1]},${d[k + 2]},${1 - life})`;
      dst.fillRect(i * b + (th - 0.5) * life * 50 * CH / 1920, j * b - life * life * 90 * CH / 1920, b, b);
    }
  }
  // effet "crack" : l'ecran du PC se fissure a partir du centre (ctx en pixels de la texture 1280x720), dt = secondes depuis l'impact
  function drawCrack(c, dt) {
    const k = clamp(dt / 0.22), r = rng(21), cx = 640, cy = 360;
    if (dt < 0.1) { c.fillStyle = `rgba(255,255,255,${0.75 * (1 - dt / 0.1)})`; c.fillRect(0, 0, 1280, 720); }
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    const rays = [];
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + (r() - 0.5) * 0.35, len = 380 + r() * 520; let x = cx, y = cy, ang = a; const pts = [[x, y]];
      for (let s = 0; s < 8; s++) { const st = (len / 8) * (0.7 + r() * 0.6); ang += (r() - 0.5) * 0.5; x += Math.cos(ang) * st; y += Math.sin(ang) * st; pts.push([x, y]); }
      rays.push(pts);
    }
    c.fillStyle = 'rgba(255,255,255,.08)';   // eclats : triangles entre rayons voisins, a peine plus clairs
    for (let i = 0; i < rays.length; i += 2) { const A = rays[i], B = rays[(i + 1) % rays.length], n = Math.max(1, Math.floor((A.length - 1) * k)); c.beginPath(); c.moveTo(cx, cy); c.lineTo(A[n][0], A[n][1]); c.lineTo(B[n][0], B[n][1]); c.closePath(); c.fill(); }
    for (const [col, w] of [['rgba(0,0,0,.6)', 8], ['rgba(235,248,255,.95)', 3.5]]) {
      c.strokeStyle = col; c.lineWidth = w;
      for (const pts of rays) { const n = Math.max(1, Math.floor((pts.length - 1) * k)); c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let s = 1; s <= n; s++) c.lineTo(pts[s][0], pts[s][1]); c.stroke(); }
      for (let ring = 1; ring <= 3; ring++) {   // fissures circulaires reliant les rayons
        c.beginPath(); const nr = Math.floor(rays.length * Math.min(1, k * 1.3));
        for (let i = 0; i <= nr; i++) { const pts = rays[i % rays.length], q = pts[Math.min(pts.length - 1, ring * 2)]; if (i === 0) c.moveTo(q[0], q[1]); else c.lineTo(q[0], q[1]); } c.stroke();
      }
    }
    c.restore();
  }

  const dotTex = softDot();
  const decors = {};
  for (const name of new Set(sb.shots.map(effDecor))) { decors[name] = makeDecor(name, dotTex, screenTex); scene.add(decors[name].group); }

  // personnages
  const chars = {};
  let human = null, buddy = null, doorHuman = null;
  for (const [name, c] of Object.entries(sb.cast)) {
    if (c.type === 'human' && c.door) { doorHuman = chars[name] = makeHuman(c.color, c.look || { zombie: 1, robe: 1, glasses: 1, headphones: false }); doorHuman.group.visible = false; }
    else if (c.type === 'human') { human = chars[name] = makeHuman(c.color, c.look || {}); }
    else if (c.type === 'buddy') { buddy = chars[name] = makeBuddy(c.color); }
    else continue;
    chars[name].name = name;
    scene.add(chars[name].group);
    const mine = sb.lines.filter((l) => l.speaker === name);
    chars[name].emos = [{ t: -10, v: 'neutral' }, ...mine.map((l) => ({ t: l.start, v: l.emotion || 'neutral' }))];
    const ges = [{ t: -10, v: 'idle' }];
    for (const l of mine) {
      ges.push({ t: l.start, v: l.gesture || 'talk' });
      ges.push({ t: l.end, v: l.gesture === 'typing' ? 'typing' : l.gesture === 'fall' ? 'fall' : 'idle' });
    }
    chars[name].ges = ges;
  }
  if (human) human.group.position.set(0, 0, -0.1);

  // sous-titres : groupes de 3 mots au plus
  const chunks = [];
  for (const l of [...sb.lines, ...(sb.captions || [])]) {   // repliques, puis sous-titres libres de l'editeur
    let cur = [];
    const flush = () => { if (cur.length) { chunks.push({ words: cur, s: cur[0].s, e: cur[cur.length - 1].e, free: !l.speaker }); cur = []; } };
    for (const w of l.words || []) {
      if (!w.w) continue;
      const len = cur.reduce((n, x) => n + x.w.length + 1, 0);
      if (cur.length >= 3 || len + w.w.length > 16) flush();
      cur.push(w);
      if (/[.!?,;:]$/.test(w.w)) flush();
    }
    flush();
  }
  chunks.sort((a, b) => a.s - b.s);
  for (const kind of [false, true]) {   // chaque sorte (voix, texte libre) tient jusqu'au groupe suivant de la meme sorte
    const g = chunks.filter((c) => c.free === kind);
    for (let i = 0; i < g.length; i++) g[i].hold = Math.min(g[i].e + 0.35, g[i + 1] ? g[i + 1].s : Infinity);
  }

  const capEl = $('caption'), ovEl = $('overlays');
  let ovShot = -1, capChunk = null, ovNodes = [];

  const fmt = (v) => Math.round(v).toLocaleString('en-US');
  function buildOverlays(shot) {
    ovEl.innerHTML = ''; ovNodes = [];
    for (const o of shot.overlays || []) {
      const el = document.createElement('div');
      el.className = 'ov ov-' + o.type;
      if (o.type === 'badge' || o.type === 'title') el.textContent = o.text;
      else if (o.type === 'notif') el.innerHTML = `<div class="ic"></div><div><b>Notification</b><span></span></div>`, el.querySelector('span').textContent = o.text;
      else if (o.type === 'counter') el.innerHTML = '<span></span>';
      else if (o.type === 'chart') {
        const r = rng(shot.overlays.indexOf(o) * 31 + 11); let y = 82; const pts = [];
        for (let i = 0; i <= 14; i++) { y -= 2 + r() * 7 - (i % 4 === 2 ? 6 : 0); pts.push(`${6 + i * 6.3},${clamp(y, 8, 90)}`); }
        el.innerHTML = `<div class="lb"></div><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts.join(' ')}" pathLength="100" /></svg>`;
        el.querySelector('.lb').textContent = o.text || 'Growth';
      } else if (o.type === 'checklist') {
        for (const it of o.items) { const row = document.createElement('div'); row.className = 'row'; row.innerHTML = '<i></i><span></span>'; row.querySelector('span').textContent = it; el.appendChild(row); }
      }
      ovEl.appendChild(el); ovNodes.push({ o, el });
    }
  }
  function updateOverlays(shot, lt, dur) {
    ovNodes.forEach(({ o, el }, i) => {
      const a = ease((lt - 0.12 - i * 0.12) / 0.28);
      el.style.opacity = a;
      el.style.transform = `translateY(${(1 - a) * -3}rem) scale(${0.9 + 0.1 * a})`;
      if (o.type === 'counter') {
        const k = clamp((lt - 0.35) / Math.max(0.8, Math.min(2.6, dur - 0.9)));
        const v = lerp(o.from, o.to, 1 - Math.pow(1 - k, 3));
        el.firstChild.textContent = `${o.prefix || ''}${fmt(v)}${o.suffix ? ' ' + o.suffix : ''}`;
      } else if (o.type === 'chart') {
        el.querySelector('polyline').style.strokeDashoffset = 100 - 100 * ease((lt - 0.4) / Math.max(1, Math.min(2.2, dur - 0.6)));
      } else if (o.type === 'checklist') {
        const step = Math.max(0.5, (dur - 0.6) / (o.items.length + 0.5));
        [...el.children].forEach((row, j) => row.classList.toggle('on', o.times && o.times[j] != null ? lt + shot.start >= o.times[j] : lt > 0.5 + step * j));
      }
    });
  }

  const tmp = new THREE.Vector3(), look = new THREE.Vector3();
  function placeCast(decorName) {
    if (!buddy) return;
    if (DECOR[decorName].office) { buddy.group.position.set(-1.12, 0.97, 0.85); buddy.group.scale.setScalar(0.6); buddy.group.rotation.y = 0.28; }
    else { buddy.group.position.set(-1.15, 0, 0.5); buddy.group.scale.setScalar(0.72); buddy.group.rotation.y = 0.3; }
  }
  function headOf(c) { return c.group.localToWorld(tmp.set(0, c.headY, 0)).clone(); }
  const lp = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
  function cameraFor(shot, speaker, k, lt) {
    const target = speaker && chars[speaker] ? chars[speaker] : human || buddy;
    let pos, at;
    if (isMon(shot)) {   // derriere MAX, par-dessus son epaule ; avec zoom la camera avance jusqu'a remplir l'image avec l'ecran
      const dur = shot.end - shot.start;
      const A = shot.shot === 'wide' ? [1.6, 2.7, 6.4] : shot.shot === 'close' ? [0.55, 1.8, 2.5] : shot.jumpout ? [1.0, 2.9, 6.6] : [1.25, 2.15, 4.4];   // avec jumpout : plus haut et plus loin, pour voir MAX tomber par terre
      const kz = shot.zoom ? ease(lt / Math.max(1.2, Math.min(dur * 0.85, 3.4))) : 0.06 * k;
      pos = lp(A, [0.05, 1.3, 0.95], kz); at = lp(shot.jumpout ? [-0.3, 0.65, 0.5] : [-0.2, 1.4, -0.5], [0, 1.22, -0.96], kz);
      look.set(...at); camera.position.set(...pos); camera.lookAt(look); return;
    }
    if (isBack(shot)) {   // la scene 2D occupe le haut de l'image : le personnage est cadre en bas (tete vers 83 % de la hauteur)
      const h = headOf(target), d = shot.shot === 'wide' ? 7.6 : shot.shot === 'close' ? 5.6 : 6.3, y = 0.95 + 0.5 * 0.6115 * d;   // bas de l'image = poitrine : tete et epaules, environ 35 % de la hauteur
      look.set(h.x, y, h.z); camera.position.set(h.x + 0.15, y, h.z + d); camera.lookAt(look); return;
    }
    if (shot.decor === 'apartment') {   // salon du monteur : cadrages qui montrent le heros ET la fenetre, avec une lente poussee et une legere orbite
      const h = headOf(target), dirn = sb.shots.indexOf(shot) % 2 ? -1 : 1;
      if (shot.shot === 'wide') { pos = [-0.25, 2.4, 9.8]; at = [-0.1, 1.55, 0]; }
      else if (shot.shot === 'close') { pos = [h.x + (target === doorHuman ? 0.05 : 0.45), h.y + (target === doorHuman ? 0.5 : 0.1), h.z + 6.3]; at = [h.x + (target === doorHuman ? 0.1 : 0.4), h.y - 0.42, h.z]; }
      else { pos = [-0.05, 2.1, 7.4]; at = [0.05, 1.45, 0]; }
      look.set(...at); camera.position.set(...pos);
      camera.position.lerp(look, 0.09 * k); camera.position.x += dirn * 0.5 * (k - 0.5); camera.position.y += 0.12 * (0.5 - k);
      camera.lookAt(look); return;
    }
    switch (shot.shot) {
      case 'wide':
        if (buddy) { pos = [-0.25, 2.1, 7.6]; at = [-0.3, 1.2, 0]; } else { pos = [0.35, 2.05, 6.9]; at = [0, 1.2, 0]; }
        break;
      case 'side': pos = [3.3, 2.1, 4.6]; at = [0, 1.55, 0.1]; break;
      case 'buddy': { const h = headOf(buddy || target); pos = [h.x + 0.5, h.y + 0.3, h.z + 3.0]; at = [h.x, h.y - 0.12, h.z]; break; }
      case 'close': { const h = headOf(target); const d = target.type === 'buddy' ? 3.0 : 4.3; pos = [h.x + 0.3, h.y + 0.05, h.z + d]; at = [h.x, h.y - (target.type === 'buddy' ? 0.1 : 0.3), h.z]; break; }
      default: pos = [0.3, 2.0, 5.7]; at = [0, 1.35, 0];
    }
    look.set(...at);
    camera.position.set(...pos);
    // leger travelling avant pendant le plan
    camera.position.lerp(look, 0.07 * k);
    camera.lookAt(look);
  }

  function resize(w, h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); CW = w; CH = h; for (const c of [back, front]) if (c) { c.width = w; c.height = h; } }

  function renderAt(t) {
    t = clamp(t, 0, sb.duration);
    const si = Math.max(0, sb.shots.findIndex((s) => t < s.end));
    const shot = sb.shots[si === -1 ? sb.shots.length - 1 : si];
    const line = sb.lines.find((l) => t >= l.start && t < l.end);

    const mon = isMon(shot), bk = isBack(shot), dn = effDecor(shot), sIdx = sb.shots.indexOf(shot), lt = t - shot.start, dur = shot.end - shot.start;
    const apt = dn === 'apartment', wmode = (shot.window && shot.window.mode) || 'calm';
    let aptCtx = null;
    if (apt) {
      const impactOf = (s) => (s.window && (s.window.impact != null ? s.window.impact : s.window.heliAt != null ? s.start + s.window.heliAt : null));
      let impact = null; for (let j = sb.shots.indexOf(shot); j >= 0 && impact == null; j--) impact = impactOf(sb.shots[j]);
      let j0 = sb.shots.indexOf(shot); while (shot.doorOpen && j0 > 0 && sb.shots[j0 - 1].doorOpen) j0--;
      const cs = sb.shots.find((s) => s.window && s.window.mode === 'chaos');
      aptCtx = { mode: wmode, gear: !!shot.gear, doorOpen: !!shot.doorOpen, doorT: shot.doorOpen ? t - sb.shots[j0].start : 0, T: { chaos0: cs ? cs.start : null, impact } };
    }
    for (const [name, d] of Object.entries(decors)) {
      d.group.visible = name === dn;
      d.props.rotation.y = mon ? Math.PI : 0;
      if (d.group.visible && d.hidden !== bk) { d.hidden = bk; d.group.traverse((o) => { if (o.isMesh || o.isSprite) o.visible = !bk; }); }   // plan "screen" : decor masque, seules les lumieres restent
      if (d.group.visible && d.update && aptCtx) d.update(t, shot, aptCtx);
      if (d.group.visible) for (const p of d.dots) p.s.position.set(p.base.x + 0.25 * Math.sin(t * p.sp + p.ph), p.base.y + 0.18 * Math.sin(t * p.sp * 0.7 + p.ph * 2), p.base.z);
    }
    scene.background = bk ? null : new THREE.Color(DECOR[dn].bg);
    renderer.setClearColor(0x000000, bk ? 0 : 1);
    placeCast(dn);
    if (human) { human.setGear(!!shot.gear); human.group.position.set(mon ? -0.95 : apt ? APT.heroX : 0, 0, -0.1); human.group.rotation.set(0, mon ? Math.PI - 0.85 : 0, 0); }   // monitor : MAX de dos, tourne vers l'ecran

    if (doorHuman) {   // le zombie de la porte : visible seulement quand la porte est ouverte sur lui
      const on = apt && shot.doorOpen === doorHuman.name && aptCtx.doorT > 0.35, dz = Math.min(1.0, 0.13 * Math.max(0, aptCtx ? aptCtx.doorT - 0.4 : 0));
      doorHuman.group.visible = on;
      doorHuman.group.position.set((APT.door.x0 + APT.door.x1) / 2 + 0.05 * Math.sin(t * 1.7), 0, APT.wallZ + 0.3 + dz); doorHuman.group.rotation.set(0, -0.06, 0.03 * Math.sin(t * 3.1));
    }
    for (const c of Object.values(chars)) {
      const speaking = line && line.speaker === c.name ? line : null;
      // expression
      let ei = 0; while (ei + 1 < c.emos.length && c.emos[ei + 1].t <= t) ei++;
      const e = mixEmo(EMO[c.emos[Math.max(0, ei - 1)].v], EMO[c.emos[ei].v], ease((t - c.emos[ei].t) / 0.22));
      // pose
      let gi = 0; while (gi + 1 < c.ges.length && c.ges[gi + 1].t <= t) gi++;
      const p = mixPose(pose(c.ges[Math.max(0, gi - 1)].v, t), pose(c.ges[gi].v, t), ease((t - c.ges[gi].t) / 0.3));
      if (c.zombie) { const sw = Math.sin(t * 2.4); p.aL = [-1.25 + 0.06 * sw, -0.08]; p.aR = [-1.12 - 0.06 * sw, 0.08]; p.hx = 0.1 + 0.03 * Math.sin(t * 1.9); p.hz = 0.3 + 0.05 * Math.sin(t * 1.3); p.bx = 0.1; p.by = 0.02 + 0.02 * Math.abs(Math.sin(t * 2.4)); e.mh = Math.max(e.mh, 0.13); e.eye = Math.min(e.eye, 0.8); }
      // bouche
      let open = 0;
      if (speaking) {
        const w = (speaking.words || []).find((x) => t >= x.s && t < x.e);
        if (w) open = (0.35 + 0.65 * Math.abs(Math.sin((t - w.s) * 21))) * Math.min(1, (t - w.s) / 0.04, (w.e - t) / 0.04);
      }
      const seed = c.type === 'buddy' ? 1.3 : 0;
      const bp = (t + seed) % 3.4;
      const blink = bp < 0.13 ? Math.abs(Math.cos((Math.PI * bp) / 0.13)) : 1;
      const eyeS = Math.max(0.06, e.eye * blink);
      c.eyeL.scale.y = c.eyeR.scale.y = eyeS;

      if (c.type === 'human') {
        c.browL.position.y = 0.3 + e.bl[0]; c.browL.rotation.z = e.bl[1];
        c.browR.position.y = 0.3 + e.br[0]; c.browR.rotation.z = e.br[1];
        for (const eye of [c.eyeL, c.eyeR]) eye.userData.pup.position.set(e.mx * 0.4, -0.01 + e.py, 0.012);
        const mh = e.mh + open * 0.17, mw = e.mw * (1 - 0.12 * open);
        c.mouth.scale.set(mw, mh, 1); c.mouth.rotation.z = e.mr; c.mouth.position.x = e.mx;
        c.teeth.visible = mh > 0.09 && (e.teeth > 0.5 || open > 0.5);
        c.armL.rotation.set(p.aL[0], 0, p.aL[1]); c.armR.rotation.set(p.aR[0], 0, p.aR[1]);
        const talk = speaking ? 1 : 0;
        c.head.rotation.set(p.hx + talk * 0.05 * Math.sin(t * 4.3), talk * 0.06 * Math.sin(t * 2.1), p.hz + talk * 0.04 * Math.sin(t * 3.1));
        c.body.rotation.x = p.bx; c.body.position.y = p.by;
        // geste fall : il bascule en arriere (puis se releve a la replique suivante)
        const cur = c.ges[gi], prv = c.ges[gi - 1];
        const fa = cur.v === 'fall' ? (prv && prv.v === 'fall' ? 1 : ease((t - cur.t) / 0.6)) : prv && prv.v === 'fall' ? 1 - ease((t - cur.t) / 0.8) : 0;
        if (fa > 0) {
          const yaw = lerp(c.group.rotation.y, c.group.rotation.y > 1 ? Math.PI : c.group.rotation.y, ease(fa * 2));   // il se redresse de face avant de tomber en arriere : il tombe vers la camera
          c.group.rotation.y = yaw;
          if (yaw > 1) { c.group.rotation.z = 1.5 * fa; c.group.position.x -= 0.45 * fa; c.group.position.y += 0.45 * Math.sin(1.5 * fa); }   // monitor : il bascule de cote, a plat devant le bureau, bien visible
          else { c.group.rotation.x = -1.5 * fa; c.group.rotation.z = 0.2 * fa; c.group.position.x -= Math.sin(yaw) * 0.55 * fa; c.group.position.z -= Math.cos(yaw) * 0.55 * fa; c.group.position.y += 0.3 * Math.sin(1.5 * fa); }
        }
      } else {
        const mh = Math.max(0.035, e.mh * 0.8) + open * 0.14;
        c.mouth.scale.set(Math.max(0.12, e.mw * 0.7) * (1 - 0.1 * open), mh, 1);
        const talk = speaking ? 1 : 0;
        const up = c.ges[gi].v === 'cheer' || c.ges[gi].v === 'wave' ? 1 : 0;
        c.body.position.y = 0.6 + 0.012 * Math.sin(t * 2.1) + talk * 0.06 * Math.abs(Math.sin(t * 7.5));
        c.body.rotation.z = talk * 0.05 * Math.sin(t * 5);
        c.armL.rotation.z = -0.25 - talk * 0.5 * Math.abs(Math.sin(t * 7.5)) - up * 1.6;
        c.armR.rotation.z = 0.25 + talk * 0.5 * Math.abs(Math.sin(t * 7.5 + 1)) + up * 1.6;
      }
    }

    scene.updateMatrixWorld(true);
    if (human) human.heldLedMat.emissiveIntensity = Math.floor(t * 1.6) % 2 === 0 ? 2.4 : 0.08;
    cameraFor(shot, line ? line.speaker : null, ease((t - shot.start) / Math.max(1.5, shot.end - shot.start)), lt);
    if (apt) {   // tremblement de camera : explosion (impact de l'helicoptere), effondrements au loin, grondement de la ville en feu
      let a = 0; const T = aptCtx.T;
      if (wmode === 'chaos') {
        if (T.impact != null) { const dt = t - T.impact; if (dt > -0.04 && dt < 1.6) a += 0.1 * Math.exp(-Math.max(0, dt) / 0.45); }
        if (T.chaos0 != null) for (const tc of COLLAPSE) { const dt = t - (T.chaos0 + tc); if (dt > 0 && dt < 1.2) a += 0.022 * Math.exp(-dt / 0.35); }
      } else if (wmode === 'doom') a += 0.006;
      if (a > 0) { camera.position.x += a * Math.sin(t * 53); camera.position.y += a * Math.sin(t * 67 + 1); camera.lookAt(look); }
    }

    // scene 2D derriere le personnage / sur l'ecran du PC
    if (back) back.style.display = bk ? 'block' : 'none';
    if (bk) { backCtx.setTransform(CH / H2, 0, 0, CH / H2, (CW - (W2 * CH) / H2) / 2, 0); setHideMain(!!shot.jumpout && t >= jumpTimes(shot, sIdx).out); drawLayer(backCtx, shot.screen, lt, dur, t, sIdx); setHideMain(false); }
    if (mon) {
      const kk = 720 / 840, cy = shot.screen.engine === 'stick' ? 790 : 720;   // on garde la bande centrale de la carte portrait (840 px de haut)
      screenCtx.setTransform(kk, 0, 0, kk, (1280 - W2 * kk) / 2, 360 - cy * kk); screenCtx.fillStyle = '#0a0e24'; screenCtx.fillRect(-W2, -H2, W2 * 4, H2 * 3);
      const jt = shot.jumpout ? jumpTimes(shot, sIdx) : null;
      setHideMain(!!jt && t >= jt.out);   // jumpout : celui qui sort n'est plus dans l'ecran
      drawLayer(screenCtx, shot.screen, lt, dur, t, sIdx); setHideMain(false);
      if (jt && shot.crack && t >= jt.out + 0.12) { screenCtx.setTransform(1, 0, 0, 1, 0, 0); drawCrack(screenCtx, t - jt.out - 0.12); }
      screenTex.needsUpdate = true;
    }
    // jumpout : une silhouette 2D sort de l'ecran et grandit vers la camera ; elle frappe MAX a l'instant "hit" (= debut de la replique fall).
    // Options : crack (l'ecran se fissure et des eclats volent a la sortie), pixelate (apres le coup, elle se decompose en gros pixels).
    if (front) {
      let show = false;
      if (shot.jumpout && shot.screen) {
        const { out: tj0, hit: tf } = jumpTimes(shot, sIdx);
        const g = clamp((t - tj0) / Math.max(0.3, tf - tj0)), post = t - tf;
        const tPix = tf + 0.55, tEnd = shot.pixelate ? tPix + 0.6 : tf + 1.1;   // pixelate : 0,55 s a poser le coup, puis 0,6 s de disparition
        let ox = 540, oy = 700;
        if (mon) {
          const sc = decors[dn].screen; sc.getWorldPosition(tmp); tmp.project(camera);
          const kk = CH / H2; ox = ((tmp.x * 0.5 + 0.5) * CW - (CW - W2 * kk) / 2) / kk; oy = ((1 - (tmp.y * 0.5 + 0.5)) * CH) / kk;
        }
        const tc = tj0 + 0.12;   // instant de la fissure
        const shards = shot.crack && t >= tc && t < tc + 0.9;
        if ((t >= tj0 && t < tEnd) || shards) {
          show = true;
          frontCtx.setTransform(1, 0, 0, 1, 0, 0); frontCtx.clearRect(0, 0, CW, CH);
          const T0 = [CH / H2, 0, 0, CH / H2, (CW - (W2 * CH) / H2) / 2, 0];
          if (shards) {   // eclats de verre : petits triangles clairs qui partent de l'ecran vers la camera
            frontCtx.setTransform(...T0); const sk = clamp((t - tc) / 0.9), r = rng(5);
            for (let i = 0; i < 16; i++) {
              const a = r() * Math.PI * 2, sp = 140 + r() * 380, z = 1 + 2.2 * sk, x = ox + Math.cos(a) * sp * sk * z, y = oy + Math.sin(a) * sp * sk * z + 520 * sk * sk, s0 = (14 + r() * 22) * z, rot = r() * 6 + sk * 5 * (r() - 0.5);
              frontCtx.save(); frontCtx.translate(x, y); frontCtx.rotate(rot); frontCtx.globalAlpha = 0.9 * (1 - sk);
              frontCtx.fillStyle = i % 3 ? 'rgba(210,235,255,.85)' : 'rgba(255,255,255,.95)'; frontCtx.strokeStyle = 'rgba(120,170,220,.9)'; frontCtx.lineWidth = 2;
              frontCtx.beginPath(); frontCtx.moveTo(0, -s0); frontCtx.lineTo(s0 * 0.6, s0 * 0.5); frontCtx.lineTo(-s0 * 0.7, s0 * 0.3); frontCtx.closePath(); frontCtx.fill(); frontCtx.stroke(); frontCtx.restore();
            }
            frontCtx.globalAlpha = 1;
          }
          if (t >= tj0 && t < tEnd) {
            const e = ease(g), sz = 0.05 + 2.75 * Math.pow(Math.min(1, g), 1.6), cx = lerp(ox, 540, e), cyy = lerp(oy, 900, e);
            const hop = post > 0 ? 140 * Math.sin(Math.PI * clamp(post / 0.55)) : 90 * Math.abs(Math.sin(g * Math.PI * 2.5)) * g;   // saut de sortie, puis saut de poussee
            const px = shot.pixelate && t >= tPix;
            let tgt = frontCtx;
            if (px) { if (pxCv.width !== CW || pxCv.height !== CH) { pxCv.width = CW; pxCv.height = CH; } tgt = pxCtx; tgt.setTransform(1, 0, 0, 1, 0, 0); tgt.clearRect(0, 0, CW, CH); }
            tgt.setTransform(...T0); tgt.globalAlpha = 1;
            drawStickman(tgt, cx, cyy + 150 * sz - hop, sz, t - tj0, post > 0 ? 'push' : 'run', cyy + 150 * sz);
            if (px) pixelate(pxCv, frontCtx, clamp((t - tPix) / 0.6));
          }
        }
      }
      if (!show) { frontCtx.setTransform(1, 0, 0, 1, 0, 0); frontCtx.clearRect(0, 0, CW, CH); }
      front.style.display = show ? 'block' : 'none';
    }

    // incrustations
    if (sIdx !== ovShot) { ovShot = sIdx; buildOverlays(shot); }
    updateOverlays(shot, t - shot.start, shot.end - shot.start);

    // sous-titres
    const on = (c) => t >= c.s - 0.02 && t < c.hold;
    const ch = chunks.find((c) => c.free && on(c)) || chunks.find(on);   // un texte libre passe devant le sous-titre de la voix
    if (ch !== capChunk) {
      capChunk = ch; capEl.innerHTML = '';
      if (ch) for (const w of ch.words) { const s = document.createElement('span'); s.textContent = w.w; capEl.appendChild(s); capEl.appendChild(document.createTextNode(' ')); }
    }
    if (ch) {
      [...capEl.querySelectorAll('span')].forEach((s, i) => s.classList.toggle('on', t >= ch.words[i].s - 0.02));
      capEl.style.top = bk ? '55%' : '';   // plan screen : sous-titres entre la carte et la tete de MAX
      capEl.style.transform = `translateX(-50%) scale(${1 + 0.14 * (1 - ease((t - ch.s) / 0.12))})`;
    }
    renderer.render(scene, camera);
  }
  return { renderAt, resize };
}
