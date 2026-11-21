// Style "cinema" : personnages 3D animes (RobotExpressive, CC0, three.js) dans de vrais decors eclaires, camera de cinema.
// Tout est une fonction pure du temps : les animations sont placees a la main (action.time puis mixer.update(0)), fondus par poids.
// Modele : mascot-studio/public/models/RobotExpressive.glb (voir LICENCE.txt).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createHud } from '/hud.js';

const { sin, cos, abs, max, min, PI, atan2, sqrt } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const SCENES = [];   // pas de scenes : un plan = decor + camera + actions (voir parser.js, CINEMA_*)

const CLIP = { idle: 'Idle', walk: 'Walking', run: 'Running', wave: 'Wave', punch: 'Punch', jump: 'Jump', dance: 'Dance', yes: 'Yes', no: 'No', death: 'Death', sit: 'Sitting', stand: 'Standing', thumbsup: 'ThumbsUp', laugh: 'Idle' };
const ONCE = new Set(['death', 'jump', 'sit', 'stand']);
const SPEED = { walk: 1.3, run: 3.1 };
const LOOKS = [{ main: null, scale: 1 }, { main: '#27b3c4', scale: 0.93, bow: '#ff5fa2' }, { main: '#8e5be0', scale: 1.05 }];
const EXPR = { angry: 'Angry', surprised: 'Surprised', sad: 'Sad', scared: 'Surprised' };

// ---------- petits constructeurs de geometrie ----------
const MATS = new Map();
const mat = (c, o = {}) => { const k = c + JSON.stringify(o); if (!MATS.has(k)) MATS.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, ...o })); return MATS.get(k); };
function box(p, w, h, d, c, x, y, z, o) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'string' ? mat(c, o) : c); m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; }
function cyl(p, r, h, c, x, y, z, o, seg = 16, r2) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r2 ?? r, r, h, seg), mat(c, o)); m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; }
function ball(p, r, c, x, y, z, o) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), mat(c, o)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; }
function shaft(p, color, x, y, z, r, h, op = 0.07) {   // faisceau de lumiere (cone additif)
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 28, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  m.position.set(x, y - h / 2, z); p.add(m); return m;
}
function spot(color, intensity, pos, target, angle = 0.6, shadow = true, dist = 0) {
  const l = new THREE.SpotLight(color, intensity, dist, angle, 0.9, 2); l.position.copy(pos); l.target.position.copy(target);
  if (shadow) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0003; l.shadow.normalBias = 0.02; l.shadow.radius = 6; l.shadow.camera.near = 1; l.shadow.camera.far = 30; }
  return l;
}
function plankTexture(base, dark) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'), r = rng(7);
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i++) { g.fillStyle = `rgba(${dark},${0.12 + r() * 0.2})`; g.fillRect(0, i * 64, 512, 64 * (0.4 + r() * 0.3)); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, i * 64, 512, 3); const o = r() * 512; g.fillRect(o, i * 64, 3, 64); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.repeat.set(3, 2); return t;
}
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

