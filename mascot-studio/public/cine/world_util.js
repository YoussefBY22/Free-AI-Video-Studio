// Utilitaires du monde 3D du style cine : tout est une fonction pure du temps (aucune horloge, aucun Math.random).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export { THREE };
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
export function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Fusion de boites/cylindres colores en UN mesh (couleurs par sommet).
export class Merger {
  constructor() { this.list = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.c = new THREE.Color(); }
  _push(g, color, x, y, z, rx, ry, rz) {
    this.e.set(rx, ry, rz); this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(this.m);
    this.c.set(color);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = this.c.r; col[i * 3 + 1] = this.c.g; col[i * 3 + 2] = this.c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
    this.list.push(g.index ? g.toNonIndexed() : g);
    return this;
  }
  box(w, h, d, color, x, y, z, o = {}) {
    const r = o.r === undefined ? 0.05 : o.r;
    const g = r > 0.004 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.49, h * 0.49, d * 0.49)) : new THREE.BoxGeometry(w, h, d);
    return this._push(g, color, x, y, z, o.rx || 0, o.ry || 0, o.rz || 0);
  }
  cyl(rt, rb, h, color, x, y, z, o = {}) { return this._push(new THREE.CylinderGeometry(rt, rb, h, o.seg || 10), color, x, y, z, o.rx || 0, o.ry || 0, o.rz || 0); }
  geo(g, color, x = 0, y = 0, z = 0, o = {}) { return this._push(g, color, x, y, z, o.rx || 0, o.ry || 0, o.rz || 0); }
  build(material, shadow = true) {
    if (!this.list.length) return new THREE.Mesh(new THREE.BufferGeometry(), material);
    const g = mergeGeometries(this.list, false);
    const m = new THREE.Mesh(g, material);
    m.castShadow = shadow; m.receiveShadow = true;
    return m;
  }
}
export const stdMat = (extra = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, ...extra });
export const glowMat = (extra = {}) => new THREE.MeshBasicMaterial({ vertexColors: true, ...extra });

// Enseigne : texture de texte simple.
export function signTexture(text, bg, fg, w = 256, h = 96, font = 'bold 54px Arial') {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export function signMesh(text, bg, fg, w, h, font) {
  const tx = signTexture(text, bg, fg, 256, Math.round(256 * h / w), font);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx }));
}

// Poignee de matrices pour les instances.
export const _o = new THREE.Object3D();
export function setInst(mesh, i, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
  _o.position.set(x, y, z); _o.rotation.set(rx, ry, rz); _o.scale.set(sx, sy, sz); _o.updateMatrix();
  mesh.setMatrixAt(i, _o.matrix);
}
export function makeInstanced(geo, mat, n, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false;
  m.count = 0;
  return m;
}
export const unitBox = (r = 0.12) => new RoundedBoxGeometry(1, 1, 1, 2, r);

// Evenement le plus recent d'un nom donne.
export function ev(state, name, t = Infinity) {
  let best = null;
  for (const e of (state.events || [])) if (e.name === name && e.t0 <= t && (!best || e.t0 > best.t0)) best = e;
  return best;
}
export function evAll(state, name) { return (state.events || []).filter((e) => e.name === name); }
