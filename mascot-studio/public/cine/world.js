// Monde 3D du style cine : Maple Court (appartement 4e etage), Main Street, banque, zombies, evenements.
// Tout est une fonction pure de (t, state) : aucun Math.random, aucune horloge.
// ATTENTION camera : prevoir camera.far >= 500 (le ciel et la ville lointaine s'y adaptent ; le ciel force far a 700 s'il est plus petit).
import { THREE, Merger, stdMat, signTexture, clamp, lerp, sstep, V, ev } from './world_util.js';
import { buildApartment, FLOOR, bang, bangLevel } from './world_apt.js';
import { buildCity, ST, windowGrid } from './world_city.js';
import { buildFx, impactTime, BANK_HIT } from './world_fx.js';

const TIME = {
  day:   { top: '#5aa2ea', hor: '#cfe6f4', bot: '#8a96a0', fog: '#cde2ee', fogN: 70, fogF: 330, hemiS: '#d6e8ff', hemiG: '#8a7e72', hemiI: 1.5, sunC: '#fff1d6', sunI: 3.4, sun: [-18, 40, -26], stars: 0, spot: 26, fill: 4 },
  dusk:  { top: '#2b3b78', hor: '#ff9a5e', bot: '#5a3f4a', fog: '#c98168', fogN: 45, fogF: 260, hemiS: '#9ab0f0', hemiG: '#6a4a4a', hemiI: 1.05, sunC: '#ff8c4a', sunI: 3.0, sun: [-22, 14, -42], stars: 0.25, spot: 50, fill: 9 },
  night: { top: '#030720', hor: '#1a2650', bot: '#0b0e1c', fog: '#0f1736', fogN: 30, fogF: 230, hemiS: '#4a60b0', hemiG: '#1a1626', hemiI: 0.75, sunC: '#8fa8ff', sunI: 1.1, sun: [-20, 40, -25], stars: 1, spot: 68, fill: 13 },
};
const CITYMOD = {
  calm:  { fogMix: null, k: 1 },
  smoke: { fogMix: ['#8d8a88', 0.4], k: 0.8, horMix: ['#a89e98', 0.35] },
  chaos: { fogMix: ['#a2602f', 0.5], k: 0.6, horMix: ['#d9702e', 0.5], topMix: ['#3a2a30', 0.4] },
  // doom reste lisible : ciel rouge mais la rue et les zombies doivent se voir (retour du 20/11)
  doom:  { fogMix: ['#8f3a1e', 0.55], k: 0.8, horMix: ['#ff6a2e', 0.7], topMix: ['#4a1a12', 0.7], sunC: '#ff8a4a', sunY: 18, stars: 0 },
};