// ---------- decors : chacun renvoie { group, env, update(lt, dur, t, info) } ----------
const SETS = {
  // Rue de nuit : asphalte mouille, immeubles aux fenetres allumees, lampadaires, neons rose et cyan, pluie fine, brouillard bleu.
  street(X) {
    const g = new THREE.Group(), r = rng(11);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), mat('#1a1e2b', { roughness: 0.28, metalness: 0.15 })); ground.rotation.x = -PI / 2; ground.receiveShadow = true; g.add(ground);
    box(g, 60, 0.18, 4.5, '#2c3142', 0, 0, -6.6); box(g, 60, 0.03, 0.18, '#3a3f52', 0, 0.18, -4.3);   // trottoir + bordure
    for (let i = -12; i <= 12; i++) box(g, 1.0, 0.012, 0.14, '#b9bccb', i * 2.1, 0, 3.4);        // pointilles de la route
    // immeubles du fond (deux rangees) + fenetres en instances
    const wins = [], B = [];
    for (let i = 0; i < 11; i++) { const w = 3 + r() * 2.2, h = 6 + r() * 9, x = -24 + i * 4.8 + r(); B.push({ x, w, h, z: -9.2 - r() * 1.2 }); }
    for (let i = 0; i < 7; i++) { const w = 4 + r() * 3, h = 12 + r() * 10, x = -22 + i * 7 + r() * 2; B.push({ x, w, h, z: -18 }); }
    B.push({ x: -9.5, w: 5, h: 11, z: -4.5 }, { x: 10.5, w: 6, h: 9, z: -3.5 });
    const cols = ['#171c36', '#1e2344', '#14182e', '#241f46', '#1a2240'];
    B.forEach((b, i) => {
      box(g, b.w, b.h, 4, cols[i % cols.length], b.x, 0, b.z);
      const nc = Math.floor(b.w / 0.85), nr = Math.floor(b.h / 1.1);
      for (let rr = 0; rr < nr; rr++) for (let c = 0; c < nc; c++) if (r() < 0.42) wins.push([b.x - b.w / 2 + (c + 0.6) * 0.85, 0.9 + rr * 1.1, b.z + 2.03, r()]);
    });
    const win = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.46, 0.62), new THREE.MeshBasicMaterial({ color: '#ffffff' }), wins.length), m4 = new THREE.Matrix4(), col = new THREE.Color();
    wins.forEach((w, i) => { m4.makeTranslation(w[0], w[1], w[2]); win.setMatrixAt(i, m4); col.set(w[3] < 0.6 ? '#ffc56b' : w[3] < 0.85 ? '#ffe9b0' : '#8fd4ff').multiplyScalar(0.9); win.setColorAt(i, col); });
    g.add(win);
    // lampadaires
    const lamp = (x, z) => { cyl(g, 0.07, 4.6, '#20242f', x, 0, z, {}, 8); box(g, 0.9, 0.1, 0.16, '#20242f', x + 0.35, 4.55, z); ball(g, 0.17, '#fff1c4', x + 0.75, 4.45, z, { emissive: '#ffcf7a', emissiveIntensity: 2.2 }); shaft(g, '#ffd08a', x + 0.75, 4.4, z, 1.7, 4.3, 0.05); const l = new THREE.PointLight('#ffc27a', 30, 14, 2); l.position.set(x + 0.75, 4.3, z + 0.3); g.add(l); return l; };
    lamp(-4.2, -4.3); lamp(5.2, -4.6);
    // enseignes neon
    const neon = (x, y, z, w, h, c, name) => { const b = box(g, w, h, 0.12, '#101018', x, y, z); const f = box(g, w * 0.86, h * 0.7, 0.06, c, x, y + h * 0.15, z + 0.07, { emissive: c, emissiveIntensity: 3.2, roughness: 0.4 }); const l = new THREE.PointLight(c, 36, 12, 2); l.position.set(x, y + h / 2, z + 1.4); g.add(l); return { f, l, c }; };
    const n1 = neon(-3.2, 3.2, -6.3, 2.6, 0.8, '#ff3d9a'), n2 = neon(3.4, 2.4, -6.3, 1.9, 0.7, '#34d6ff');
    // lune, derriere les immeubles
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: X.glow, color: '#9fb6ff', transparent: true, opacity: 0.9, depthWrite: false, fog: false })); moon.scale.set(18, 18, 1); moon.position.set(-8, 17, -34); g.add(moon);
    // pluie
    const N = 320, pos = new Float32Array(N * 6), seed = []; for (let i = 0; i < N; i++) seed.push([(r() - 0.5) * 20, r() * 9, -9 + r() * 17]);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#a9bcff', transparent: true, opacity: 0.32 })); rain.frustumCulled = false; g.add(rain);
    // eclairage : cle chaude de face (lampadaire), contre-jour bleu, remplissage faible
    const key = spot('#ffd9a8', 260, V(-3.2, 5.2, 5.4), V(0, 0.9, 0), 0.62, true); const rim = new THREE.DirectionalLight('#6f8dff', 3.2); rim.position.set(1.5, 4, -7); rim.target.position.set(0, 1, 0);
    const hemi = new THREE.HemisphereLight('#3a4a8a', '#0a0c18', 0.55);
    g.add(key, key.target, rim, rim.target, hemi);
    return {
      group: g, env: { bg: '#0a1028', fog: 0.038, exposure: 1.0, envInt: 0.22 },
      update(lt, dur, t) {
        for (let i = 0; i < N; i++) { const s = seed[i], y = ((s[1] - t * 9) % 9 + 9) % 9; pos.set([s[0], y, s[2], s[0] - 0.05, y + 0.5, s[2]], i * 6); }
        rg.attributes.position.needsUpdate = true;
        const fl = 0.88 + 0.12 * sin(t * 37) * sin(t * 5.3); n1.l.intensity = 36 * fl; n1.f.material.emissiveIntensity = 3.2 * fl;
      },
    };
  },

  // Salon chaleureux : parquet, mur chaud, canape, tapis, lampadaire, fenetre bleue de nuit, boule a facettes de lumiere pendant la danse.
  room(X) {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), new THREE.MeshStandardMaterial({ map: plankTexture('#8a5a34', '70,40,20'), roughness: 0.42, metalness: 0 })); floor.rotation.x = -PI / 2; floor.receiveShadow = true; g.add(floor);
    box(g, 16, 5.2, 0.2, '#c99b6a', 0, 0, -3.6); box(g, 16, 0.22, 0.26, '#f0e2c8', 0, 0, -3.45);
    box(g, 0.2, 5.2, 12, '#b98a5c', -7, 0, 0); box(g, 0.2, 5.2, 12, '#b98a5c', 7, 0, 0);
    // fenetre
    box(g, 2.6, 2.3, 0.08, '#2f5aa8', 2.7, 1.5, -3.47, { emissive: '#3a6fd0', emissiveIntensity: 1.3 }); box(g, 2.8, 0.1, 0.14, '#f2e8d6', 2.7, 3.78, -3.44); box(g, 2.8, 0.1, 0.14, '#f2e8d6', 2.7, 1.42, -3.44); box(g, 0.1, 2.4, 0.14, '#f2e8d6', 2.7, 1.45, -3.44); box(g, 0.1, 2.4, 0.14, '#f2e8d6', 1.4, 1.45, -3.44); box(g, 0.1, 2.4, 0.14, '#f2e8d6', 4.0, 1.45, -3.44);
    box(g, 0.7, 2.9, 0.2, '#a3333d', 1.05, 1.2, -3.3); box(g, 0.7, 2.9, 0.2, '#a3333d', 4.35, 1.2, -3.3);
    // canape
    box(g, 3.2, 0.5, 1.2, '#2f6f78', -1.6, 0, -2.5); box(g, 3.2, 0.9, 0.35, '#2a636b', -1.6, 0.3, -3.0); box(g, 0.3, 0.8, 1.2, '#2a636b', -3.3, 0, -2.5); box(g, 0.3, 0.8, 1.2, '#2a636b', 0.1, 0, -2.5);
    box(g, 0.7, 0.55, 0.2, '#e8b04a', -2.4, 0.5, -2.7); box(g, 0.6, 0.5, 0.2, '#d9534f', -0.9, 0.5, -2.7);
    // tapis, cadres, plante, etagere
    cyl(g, 2.6, 0.03, '#8a2f3a', 0, 0.0, 0.2, { roughness: 1 }, 48); cyl(g, 1.9, 0.035, '#c25a4a', 0, 0.0, 0.2, { roughness: 1 }, 48);
    box(g, 0.9, 1.1, 0.06, '#e8d7b0', -4.3, 2.0, -3.45); box(g, 0.75, 0.95, 0.04, '#3a4f8f', -4.3, 2.08, -3.42); box(g, 0.6, 0.8, 0.06, '#e8d7b0', -5.4, 2.4, -3.45); box(g, 0.48, 0.66, 0.04, '#d98b3a', -5.4, 2.47, -3.42);
    cyl(g, 0.3, 0.55, '#b5651d', 5.2, 0, -2.6, {}, 14); ball(g, 0.5, '#3f8f4f', 5.2, 1.0, -2.6); ball(g, 0.36, '#4fae5f', 5.45, 1.35, -2.5); ball(g, 0.32, '#2f7a40', 4.95, 1.3, -2.7);
    box(g, 2.0, 2.6, 0.45, '#5a3a22', -5.6, 0, -3.3); ['#d9534f', '#e8b04a', '#4f8fd9', '#5aa469', '#b46fd9'].forEach((c, i) => { box(g, 0.2, 0.55, 0.3, c, -6.2 + i * 0.28, 0.2, -3.18); box(g, 0.2, 0.5, 0.3, c, -6.2 + i * 0.28, 1.2, -3.18); });
    // lampadaire d'angle
    cyl(g, 0.05, 1.6, '#2a2018', -3.9, 0, -1.2, {}, 8); cyl(g, 0.34, 0.5, '#f6dfa8', -3.9, 1.55, -1.2, { emissive: '#ffb458', emissiveIntensity: 1.6 }, 20, 0.2); shaft(g, '#ffc47a', -3.9, 1.5, -1.2, 1.3, 1.5, 0.05);
    const lampL = new THREE.PointLight('#ffb766', 22, 11, 2); lampL.position.set(-3.9, 1.7, -0.9); g.add(lampL);
    // lumieres : cle chaude, contre-jour de la fenetre, projecteur de fete (couleur qui tourne)
    const key = spot('#ffd2a0', 120, V(-3.4, 4.6, 5.2), V(0, 0.9, 0), 0.62, true), moon = new THREE.DirectionalLight('#7ea0ff', 2.6); moon.position.set(3, 3.2, -6); moon.target.position.set(0, 1, 0);
    const party = new THREE.PointLight('#ff4ea0', 0, 12, 2); party.position.set(0, 3.6, 2.4); const hemi = new THREE.HemisphereLight('#ffd9b0', '#4a2a18', 0.4);
    g.add(key, key.target, moon, moon.target, party, hemi);
    return {
      group: g, env: { bg: '#2a1810', fog: 0.02, exposure: 0.85, envInt: 0.18 },
      update(lt, dur, t, info) { const on = info.dancing ? 1 : 0; party.intensity = 45 * on * ease(lt / 0.4); party.color.setHSL((t * 0.35) % 1, 0.9, 0.55); party.position.x = sin(t * 1.6) * 2.4; },
    };
  },

  // Desert au coucher du soleil : ciel degrade, soleil bas en contre-jour, longues ombres, dunes, cactus, poussiere, buisson qui roule.
  desert(X) {
    const g = new THREE.Group(), r = rng(23);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vP; void main(){ float h = clamp(vP.y,0.0,1.0); vec3 hor = vec3(1.0,0.62,0.28), mid = vec3(0.86,0.28,0.30), top = vec3(0.10,0.10,0.30); vec3 c = mix(hor, mid, smoothstep(0.0,0.22,h)); c = mix(c, top, smoothstep(0.18,0.8,h)); vec3 sd = normalize(vec3(-0.35,0.10,-1.0)); float s = max(dot(normalize(vP), sd),0.0); c += vec3(1.0,0.75,0.4)*pow(s,24.0)*0.9 + vec3(1.0,0.95,0.8)*pow(s,900.0)*3.0; gl_FragColor = vec4(c,1.0); #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }',
    })); g.add(sky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(70, 48), mat('#d7995e', { roughness: 1 })); ground.rotation.x = -PI / 2; ground.receiveShadow = true; g.add(ground);
    for (let i = 0; i < 16; i++) { const a = r() * PI * 2, d = 9 + r() * 28, m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), mat(['#cf8b52', '#e0a468', '#c47c46'][i % 3], { roughness: 1 })); m.scale.set(5 + r() * 7, 0.9 + r() * 1.7, 3 + r() * 4); m.position.set(sin(a) * d, -0.2, -cos(a) * d - 4); m.receiveShadow = true; g.add(m); }
    const cactus = (x, z, s) => { cyl(g, 0.22 * s, 2.2 * s, '#4d8a4a', x, 0, z, { roughness: 0.9 }, 12); ball(g, 0.22 * s, '#4d8a4a', x, 2.2 * s, z); cyl(g, 0.15 * s, 0.7 * s, '#4d8a4a', x + 0.42 * s, 1.0 * s, z, {}, 10); box(g, 0.45 * s, 0.14 * s, 0.14 * s, '#4d8a4a', x + 0.2 * s, 1.0 * s, z); cyl(g, 0.14 * s, 0.6 * s, '#4d8a4a', x - 0.4 * s, 1.35 * s, z, {}, 10); box(g, 0.42 * s, 0.13 * s, 0.13 * s, '#4d8a4a', x - 0.2 * s, 1.35 * s, z); };
    cactus(-4.4, -3.2, 1.3); cactus(4.8, -5.5, 1.7); cactus(-8, -9, 1.5); cactus(8.5, -2.6, 1.0);
    for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + r() * 0.6, 0), mat('#8b5a3c', { roughness: 1 })); m.position.set((r() - 0.5) * 22, 0.15, -2 - r() * 9); m.scale.y = 0.65; m.rotation.set(r() * 3, r() * 3, 0); m.castShadow = true; m.receiveShadow = true; g.add(m); }
    const weed = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshStandardMaterial({ color: '#a8743a', wireframe: true, roughness: 1 })); weed.castShadow = true; g.add(weed);
    const N = 160, dpos = new Float32Array(N * 3), dseed = []; for (let i = 0; i < N; i++) dseed.push([(r() - 0.5) * 20, r() * 3.2, -6 + r() * 12, r()]);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    const dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: X.glow, color: '#ffd9a0', size: 0.22, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })); dust.frustumCulled = false; g.add(dust);
    const sun = new THREE.DirectionalLight('#ff9a4a', 4.2); sun.position.set(-3.6, 2.4, -10); sun.target.position.set(0, 0.6, 0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 }); sun.shadow.camera.updateProjectionMatrix();
    const fill = new THREE.DirectionalLight('#8fb0ff', 0.8); fill.position.set(2, 3, 8); const hemi = new THREE.HemisphereLight('#7a5aa8', '#e08a4a', 0.75);
    g.add(sun, sun.target, fill, hemi);
    return {
      group: g, env: { bg: '#f0a35e', fog: 0.017, fogColor: '#e8905a', exposure: 1.0, envInt: 0.25 },
      update(lt, dur, t) {
        weed.position.set(-9 + ((t * 1.7) % 18), 0.42 + abs(sin(t * 3.2)) * 0.18, -2.2); weed.rotation.z = -t * 4;
        for (let i = 0; i < N; i++) { const s = dseed[i]; dpos.set([((s[0] + t * (0.8 + s[3]) + 10) % 20) - 10, s[1] + sin(t * 0.7 + s[3] * 6) * 0.2, s[2]], i * 3); }
        dg.attributes.position.needsUpdate = true;
      },
    };
  },
};

