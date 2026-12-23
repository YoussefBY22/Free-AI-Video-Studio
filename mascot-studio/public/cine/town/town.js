// Decor « town » du moteur cine : une ville miniature vue d'en haut, en tilt-shift (flou en bande, couleurs saturees,
// soleil franc triche par plan, time-lapse qui saccade, voitures, pietons, train). Pour les plans d'ensemble et les ouvertures.
// Modules repris de lemo-opuscar (tilt-shift, MIT, voir CREDITS.txt) ; ce fichier est le raccord avec notre moteur.
//
// Plan dans un script cine :  [town | clock 7:40 | speed 24 | view oblique park | music wonder 0.4]
//   view : wide | oblique | topdown | dive | rise | track | street  (+ un lieu : center | park | station | sign | avenue | x,z)
//   speed : vitesse du temps (1 = temps reel, 24 = time-lapse) ; clock : heure de depart du plan (6:00 a 9:00 = lever du soleil)
import * as THREE from 'three';
import { makePost } from './post.js';
import { buildCity, RAIL, CURB, POND, SIGN } from './city.js';
import { makeSky } from './sky.js';
import { LANES, lightState, simulate, sampleSim, laneWorld, laneYaw, makeFleet, makeTrails, makeWalkers } from './traffic.js';
import { makeTrain } from './train.js';
import { hash } from './lib.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const eio = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const PLACES = { crossing: [7, 30], sidewalk: [-8, 14], center: [0, 0], park: [POND.x, POND.z], station: [0, (RAIL.zB + RAIL.pz0) / 2], sign: [SIGN.x, SIGN.z], avenue: [0, -60], market: [-90, 60] };
export const VIEWS = ['wide', 'oblique', 'topdown', 'dive', 'rise', 'track', 'street'];

// heure du plan (secondes apres 6:00) : clock explicite, sinon d'apres le moment de la journee
function clock0(p) {
  if (p.clock != null) return p.clock;
  return { night: -2400, dawn: 500, dusk: 700, day: 9000 }[p.time || 'day'] ?? 9000;
}