const SKY_VS = 'varying vec3 vD; void main(){ vD = position; vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; }';
const SKY_FS = `varying vec3 vD; uniform vec3 uTop, uHor, uBot, uSunC, uSunD; uniform float uStars, uGlow;
float h31(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){ vec3 d = normalize(vD); float h = d.y;
  vec3 c = h > 0.0 ? mix(uHor, uTop, pow(h, 0.55)) : mix(uHor, uBot, pow(-h, 0.35));
  float s = max(dot(d, normalize(uSunD)), 0.0); c += uSunC * (pow(s, 24.0) * 0.55 + pow(s, 4.0) * 0.18) * uGlow;
  if (uStars > 0.01 && h > 0.04) { vec3 g = floor(d * 170.0); float r = h31(g); if (r > 0.9965) c += vec3(1.0) * uStars * (r - 0.9965) * 220.0 * smoothstep(0.04, 0.3, h); }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildWorld(scene, opts = {}) {
  const quality = opts.quality === 'draft' ? 'draft' : 'final', fin = quality === 'final';
  const ctx = { quality, cityM: new Merger(), winSlots: [], signTex: signTexture };
  const root = new THREE.Group(); root.name = 'cine-world'; scene.add(root);

  const apt = buildApartment(root, ctx);
  const city = buildCity(root, ctx);
  const cityMesh = ctx.cityM.build(windowGrid(stdMat({ roughness: 0.85 }), 1)); cityMesh.name = 'city-static'; root.add(cityMesh);
  const fx = buildFx(root, ctx);

  // ---- ciel ----
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uBot: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3(-0.4, 0.5, -0.7) }, uStars: { value: 0 }, uGlow: { value: 1 } },
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), skyMat); sky.renderOrder = -1000; sky.frustumCulled = false; sky.name = 'sky';
  sky.onBeforeRender = (renderer, sc, camera) => { if (camera.far < 700) { camera.far = 700; camera.updateProjectionMatrix(); } sky.position.copy(camera.position); sky.scale.setScalar(camera.far * 0.9); sky.updateMatrixWorld(); };
  root.add(sky);
  scene.fog = new THREE.Fog('#cde2ee', 60, 300);

  // ---- lumieres ----
  const hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1); root.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d6', 3); sun.castShadow = true;
  sun.shadow.mapSize.set(fin ? 2048 : 1024, fin ? 2048 : 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 34, bottom: -16, near: 1, far: 150 });
  sun.target.position.set(0, 6, -12); root.add(sun, sun.target);
  const { spot, fill, deskLamp } = apt.lights; deskLamp.visible = false;
  const pol1 = new THREE.PointLight('#ff2a2a', 0, 34, 1.3), pol2 = new THREE.PointLight('#2a6bff', 0, 34, 1.3), winFx = new THREE.PointLight('#ff7a2a', 0, 12, 1.4), impactL = new THREE.PointLight('#ffb060', 0, 160, 1.0);
  winFx.position.set(0.8, FLOOR + 2.4, -3.0); impactL.position.copy(BANK_HIT); root.add(pol1, pol2, winFx, impactL);

  const anchors = Object.assign({}, apt.anchors, {
    'street-high': V(0.8, 6, -12), street: V(0.8, 1.8, -13), bank: BANK_HIT.clone(), skyline: V(-20, 75, -110),
    'hall-end': V(6.5, FLOOR + 1.7, 6.4), 'hall-far': V(6.5, FLOOR + 1.7, -3.1), 'neighbor-door': V(8.15, FLOOR + 1.5, 4.8), 'far-door': V(8.15, FLOOR + 1.5, -2.2),
    'street-left': V(-45, 2, -13), 'street-right': V(45, 2, -13), entrance: V(0, 2, -6), 'collapse': V(-39.5, 10, -29),
  });
  const marks = Object.assign({}, apt.marks, {
    street: { pos: V(0.8, 0, -9), facing: 0 },
    // couloir : bout du couloir (dos au mur du fond), devant la porte du voisin (4C, pres du bout), cote escalier
    'hall-end': { pos: V(5.7, FLOOR, 6.1), facing: Math.PI }, 'neighbor': { pos: V(7.45, FLOOR, 4.6), facing: Math.PI }, 'hall-far': { pos: V(6.5, FLOOR, -2.6), facing: 0 }, 'hall-mid': { pos: V(6.5, FLOOR, 3.4), facing: Math.PI }, sidewalk: { pos: V(-6, 0.16, -5.2), facing: Math.PI / 2 }, entrance: { pos: V(0, 0.4, -5.3), facing: Math.PI },
  });

  // ---- arriere-plan vivant (couche 3) : nuages qui derivent, oiseaux qui traversent ----
  const cloudM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, fog: false, depthWrite: false }), 90);
  const CL = []; for (let i = 0; i < 18; i++) { const h = (k) => (Math.sin(i * 91.7 + k * 13.1) * 43758.5) % 1; const a = Math.abs; CL.push({ x: -260 + 520 * a(h(1)), y: 70 + 40 * a(h(2)), z: -320 + 180 * a(h(3)) - (i % 3 === 0 ? 0 : 0), s: 9 + 9 * a(h(4)), v: 1.2 + 1.5 * a(h(5)) }); }
  cloudM.frustumCulled = false; cloudM.renderOrder = -900; root.add(cloudM);
  const birdGeo = new THREE.BufferGeometry(); birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.9, 0.25, -0.15, -0.9, 0.25, 0.15, 0, 0, 0, 0.9, 0.25, 0.15, 0.9, 0.25, -0.15], 3));
  const birds = new THREE.InstancedMesh(birdGeo, new THREE.MeshBasicMaterial({ color: '#2a2a33', side: THREE.DoubleSide }), 14); birds.frustumCulled = false; root.add(birds);
  const dmy = new THREE.Object3D();
  function updateSky(t, st) {
    const clear = st.city === 'calm' || st.city === 'smoke';
    cloudM.visible = st.city !== 'doom'; cloudM.material.color.set(st.city === 'calm' ? (st.time === 'day' ? '#ffffff' : '#c8a0a0') : '#9a9490');
    let n = 0;
    for (const c of CL) { const x = ((c.x + c.v * t + 280) % 560 + 560) % 560 - 280;
      for (let k = 0; k < 5; k++) { dmy.position.set(x + (k - 2) * c.s * 0.7, c.y + Math.sin(k * 2.1) * c.s * 0.18, c.z + Math.cos(k * 1.7) * c.s * 0.3); const s = c.s * (0.6 + 0.4 * Math.abs(Math.sin(k * 1.3 + c.s))); dmy.scale.set(s * 1.4, s * 0.45, s); dmy.updateMatrix(); cloudM.setMatrixAt(n++, dmy.matrix); } }
    cloudM.count = n; cloudM.instanceMatrix.needsUpdate = true;
    birds.visible = clear && st.time !== 'night'; let b = 0;
    if (birds.visible) for (let i = 0; i < 14; i++) { const g = i < 7 ? 0 : 1, row = i % 7; const span = 260, x = ((g ? 140 : -120) + (g ? -1 : 1) * 7 * t + 300) % span - 130;
      dmy.position.set(x - (g ? -1 : 1) * Math.abs(row - 3) * 1.6, (g ? 44 : 34) + Math.sin(t * 0.7 + row) * 0.6, (g ? -70 : -48) + (row - 3) * 1.4); dmy.rotation.set(0, g ? Math.PI : 0, 0);
      const fl = 0.6 + 0.4 * Math.sin(t * 9 + row * 1.3); dmy.scale.set(1.2, fl * 1.4, 1.2); dmy.updateMatrix(); birds.setMatrixAt(b++, dmy.matrix); }
    birds.count = b; birds.instanceMatrix.needsUpdate = true;
  }

  const cc = new THREE.Color(), cc2 = new THREE.Color();
  const mix = (a, b, k) => cc.set(a).lerp(cc2.set(b), k).clone();
  function interiorLight(t, state) {
    state = state || {}; const c = state.city || 'calm', ph = Math.floor(t * 5) % 2, fl = fx.flash(t, state);
    let color = new THREE.Color('#000000'), intensity = 0;
    // Securite des yeux (epilepsie photosensible) : jamais plus de 3 eclats par seconde, variations douces, pas de flash plein ecran
    const slow = 0.5 + 0.5 * Math.sin(t * 2.4);
    if (c === 'smoke') { color.set('#ff2a2a').lerp(new THREE.Color('#2a6bff'), slow); intensity = 0.3; }
    else if (c === 'chaos') { color.set('#ff7a2a').lerp(new THREE.Color('#5a6bff'), 0.25 * slow); intensity = 0.42 + 0.06 * Math.sin(t * 5); }
    else if (c === 'doom') { color.set('#ff5a2a'); intensity = 0.5 + 0.06 * Math.sin(t * 4); }
    if (fl > 0.01) { color.lerp(new THREE.Color('#ffd9a0'), clamp(fl)); intensity += fl * 0.6; }
    return { color, intensity };
  }

  function update(t, state) {
    state = state || {}; state.events = state.events || [];
    const time = TIME[state.time] ? state.time : 'day', cityS = CITYMOD[state.city] ? state.city : 'calm';
    const st = { ...state, time, city: cityS };
    const P = TIME[time], M = CITYMOD[cityS];
    // ciel + brouillard
    const top = new THREE.Color(P.top), hor = new THREE.Color(P.hor), fogc = new THREE.Color(P.fog);
    if (M.topMix) top.lerp(cc.set(M.topMix[0]), M.topMix[1]); if (M.horMix) hor.lerp(cc.set(M.horMix[0]), M.horMix[1]); if (M.fogMix) fogc.lerp(cc.set(M.fogMix[0]), M.fogMix[1]);
    const sunDir = new THREE.Vector3(...P.sun); if (M.sunY) sunDir.y = M.sunY;
    skyMat.uniforms.uTop.value.copy(top); skyMat.uniforms.uHor.value.copy(hor); skyMat.uniforms.uBot.value.copy(fogc).multiplyScalar(0.7);
    skyMat.uniforms.uSunC.value.set(M.sunC || P.sunC); skyMat.uniforms.uSunD.value.copy(sunDir); skyMat.uniforms.uStars.value = M.stars !== undefined ? M.stars : P.stars * (cityS === 'calm' ? 1 : 0.6); skyMat.uniforms.uGlow.value = time === 'night' ? 0.3 : 1;
    scene.fog.color.copy(fogc); scene.fog.near = P.fogN * (cityS === 'doom' ? 0.6 : 1); scene.fog.far = P.fogF * (cityS === 'doom' ? 0.7 : cityS === 'chaos' ? 0.85 : 1);
    // lumieres
    hemi.color.set(P.hemiS); hemi.groundColor.set(P.hemiG); hemi.intensity = P.hemiI * (cityS === 'calm' ? 1 : 0.85);
    if (M.fogMix) { hemi.color.lerp(cc.set(M.fogMix[0]).lerp(cc2.set('#ffffff'), 0.3), M.fogMix[1] * 0.5); }
    sun.color.set(M.sunC || P.sunC); sun.intensity = P.sunI * M.k; sun.position.copy(sun.target.position).addScaledVector(sunDir.normalize(), 70);
    spot.intensity = P.spot; fill.intensity = P.fill;
    // evenements / sous-modules
    apt.update(t, st); city.update(t, st); fx.update(t, st);
    // gyrophares
    const phase = Math.floor(t * 6), pc = city.police;
    const p1 = pc.activeS ? pc.S : pc.activeA ? pc.A : null, p2 = pc.activeB ? pc.B : null;
    pol1.intensity = p1 ? 38 : 0; if (p1) { pol1.position.copy(p1); pol1.color.set(phase % 2 ? '#2a6bff' : '#ff2a2a'); }
    pol2.intensity = p2 ? 38 : 0; if (p2) { pol2.position.copy(p2); pol2.color.set((phase + 1) % 2 ? '#2a6bff' : '#ff2a2a'); }
    // lumiere de la fenetre (incendie, gyrophares, explosion)
    const il = interiorLight(t, st); winFx.color.copy(il.color); winFx.intensity = il.intensity * 20;
    const fl = fx.flash(t, st), eh = ev(st, 'heli', t), burning = eh && t > impactTime(eh) + 0.3;
    impactL.intensity = fl * 170 + (burning ? 12 + 2 * Math.sin(t * 5) : 0); impactL.color.set(fl > 0.3 ? '#ffe0a0' : '#ff8a3a');
    updateSky(t, st);
  }

  function shake(t, state) {
    state = state || {}; state.events = state.events || []; let s = 0;
    const eh = ev(state, 'heli', t); if (eh) { const a = t - impactTime(eh); if (a >= 0 && a < 1.2) s = Math.max(s, Math.pow(1 - a / 1.2, 1.3) * sstep(0, 0.04, a)); }
    const ec = ev(state, 'collapse', t); if (ec) { const a = t - ec.t0; if (a >= 0 && a < 3.8) s = Math.max(s, 0.5 * sstep(0, 0.3, a) * (1 - sstep(2.5, 3.8, a))); }
    const ek = ev(state, 'doorbreak', t), eb = ev(state, 'doorbang', t);
    if (ek) { const a = t - ek.t0; if (a < 0.8) s = Math.max(s, 0.75 * Math.pow(1 - a / 0.8, 1.5)); }
    else if (eb) { const lv = bangLevel(state, eb); s = Math.max(s, (lv >= 2 ? 0.4 : 0.25) * bang(t, eb.t0, lv).env); }
    const eg = ev(state, 'glass', t); if (eg) { const a = t - eg.t0; if (a < 0.25) s = Math.max(s, 0.12 * (1 - a / 0.25)); }
    return clamp(s);
  }

  // volumes ou la camera doit rester quand elle filme quelqu'un a l'interieur (le director s'y tient)
  // (jusqu'a 25 cm des murs : on recule au maximum dans la piece, plutot que de traverser les murs)
  // couloir du 4e (ep. 2) : la camera y reste aussi, sans traverser ses murs
  const rooms = [{ name: 'apartment', min: new THREE.Vector3(-4.25, 12.3, -3.25), max: new THREE.Vector3(4.25, 15.5, 3.25) },
    { name: 'hall', min: new THREE.Vector3(5.1, 12.3, -3.25), max: new THREE.Vector3(8.0, 15.5, 6.7) }];
  // obstacles de la rue (09/12 : Dex traversait le poteau de l'auvent de Maple Court) : poteaux de l'auvent, lampadaires du trottoir
  const STREET_OBS = [[-1.6, -5.5, "poteau de l'auvent"], [1.6, -5.5, "poteau de l'auvent"]];
  for (let x = -56; x <= 49; x += 14) STREET_OBS.push([x, -6.7, 'lampadaire'], [x + 7, -19.3, 'lampadaire']);
  for (let k = 0; k < STREET_OBS.length; k++) { const [x, z, name] = STREET_OBS[k]; STREET_OBS[k] = { name, x0: x - 0.25, z0: z - 0.25, x1: x + 0.25, z1: z + 0.25, y0: 0, y1: 4.6 }; }
  // objets que la camera ne doit pas avoir devant l'objectif / dans lesquels elle ne doit pas entrer
  const blockers = [apt.group, cityMesh, city.group];
  return { anchors, marks, wild: apt.wild, rooms, blockers, obstacles: [...apt.obstacles, ...STREET_OBS], cars: ctx.carRects, update, shake, interiorLight, root };
}