// ---------- personnage : RobotExpressive clone, recolore, anime par poids ----------
function makeChar(gltf, look) {
  const root = new THREE.Group(), model = skClone(gltf.scene);
  root.add(model); root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(model), s = (1.8 * (look.scale || 1)) / (bb.max.y - bb.min.y);
  model.scale.multiplyScalar(s); model.position.y = -bb.min.y * s;
  const morphs = []; let head = null, torso = null;
  model.traverse((o) => {
    if (o.isBone && o.name === 'Head') head = o;
    if (o.isBone && o.name === 'Torso') torso = o;
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      o.material = o.material.clone();
      if (o.material.name === 'Main' && look.main) o.material.color.set(look.main);
      o.material.roughness = Math.min(o.material.roughness, 0.6);
      if (o.morphTargetDictionary) morphs.push(o);
    }
  });
  const mixer = new THREE.AnimationMixer(model), acts = {};
  for (const clip of gltf.animations) { const a = mixer.clipAction(clip); a.play(); a.weight = 0; acts[clip.name] = a; }
  let bow = null;
  if (look.bow) { bow = new THREE.Group(); const m = mat(look.bow, { roughness: 0.5 }); const l = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.34, 4), m), rr = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.34, 4), m), c = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), m); l.rotation.z = PI / 2; l.position.x = -0.2; rr.rotation.z = -PI / 2; rr.position.x = 0.2; bow.add(l, rr, c); bow.traverse((o) => { o.castShadow = true; }); root.add(bow); }
  return { root, model, mixer, acts, morphs, head, torso, bow, look };
}