export function createTown(renderer, w, h, plans, { draft = false, sign = null } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, w / h, 1, 12000);   // video verticale : focale plus large que le 16:9 d'origine
  const post = makePost(renderer, scene, camera, w, h, { ssaa: draft ? 1 : 2, ao: !draft, aoRadius: 2.5, aoThickness: 3, aoScale: 1.4, aoAmt: 0.75 });
  post.bloom.strength = 0.22; post.bloom.threshold = 1.1; post.bloom.radius = 0.5;
  const city = buildCity(scene, { sign });
  {   // l'enseigne sur le toit d'un immeuble moyen, face a la grande avenue (repris de la demo d'origine)
    const cand = city.bl.filter((b) => b.x1 > -17 && b.x1 < -12 && b.z0 > -175 && b.z1 < -12 && b.h > 13 && b.h < 32 && (b.z1 - b.z0) > 12).sort((a2, b2) => (b2.z1 - b2.z0) * 2 + b2.h - ((a2.z1 - a2.z0) * 2 + a2.h));
    const bb = cand[0] || { x0: -40, x1: -16, z0: -40, z1: -20, h: 20 };
    const g = city.sign.g; g.scale.setScalar(0.62); g.rotation.y = Math.PI / 2; g.position.set(bb.x1 - 3, bb.h + 2.4, (bb.z0 + bb.z1) / 2);
    PLACES.sign = [bb.x1 + 8, (bb.z0 + bb.z1) / 2];
  }
  const sky = makeSky(scene, renderer);
  const fleet = makeFleet(scene), trails = makeTrails(scene), walkers = makeWalkers(scene, city), train = makeTrain(scene);
  // une seule simulation de circulation, qui couvre toutes les heures des plans « town »
  let c0 = Infinity, c1 = -Infinity;
  for (const s of plans) { const p = s.plan; if (p.set !== 'town') continue; const a = clock0(p), b = a + (s.end - s.start) * (p.speed || 1); c0 = Math.min(c0, a); c1 = Math.max(c1, b); }
  if (!isFinite(c0)) { c0 = 0; c1 = 60; }
  const dens = (T) => (T < 300 ? 0.025 : T < 3600 ? 0.08 : 0.13);
  const SIM = simulate({ t0: c0, t1: c1 + 4, warm: 400, dt: 0.25, seed: 5, rate: (L, T) => (L.main ? 1.7 : 1) * dens(T) * (L.axis === 'x' ? 1.1 : 1) });
  let smp = [];
  const tmpV = new THREE.Vector3();

  function camFor(p, k, focus) {   // k = avancement du plan (0..1)
    const [fx, fz] = focus, F = V(fx, 2, fz), v = p.view || 'oblique';
    let pos, look = F.clone(), fov = 46, band = { y: 0.5, w: 0.07, amp: 28, mix: 0.5, tilt: 0, pow: 1.3 }, aper = 6000, span = 260;
    if (v === 'wide') { pos = F.clone().add(V(-30 + 60 * k, 260, 210)); fov = 44; band.w = 0.08; span = 380; }
    else if (v === 'oblique') { pos = F.clone().add(V(-70 + 40 * eio(k), 150, 110).multiplyScalar(lerp(1.06, 0.94, eio(k)))); fov = 40; }
    else if (v === 'topdown') { const a = 0.35 * k; pos = F.clone().add(V(Math.sin(a) * 0.01, 230, Math.cos(a) * 0.01)); camera.up.set(Math.sin(a), 0, -Math.cos(a)); fov = 46; band.w = 0.1; }
    else if (v === 'dive') {   // de haut en bas jusqu'a hauteur d'acteur, avec une rampe de vitesse
      const u = eio(k), hgt = lerp(240, 4.5, u), back = lerp(160, 14, u);
      pos = F.clone().add(V(-back * 0.45, hgt, back)); look = F.clone().add(V(0, lerp(0, 1.2, u), 0)); fov = lerp(42, 52, u); band.w = lerp(0.07, 0.035, u); aper = lerp(6000, 900, u); span = lerp(260, 60, u);
    }
    else if (v === 'rise') { const u = eio(k), hgt = 14 * Math.pow(60, u); pos = F.clone().add(V(-0.3 * hgt, hgt, 0.45 * hgt + 6)); fov = 46; band.w = lerp(0.04, 0.09, u); span = clamp(hgt * 1.4, 80, 900); }
    else if (v === 'track') { pos = F.clone().add(V(-120 + 240 * k, 140, 110)); look = F.clone().add(V(-120 + 240 * k, 0, 0)); fov = 40; }
    else if (v === 'street') { pos = F.clone().add(V(-6 + 3 * k, 2.3, 12)); look = F.clone().add(V(0, 1.4, 0)); fov = 50; band.w = 0.05; aper = 600; span = 60; }
    if (v !== 'topdown') camera.up.set(0, 1, 0);
    return { pos, look, fov, band, aper, span, follow: F };
  }

  function render(t, shot, p, fade = 0) {
    const lt = t - shot.start, k = clamp(lt / Math.max(0.5, shot.end - shot.start));
    const speed = p.speed || 1;
    const tq = speed > 2 ? Math.floor(lt * 8) / 8 : lt;   // time-lapse : le monde saccade a 8 images/s, la camera reste fluide
    const clock = clock0(p) + tq * speed;
    const focus = p.place || PLACES.center;
    const C = camFor(p, k, focus);
    camera.position.copy(C.pos); camera.lookAt(C.look); camera.fov = C.fov; camera.aspect = w / h; camera.updateProjectionMatrix();
    const S = sky.apply(clock, C.look, C.span, { az: p.az ?? 140, fog: 0.00022 * clamp(300 / C.pos.y, 0.12, 1) });
    const night = S.night;
    city.headMat.color.setRGB(1, 0.62, 0.3).multiplyScalar(0.25 + 6 * night); city.poolMat.opacity = night * 0.2;
    const cG = new THREE.Color(0.1, 1.6, 0.5), cY = new THREE.Color(1.8, 1, 0.1), cR = new THREE.Color(1.8, 0.1, 0.08), m4 = new THREE.Matrix4(), I = 0.9 + 1.5 * night;
    city.tlights.forEach((L, i) => { const s = lightState(L.X, L.Z, L.face === 'ns', clock); m4.makeTranslation(L.x, 5.3, L.z); city.tlamp.setMatrixAt(i, m4); city.tlamp.setColorAt(i, (s === 0 ? cG : s === 1 ? cY : cR).clone().multiplyScalar(I)); });
    city.tlamp.count = city.tlights.length; city.tlamp.instanceMatrix.needsUpdate = true; if (city.tlamp.instanceColor) city.tlamp.instanceColor.needsUpdate = true;
    if (city.craneArm) city.craneArm.rotation.y = Math.sin(clock / 400) * 1.6 + clock / 900;
    fleet.begin(); fleet.setNight(night); trails.begin(); walkers.begin();
    const hgt = C.pos.y, trailI = night * 2.2, tw = Math.max(1, hgt / 240);
    smp = sampleSim(SIM, clock, smp);
    const R = clamp(hgt * 4, 160, 1400);
    for (const { c, s, v } of smp) {
      const L = LANES[c.lane]; laneWorld(L, s - c.len / 2, tmpV);
      if (Math.abs(tmpV.x - C.look.x) > R || Math.abs(tmpV.z - C.look.z) > R) continue;
      fleet.put(tmpV.x, tmpV.z, laneYaw(L), c.type, c.col, 0, c.hero, true, v < 0.6);
      if (trailI > 0.02) { const a = laneWorld(L, Math.max(0, s - 40)); trails.ribbon([[a.x, a.z], [tmpV.x, tmpV.z]], 'head', trailI, tw); }
    }
    for (const pr of city.props) fleet.put(pr.x, pr.z, pr.ry, pr.type === 'truck' ? 'truck' : 'car', pr.col || ['#f4f4f0', '#2a2d33', '#c9ccd0', '#1f4e9c', '#b8272c', '#8a8f96'][Math.floor(hash(pr.x * 3 + pr.z) * 6)], CURB, false, false);
    fleet.end(night); trails.end();
    if (hgt < 700) walkers.sidewalks(clock, { x: C.look.x, z: C.look.z, r: Math.min(420, 120 + hgt) });
    walkers.end();
    train.place(-700 + ((clock * 16) % 1500), RAIL.zB);
    if (city.sign) city.sign.letters.forEach((l) => { l.m.material.opacity = 1; l.m.material.color.copy(l.col).multiplyScalar(1.6 + 1.2 * night); });
    // flou tilt-shift : la bande nette suit le sujet
    const d = post.dof; d.aper = C.aper; d.maxCoc = 24;
    const pr = C.follow.clone().project(camera); C.band.y = clamp((pr.y + 1) / 2, 0.25, 0.75);
    d.focus = C.pos.distanceTo(C.follow); Object.assign(d.band, C.band);
    const G = post.grade.uniforms; G.expo.value = S.expo * 1.08; G.sat.value = 1.55 - 0.25 * night; G.contrast.value = 0.42; G.warm.value = 0.38 * (1 - night); G.fade.value = 1 - fade;
    post.composer.render();
    return { clock, speed };
  }
  function setSize(W2, H2) { w = W2; h = H2; post.composer.setSize(W2, H2); }
  return { scene, camera, render, setSize };
}