export function createStage(canvas, sb) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 9 / 16, 0.1, 200); scene.add(camera);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const hud = createHud(sb), glow = glowTexture();
  // vignette + fondu au noir, colles a la camera
  const vc = document.createElement('canvas'); vc.width = vc.height = 256; { const g = vc.getContext('2d'), gr = g.createRadialGradient(128, 128, 60, 128, 128, 190); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.62)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
  const ovl = (map, op) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, color: map ? '#ffffff' : '#000000', transparent: true, opacity: op, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); m.position.z = -0.5; m.renderOrder = 999; camera.add(m); return m; };
  const vig = ovl(new THREE.CanvasTexture(vc), 1), fade = ovl(null, 0); fade.renderOrder = 1000;

  const names = Object.keys(sb.cast || {}).filter((n) => n !== 'NARRATOR' && n !== 'MAX');
  const used = [...new Set((sb.shots || []).map((s) => s.cine?.set || 'street'))];
  const X = { glow }, sets = {};
  for (const n of used) { const s = SETS[n] ? SETS[n](X) : SETS.street(X); s.group.visible = false; scene.add(s.group); sets[n] = s; }
  const chars = {};
  const ready = new GLTFLoader().loadAsync('/models/RobotExpressive.glb').then((gltf) => {
    names.forEach((n, i) => { const c = makeChar(gltf, LOOKS[i % LOOKS.length]); c.root.visible = false; scene.add(c.root); chars[n] = c; });
  });

  let cw = 1080, ch = 1920;
  function resize(w, h) { cw = w; ch = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }

  // --- plan : qui est la, ou, et que fait chacun ---
  function plan(idx, shot) {
    const cine = shot.cine || { set: 'street', cam: 'wide', acts: {} };
    const talk = (sb.lines || []).filter((l) => l.shot === idx);
    const present = names.filter((n) => cine.acts[n] || talk.some((l) => l.speaker === n));
    if (!present.length && names.length) present.push(names[0]);
    return { cine, talk, present };
  }
  const seqOf = (cine, n, dur) => { const a = cine.acts[n], seq = a ? a.seq : [{ act: 'idle', at: 0 }]; return seq.map((s, i) => ({ act: s.act, at: i === 0 ? 0 : s.at ?? (i * dur) / seq.length })); };
  const base = (n, present) => {
    const i = present.indexOf(n), N = present.length;
    if (N === 1) return { x: 0, z: 0, yaw: 0.35 };
    const p = [[-0.8, 0.3], [0.8, -0.3], [0, -1.6]][i] || [0, -1];
    const o = present[i === 0 ? 1 : 0], q = [[-0.8, 0.3], [0.8, -0.3]][i === 0 ? 1 : 0] || [0, 0];
    return { x: p[0], z: p[1], yaw: atan2(q[0] - p[0], q[1] - p[1] + 2.0) };
  };

  function renderAt(t) {
    t = clamp(t, 0, sb.duration);
    const si = sb.shots.findIndex((s) => t < s.end), idx = si === -1 ? sb.shots.length - 1 : si, shot = sb.shots[idx];
    const lt = t - shot.start, dur = shot.end - shot.start, P = plan(idx, shot), setName = sets[P.cine.set] ? P.cine.set : 'street';
    for (const [n, s] of Object.entries(sets)) s.group.visible = n === setName;
    const set = sets[setName], env = set.env;
    scene.background = new THREE.Color(env.bg); scene.fog = new THREE.FogExp2(env.fogColor || env.bg, env.fog);
    scene.environmentIntensity = env.envInt; renderer.toneMappingExposure = env.exposure;

    // personnages
    const info = { dancing: false }, pos = {};
    for (const n of names) {
      const c = chars[n]; if (!c) continue;
      const here = P.present.includes(n); c.root.visible = here; if (!here) continue;
      const seq = seqOf(P.cine, n, dur), b = base(n, P.present);
      let k = 0; seq.forEach((s, i) => { if (lt >= s.at) k = i; });
      const cur = seq[k], prev = k > 0 ? seq[k - 1] : null, f = prev ? ease((lt - cur.at) / 0.3) : 1;
      for (const a of Object.values(c.acts)) a.weight = 0;
      const apply = (s, w, local) => { const name = CLIP[s.act], a = c.acts[name]; if (!a || w <= 0) return; const d = a.getClip().duration; a.weight += w; a.time = ONCE.has(s.act) ? min(local, d - 0.001) : ((local % d) + d) % d; };
      apply(cur, f, lt - cur.at); if (prev) apply(prev, 1 - f, lt - prev.at);
      if (cur.act === 'dance' || prev?.act === 'dance') info.dancing = true;
      // deplacement : la marche et la course avancent vers l'autre (ou vers la droite s'ils sont seuls)
      const D = (x) => seq.reduce((sum, s, i) => { const e = i + 1 < seq.length ? seq[i + 1].at : dur, sp = SPEED[s.act] || 0; return sum + sp * clamp(x - s.at, 0, e - s.at); }, 0);
      const dir = P.present.length > 1 ? Math.sign(base(P.present.find((m) => m !== n), P.present).x - b.x) || 1 : 1;
      const off = D(lt) - D(dur) / 2;
      let yaw = b.yaw; if (P.present.length === 1 && D(dur) > 0) yaw = 1.2;
      const x = b.x + dir * off * (P.present.length === 1 ? 1 : 0.8), z = b.z, bounce = cur.act === 'laugh' ? abs(sin(t * 11)) * 0.05 : 0;
      c.root.position.set(x, bounce, z); c.root.rotation.y = yaw; pos[n] = V(x, 0, z);
      c.mixer.update(0);
      // petites retouches apres l'animation : tete qui bouge quand il parle, corps qui tremble quand il rit
      const talking = P.talk.some((l) => l.speaker === n && t >= l.start - 0.05 && t < l.end);
      if (c.head && talking) c.head.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.07 * sin(t * 12), 0.08 * sin(t * 7.3), 0.05 * sin(t * 9))));
      if (c.torso && cur.act === 'laugh') c.torso.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.14 * sin(t * 22), 0, 0.1 * sin(t * 11))));
      // expressions du visage (morph targets) : replique en cours, sinon expression du plan
      const w = { Angry: 0, Surprised: 0, Sad: 0 }, ex = P.cine.acts[n]?.expr;
      if (ex && EXPR[ex]) w[EXPR[ex]] = ease(lt / 0.3);
      for (const l of P.talk) if (l.speaker === n && EXPR[l.emotion]) { const v = ease((t - l.start + 0.05) / 0.2) * (1 - ease((t - l.end) / 0.35)); w[EXPR[l.emotion]] = max(w[EXPR[l.emotion]], v); }
      for (const m of c.morphs) for (const [nm, v] of Object.entries(w)) { const j = m.morphTargetDictionary[nm]; if (j != null) m.morphTargetInfluences[j] = v; }
      if (c.bow && c.head) { c.root.updateMatrixWorld(true); const hp = new THREE.Vector3(); c.head.getWorldPosition(hp); c.root.worldToLocal(hp.add(new THREE.Vector3(0, 0.62, 0.05))); c.bow.position.copy(hp); c.bow.rotation.set(0.25, 0, 0); }
    }

    set.update(lt, dur, t, info);

    // camera de cinema
    const here = P.present.filter((n) => pos[n]);
    const C = here.reduce((a, n) => a.add(pos[n]), V(0, 0, 0)).multiplyScalar(1 / Math.max(1, here.length));
    const fn = P.talk[0]?.speaker, F = pos[fn] || pos[here[0]] || V(0, 0, 0), kk = ease(lt / Math.max(dur, 0.1)), lin = lt / Math.max(dur, 0.1), cam = P.cine.cam, two = here.length > 1;
    let cp, lk, fov = 36;
    if (cam === 'push') { cp = V(lerp(F.x + 0.9, F.x + 0.3, kk), lerp(1.55, 1.35, kk), lerp(F.z + 7.0, F.z + 4.2, kk)); lk = V(F.x, 1.15, F.z); fov = 36; }
    else if (cam === 'close') { cp = V(F.x + lerp(0.7, 0.35, lin), 1.45, F.z + lerp(4.3, 3.8, lin)); lk = V(F.x, 1.22, F.z); fov = 34; }
    else if (cam === 'orbit') { const a = lerp(-0.85, 0.6, kk), r = two ? 7.4 : 5.6; cp = V(C.x + sin(a) * r, lerp(1.3, 1.9, kk), C.z + cos(a) * r); lk = V(C.x, 1.0, C.z); fov = 38; }
    else if (cam === 'low') { const G = two && P.talk.length && !P.cine.lowSolo ? C : F, d = two ? 1.9 : 0; cp = V(G.x + lerp(-1.0, -0.4, kk), lerp(0.18, 0.5, kk), G.z + lerp(4.9, 4.2, kk) + d); lk = V(G.x, 1.15, G.z); fov = 42; }
    else if (cam === 'track') { const x = C.x + lerp(-3.2, 3.2, lin); cp = V(x, 1.25, C.z + (two ? 6.2 : 5.0)); lk = V(C.x + (x - C.x) * 0.25, 1.0, C.z); fov = 36; }
    else { cp = V(C.x + lerp(0.5, -0.1, lin), 1.55, C.z + (two ? 7.8 : 5.6) + lin * 0.9); lk = V(C.x, 1.0, C.z); fov = two ? 44 : 40; }   // wide
    cp.x += 0.02 * sin(t * 1.9) + 0.012 * sin(t * 5.1); cp.y += 0.016 * sin(t * 2.3 + 1) + 0.01 * sin(t * 6.7);   // camera a l'epaule : leger tremblement
    camera.position.copy(cp); camera.lookAt(lk); camera.fov = fov; camera.aspect = cw / ch;
    camera.setViewOffset(cw, ch, 0, ch * 0.075, cw, ch);   // le sujet remonte : il reste libre sous lui pour les sous-titres
    camera.updateProjectionMatrix();
    const vh = 2 * Math.tan(fov * PI / 360) * 0.5;   // taille des plans colles a la camera (a 0,5 de distance)
    vig.scale.set(vh * camera.aspect * 1.25, vh * 1.25, 1); fade.scale.set(vh * camera.aspect * 1.4, vh * 1.4, 1);
    fade.material.opacity = max(1 - ease(t / 0.35), ease((t - (sb.duration - 0.45)) / 0.4), lt < 0.09 && idx > 0 ? 0.55 * (1 - lt / 0.09) : 0);
    renderer.render(scene, camera);
    hud.update(t, shot);
  }
  return { renderAt, resize, ready };
}
