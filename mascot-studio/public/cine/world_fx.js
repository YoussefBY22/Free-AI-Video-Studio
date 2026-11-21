// Effets et foule : flammes en blocs, fumee, cendres, poussiere de porte, helicoptere, explosion, effondrement, passants et zombies (InstancedMesh).
import { THREE, Merger, stdMat, glowMat, rng, hash, clamp, lerp, sstep, V, ev, evAll, makeInstanced, setInst, unitBox, _o } from './world_util.js';
import { ST } from './world_city.js';
import { FLOOR, DOOR, bangTimes } from './world_apt.js';

export const BANK_HIT = V(ST.bankX - 1.5, 11, -16);
export const impactTime = (e) => (e.at !== undefined && e.at !== null ? e.at : e.t0 + 4);
const CITY_N = { calm: 0, smoke: 1, chaos: 2, doom: 3 };
const GRAV = 16;

export function buildFx(scene, ctx) {
  const q = ctx.quality, group = new THREE.Group(); group.name = 'fx'; scene.add(group);
  const cm = new THREE.Color(), cm2 = new THREE.Color();
  const FIRE_COLS = ['#ffe08a', '#ffc24a', '#ff9a2a', '#ff5a14', '#c2260c', '#4a1a12'].map((c) => new THREE.Color(c));
  const fireCol = (p, out) => { const k = clamp(p) * (FIRE_COLS.length - 1), i = Math.min(FIRE_COLS.length - 2, Math.floor(k)); return out.copy(FIRE_COLS[i]).lerp(FIRE_COLS[i + 1], k - i); };

  // ================= flammes (cubes qui montent, tournent, rapetissent) =================
  const NFP = 20, MAXF = 16;
  const fire = makeInstanced(unitBox(0.25), new THREE.MeshBasicMaterial({ color: '#fff' }), MAXF * NFP, false); group.add(fire);   // tone mapping garde : pas de blanc qui brule l'image
  const FIRES = [   // minState : 2 chaos, 3 doom ; bank = apres l'impact
    { x: JAM_X(0), y: 1.4, z: -11.6, s: 1.3, min: 2 }, { x: JAM_X(2), y: 1.4, z: -11.8, s: 1.2, min: 2 }, { x: JAM_X(4), y: 1.4, z: -12.3, s: 1.3, min: 3 },
    { x: -18, y: 11, z: -22.5, s: 2.2, min: 2 }, { x: 30, y: 14.5, z: -22.5, s: 2.4, min: 3 }, { x: -52, y: 8, z: -22.5, s: 2.0, min: 3 }, { x: -30, y: 12.5, z: -4.3, s: 2.0, min: 2 }, { x: 40, y: 9, z: -4.3, s: 2.2, min: 3 },
    { x: 8, y: 1.4, z: -11.8, s: 1.3, min: 3 }, { x: -9, y: 0.5, z: -13.8, s: 1.1, min: 3 },
    { x: ST.bankX - 1.5, y: 9.2, z: -16, s: 2.6, bank: true }, { x: ST.bankX + 3, y: 15.6, z: -22, s: 2.8, bank: true }, { x: ST.bankX + 3, y: 15.6, z: -11, s: 2.4, bank: true },
  ];
  FIRES.push({ x: 49.2, y: 1.6, z: -8.9, s: 1.1, bank: true });   // la voiture ecrasee prend feu
  function JAM_X(i) { return [-22, -9, 8, 18, 28][i]; }
  function updateFire(t, state, tImp) {
    let n = 0; const cs = CITY_N[state.city || 'calm'];
    for (let si = 0; si < FIRES.length; si++) {
      const f = FIRES[si]; let on = f.bank ? (tImp !== null && t >= tImp + 0.3) : cs >= f.min; if (!on) continue;
      const grow = f.bank ? sstep(0, 2.0, t - tImp - 0.3) : 1;
      for (let j = 0; j < NFP; j++) {
        const hj = hash(si * 17 + j * 3.3), ph = ((t * (0.9 + 0.5 * hash(j + si)) + hj) % 1 + 1) % 1;
        const rise = Math.pow(ph, 0.8) * f.s * 2.6 * grow, sway = Math.sin(ph * 7 + j * 1.9 + si) * f.s * 0.32 * (0.4 + ph);
        const sz = f.s * 0.62 * Math.pow(1 - ph, 0.55) * (0.55 + 0.7 * hash(j * 5 + si)) * (0.35 + 0.65 * grow);
        const ang = t * (2 + hj * 3) + j;
        setInst(fire, n, f.x + sway + (hash(j + 40) - 0.5) * f.s * 0.8, f.y + rise, f.z + Math.cos(ph * 5 + j) * f.s * 0.3 + (hash(j + 80) - 0.5) * f.s * 0.5, ang, sz, sz, sz, ang * 0.7, ang * 0.5);
        fire.setColorAt(n, fireCol(ph * 0.95 + 0.04, cm)); n++;
      }
    }
    fire.count = n; fire.instanceMatrix.needsUpdate = true; if (fire.instanceColor) fire.instanceColor.needsUpdate = true;
  }

  // ================= fumee =================
  const MAXS = 14, NSP = 26;
  const smoke = makeInstanced(unitBox(0.3), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.55, depthWrite: false }), MAXS * NSP, false); group.add(smoke);
  const COLS = [[-60, -70, 3], [-15, -90, 2], [35, -78, 3], [85, -60, 2], [-95, -45, 3], [10, -110, 3], [-130, -80, 3], [70, -100, 2], [-40, -60, 2]];   // colonnes lointaines : x, z, min state
  function updateSmoke(t, state, tImp, tCol) {
    const cs = CITY_N[state.city || 'calm']; let n = 0;
    const src = [];
    COLS.forEach(([x, z, min], i) => { const lim = [1, 1, 1, 2, 2, 2, 3, 3, 3][i]; if (cs >= lim) src.push({ x, y: 0, z, H: 70, S: 2.2, per: 15, t0: -1e9, dark: 0.12 + 0.06 * i % 3, i }); });
    FIRES.forEach((f, i) => { if (f.bank ? tImp !== null && t >= tImp + 0.3 : cs >= f.min) src.push({ x: f.x, y: f.y + f.s, z: f.z, H: 26, S: f.s * 0.9, per: 9, t0: f.bank ? tImp + 0.3 : -1e9, dark: 0.1, i: 30 + i }); });
    if (tImp !== null && t >= tImp) src.push({ x: BANK_HIT.x, y: BANK_HIT.y, z: BANK_HIT.z, H: 80, S: 3.2, per: 13, t0: tImp, dark: 0.08, i: 60 });
    if (tCol !== null && t >= tCol) src.push({ x: -39.5, y: 2, z: -29, H: 26, S: 4.2, per: 8, t0: tCol + 0.5, dark: 0.35, i: 61 });
    for (const s of src.slice(0, MAXS)) {
      for (let j = 0; j < NSP; j++) {
        const age = t - s.t0 - hash(s.i * 9 + j * 1.7) * s.per; if (age < 0) continue;
        const ph = ((age / s.per) % 1 + 1) % 1, size = s.S * (0.9 + ph * 3.4) * (0.7 + 0.6 * hash(j + s.i)), rot = ph * 2 + j;
        const wind = 0.5 + 0.4 * hash(s.i);
        setInst(smoke, n, s.x + ph * s.H * 0.28 * wind + Math.sin(ph * 5 + j + s.i) * size * 0.35, s.y + ph * s.H, s.z + Math.cos(ph * 4 + j) * size * 0.3, rot, size, size * 0.9, size, rot * 0.5, rot * 0.3);
        const g = s.dark + ph * 0.28 + 0.05 * hash(j); smoke.setColorAt(n, cm.setRGB(g, g * 0.97, g * 0.95)); n++;
      }
    }
    smoke.count = n; smoke.instanceMatrix.needsUpdate = true; if (smoke.instanceColor) smoke.instanceColor.needsUpdate = true;
  }

  // ================= cendres / poussiere flottante (Points seedes) =================
  const NA = q === 'final' ? 900 : 300, ashGeo = new THREE.BufferGeometry();
  const ashPos = new Float32Array(NA * 3), ashCol = new Float32Array(NA * 3), ashBase = [];
  for (let i = 0; i < NA; i++) ashBase.push({ x: -45 + 90 * hash(i * 1.3), y: 36 * hash(i * 2.7 + 1), z: -42 + 52 * hash(i * 3.9 + 2), ph: 6.283 * hash(i * 5.1), v: 0.4 + 1.1 * hash(i * 7.3), e: hash(i * 11.7) < 0.28 });
  ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPos, 3)); ashGeo.setAttribute('color', new THREE.BufferAttribute(ashCol, 3));
  // Regle (retour du 20/11) : pas de « neige » de carres blancs. Particules rondes, petites, seulement dehors et seulement
  // quand il y a de quoi (fumee, incendie) ; jamais dans l'appartement ni par beau temps.
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const ash = new THREE.Points(ashGeo, new THREE.PointsMaterial({ size: 0.07, map: dot, alphaTest: 0.02, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false })); ash.frustumCulled = false; group.add(ash);
  let ashKey = '';
  function updateAsh(t, state) {
    const city = state.city || 'calm', key = city; const dens = { calm: 0, smoke: 0, chaos: 0.6, doom: 0.8 }[city], cnt = Math.floor(NA * dens);
    if (key !== ashKey) { ashKey = key; for (let i = 0; i < NA; i++) { const b = ashBase[i]; if (city === 'calm' || city === 'smoke') cm.set('#e8e0d2'); else if (b.e) cm.set('#ffa04a'); else cm.set(city === 'doom' ? '#3a3330' : '#8a847c'); ashCol.set([cm.r, cm.g, cm.b], i * 3); } ashGeo.attributes.color.needsUpdate = true; }
    for (let i = 0; i < cnt; i++) {
      const b = ashBase[i], H = 36, y = (((b.y - t * b.v * (b.e ? -0.8 : 0.5)) % H) + H) % H;
      ashPos[i * 3] = b.x + Math.sin(t * 0.5 + b.ph) * 2 + Math.sin(t * 0.13 + b.ph * 2) * 4 * b.v; ashPos[i * 3 + 1] = y; ashPos[i * 3 + 2] = b.z + Math.cos(t * 0.4 + b.ph) * 1.5;
      if (ashPos[i * 3 + 2] > -4.6 && Math.abs(ashPos[i * 3]) < 13) ashPos[i * 3 + 1] = -500;   // rien dans l'immeuble de Dex
    }
    ashGeo.setDrawRange(0, cnt); ashGeo.attributes.position.needsUpdate = true;
  }
  // grains de poussiere dans la lumiere de la piece
  const NR = 0, roomGeo = new THREE.BufferGeometry(), roomPos = new Float32Array(NR * 3);
  roomGeo.setAttribute('position', new THREE.BufferAttribute(roomPos, 3));
  const room = new THREE.Points(roomGeo, new THREE.PointsMaterial({ size: 0.05, color: '#fff0d0', transparent: true, opacity: 0.7, depthWrite: false })); room.frustumCulled = false; group.add(room);
  function updateRoom(t) { for (let i = 0; i < NR; i++) { const x0 = -4 + 8 * hash(i * 1.9), z0 = -3 + 6 * hash(i * 4.1 + 3), ph = 6.283 * hash(i * 6.7); roomPos[i * 3] = x0 + Math.sin(t * 0.3 + ph) * 0.4; roomPos[i * 3 + 1] = FLOOR + 0.3 + (((hash(i * 2.3) * 3.2 + t * 0.08 * (0.5 + hash(i))) % 3.2)); roomPos[i * 3 + 2] = z0 + Math.cos(t * 0.27 + ph) * 0.4; } roomGeo.attributes.position.needsUpdate = true; }
  // poussiere de la porte
  const ND = 90, dustGeo = new THREE.BufferGeometry(), dustPos = new Float32Array(ND * 3); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.1, map: dot, alphaTest: 0.02, color: '#cfc4b2', transparent: true, opacity: 0.7, depthWrite: false })); dust.frustumCulled = false; group.add(dust);
  function updateDust(t, state) {
    const eb = ev(state, 'doorbang', t), ek = ev(state, 'doorbreak', t); const tb = eb ? bangTimes(eb.t0, 6) : null;
    for (let j = 0; j < ND; j++) {
      const g = Math.floor(j / 10); let tk = null;
      if (g < 6) { if (tb && (!ek || tb[g] < ek.t0)) tk = tb[g]; } else if (ek) tk = ek.t0 + (g - 6) * 0.07;
      const age = tk === null ? -1 : t - tk; let x = 0, y = -500, z = 0;
      if (age >= 0 && age < 2.6) {
        const h1 = hash(j * 1.7), h2 = hash(j * 3.1 + 1), h3 = hash(j * 5.3 + 2);
        if (g < 6) { x = DOOR.x - 0.3 - h1 * 0.4 + Math.sin(age * 3 + j) * 0.1; y = FLOOR + DOOR.h + 0.2 - age * (0.4 + h2 * 0.9) - age * age * 0.5; z = DOOR.z0 + h3 * (DOOR.z1 - DOOR.z0); y = Math.max(y, FLOOR + 0.03); }
        else { const sp = 2 + h1 * 4; x = DOOR.x - 0.2 - sp * (1 - Math.exp(-age * 1.6)); y = FLOOR + 0.4 + h2 * 2.6 + age * 0.15; z = DOOR.z0 + h3 * (DOOR.z1 - DOOR.z0) + (h2 - 0.5) * sp * 0.5 * age; }
      }
      dustPos[j * 3] = x; dustPos[j * 3 + 1] = y; dustPos[j * 3 + 2] = z;
    }
    dustGeo.attributes.position.needsUpdate = true;
  }

  // ================= helicoptere de police + explosion =================
  const heli = new THREE.Group(); heli.visible = false; group.add(heli);
  { const H = new Merger(), W = '#eef0f6', B = '#1d3a8a';
    H.box(2.2, 2.0, 4.6, B, 0, 0, 0, { r: 0.35 }); H.box(2.25, 0.5, 4.2, W, 0, -0.55, 0.1, { r: 0.2 }); H.box(1.9, 0.9, 1.3, '#9fd2ff', 0, 0.45, 1.9, { r: 0.2 });
    H.box(0.56, 0.56, 4.6, B, 0, 0.35, -4.2, { r: 0.12 }); H.box(0.2, 1.5, 1.0, '#ff3a3a', 0, 1.1, -6.3, { r: 0.05, rx: 0.2 }); H.box(0.6, 0.2, 1.5, B, 0, 0.5, -6.1, { r: 0.05 });
    H.cyl(0.16, 0.16, 0.5, '#222', 0, 1.25, 0); H.box(0.16, 0.16, 4.2, '#222', 1.2, -1.45, 0.2, { r: 0.04 }); H.box(0.16, 0.16, 4.2, '#222', -1.2, -1.45, 0.2, { r: 0.04 });
    for (const x of [-1.2, 1.2]) for (const z of [-1, 1.6]) H.box(0.12, 0.7, 0.12, '#222', x, -1.1, z, { r: 0.02 });
    H.box(0.4, 0.3, 0.5, '#ff3a3a', 0, 1.1, 0.2, { r: 0.08 });
    heli.add(H.build(stdMat()));
    const rot = new THREE.Group(); rot.position.y = 1.55; heli.add(rot); heli.userData.rot = rot;
    const RM = new Merger(); RM.box(8.2, 0.08, 0.45, '#2a2a30', 0, 0, 0, { r: 0.02 }); RM.box(0.45, 0.08, 8.2, '#2a2a30', 0, 0.001, 0, { r: 0.02 }); rot.add(RM.build(stdMat(), false));
    const tr = new THREE.Group(); tr.position.set(0.18, 1.1, -6.3); heli.add(tr); heli.userData.tail = tr; const TM = new Merger(); TM.box(0.06, 1.4, 0.2, '#2a2a30', 0, 0, 0, { r: 0.02 }); tr.add(TM.build(stdMat(), false));
    const sl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), new THREE.MeshBasicMaterial({ color: '#fff6c8' })); sl.position.set(0, -1.2, 1.9); heli.add(sl); }
  heli.scale.setScalar(1.15);
  const HA = V(-30, 36, -46), HF = V(18, 31, -28);
  function heliPose(t, e) {
    const tImp = impactTime(e), tFall = tImp - 4;
    if (t < e.t0 || t >= tImp) { heli.visible = false; return; }
    heli.visible = true;
    const p = V(), start = tFall > e.t0 + 0.01 ? HF : HA;
    let yaw = Math.PI / 2, roll = 0, pitch = 0;
    if (t < tFall) { const u = (t - e.t0) / Math.max(tFall - e.t0, 0.01); p.lerpVectors(HA, HF, u); p.y += Math.sin(u * 3) * 0.8; roll = 0.1 * Math.sin(u * 4); }
    else {
      const u = clamp((t - tFall) / 4), s = (t - tFall);
      p.x = lerp(start.x, BANK_HIT.x - 1, u * (0.6 + 0.4 * u)); p.z = lerp(start.z, BANK_HIT.z, u); p.y = lerp(start.y, BANK_HIT.y, Math.pow(u, 1.7)) + Math.sin(u * 9) * 0.6 * (1 - u);
      yaw = Math.PI / 2 + Math.PI * 2 * (0.9 * s + 0.35 * s * s * 0.5); pitch = 0.5 * u; roll = 0.45 * Math.sin(s * 5);
    }
    heli.position.copy(p); heli.rotation.set(pitch, yaw, roll, 'YXZ');
    heli.userData.rot.rotation.y = t * 42; heli.userData.tail.rotation.x = t * 50;
  }
  // boule de feu + debris
  const NF = 48, ball = makeInstanced(unitBox(0.3), new THREE.MeshBasicMaterial({ color: '#fff' }), NF, false); group.add(ball);
  // pierres de la banque projetees : elles tombent sur la voiture garee devant (qui s'ecrase) et dans la rue
  const NBR = 24, bricks = makeInstanced(unitBox(0.1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), NBR); group.add(bricks);
  const BR = []; { const r = rng(919); for (let i = 0; i < NBR; i++) { const onCar = i < 9; const tx = onCar ? 49.2 + (r() - 0.5) * 3.2 : 40 + r() * 12, tz = onCar ? -8.9 + (r() - 0.5) * 1.6 : -6 - r() * 14;
    const sz = 0.5 + r() * 0.9, T = onCar ? 0.9 + r() * 0.25 : 0.8 + r() * 0.9, ty = onCar ? 1.9 : sz * 0.3; BR.push({ sz, T, to: V(tx, ty, tz), v: V((tx - BANK_HIT.x) / T, (ty - BANK_HIT.y + 0.5 * GRAV * T * T) / T, (tz - BANK_HIT.z) / T), w: V(r() * 8, r() * 8, r() * 8) }); bricks.setColorAt(i, cm.set(['#d9d0ba', '#c7bda3', '#bdb5a0', '#8a8378'][i % 4])); } }
  const ND2 = 36, hdeb = makeInstanced(unitBox(0.12), new THREE.MeshStandardMaterial({ roughness: 0.8 }), ND2); group.add(hdeb);
  const HD = []; { const r = rng(808); const cs = ['#1d3a8a', '#eef0f6', '#2a2a30', '#ff3a3a', '#555a66']; for (let i = 0; i < ND2; i++) { const a = r() * 6.283, el = 0.2 + r() * 1.1, sp = 5 + r() * 14; HD.push({ v: V(Math.cos(a) * Math.cos(el) * sp * -0.9, Math.sin(el) * sp, Math.sin(a) * Math.cos(el) * sp), sz: 0.3 + r() * 0.8, w: V(r() * 6, r() * 6, r() * 6), col: cs[Math.floor(r() * 5)] }); } }
  HD.forEach((d, i) => hdeb.setColorAt(i, cm.set(d.col)));
  const scorch = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.5, 8), new THREE.MeshStandardMaterial({ color: '#1c1613', roughness: 1 })); scorch.position.set(ST.bankX - 0.15, 9.6, -16); scorch.visible = false; group.add(scorch);
  function updateImpact(t, tImp) {
    if (tImp === null || t < tImp) { ball.count = 0; hdeb.count = 0; bricks.count = 0; scorch.visible = false; return; }
    const a = t - tImp; scorch.visible = true; hdeb.count = ND2; ball.count = a < 2.2 ? NF : 0; bricks.count = NBR;
    for (let i = 0; i < NBR; i++) { const b = BR[i], ta = Math.min(a, b.T), land = a >= b.T;
      const p = land ? b.to : V(BANK_HIT.x + b.v.x * ta, BANK_HIT.y + b.v.y * ta - 0.5 * GRAV * ta * ta, BANK_HIT.z + b.v.z * ta);
      setInst(bricks, i, p.x, p.y, p.z, b.w.y * ta, b.sz * 1.4, b.sz * 0.7, b.sz, b.w.x * ta, b.w.z * ta); }
    bricks.instanceMatrix.needsUpdate = true; if (bricks.instanceColor) bricks.instanceColor.needsUpdate = true;
    for (let i = 0; i < NF && a < 2.2; i++) {
      const h1 = hash(i * 2.1), h2 = hash(i * 3.7 + 1), h3 = hash(i * 5.9 + 2), th = h1 * 6.283, ph = Math.acos(2 * h2 - 1), r = (3 + 11 * h3) * (1 - Math.exp(-a * 3.0));
      const sz = (2 + 3.6 * h3) * Math.sin(Math.min(1, a / 0.35) * 1.4) * Math.pow(1 - a / 2.2, 0.8);
      setInst(ball, i, BANK_HIT.x + Math.sin(ph) * Math.cos(th) * r * 0.8 - r * 0.2, BANK_HIT.y + Math.cos(ph) * r * 0.8 + a * 1.5, BANK_HIT.z + Math.sin(ph) * Math.sin(th) * r * 0.8, a * 3 + i, sz, sz, sz, a * 2, a * 1.5);
      ball.setColorAt(i, fireCol(clamp(a / 2.2 * 0.85 + h3 * 0.15), cm));
    }
    ball.instanceMatrix.needsUpdate = true; if (ball.instanceColor) ball.instanceColor.needsUpdate = true;
    for (let i = 0; i < ND2; i++) {
      const d = HD[i], hh = d.sz * 0.5; let ay = BANK_HIT.y + d.v.y * a - 0.5 * GRAV * a * a; const tl = (d.v.y + Math.sqrt(d.v.y * d.v.y + 2 * GRAV * (BANK_HIT.y - hh))) / GRAV, ta = Math.min(a, tl), tg = Math.max(0, a - tl);
      const x = BANK_HIT.x + d.v.x * ta + d.v.x * 0.15 * (1 - Math.exp(-4 * tg)), z = BANK_HIT.z + d.v.z * ta + d.v.z * 0.15 * (1 - Math.exp(-4 * tg));
      setInst(hdeb, i, x, Math.max(ay, hh), z, d.w.y * ta * 0.4, d.sz, d.sz * 0.6, d.sz * 0.8, d.w.x * ta * 0.4, d.w.z * ta * 0.3);
    }
    hdeb.instanceMatrix.needsUpdate = true; if (hdeb.instanceColor) hdeb.instanceColor.needsUpdate = true;
  }

  // ================= immeuble qui s'effondre =================
  const CB = { x0: ST.collapse[0], x1: ST.collapse[1], h: 27, zf: ST.facFar, d: 13.5 }, BS = 1.5, cols = Math.round((CB.x1 - CB.x0) / BS), rows = Math.round(CB.h / BS), zs = Math.round(CB.d / BS);
  const blocks = []; { const r = rng(606);
    for (let ix = 0; ix < cols; ix++) for (let iy = 0; iy < rows; iy++) for (let iz = 0; iz < zs; iz++) {
      if (!(ix === 0 || ix === cols - 1 || iz === 0 || iz === zs - 1)) continue;
      const x0 = CB.x0 + BS * (ix + 0.5), y0 = BS * (iy + 0.5), z0 = CB.zf - BS * (iz + 0.5);
      const front = iz === 0, win = front && ix % 2 === 1 && iy % 3 === 1 && iy > 0;
      blocks.push({ x0, y0, z0, iy, ix, iz, win, h1: r(), h2: r(), h3: r(), h4: r(), seed: blocks.length });
    } }
  const colM = makeInstanced(unitBox(0.1), new THREE.MeshStandardMaterial({ roughness: 0.85 }), blocks.length); colM.count = blocks.length; group.add(colM);
  let colKey = ''; const BODY = new THREE.Color('#b4a48e'), BODY2 = new THREE.Color('#a39580');
  function setCollapseColors(time) {
    if (colKey === time) return; colKey = time;
    const dark = new THREE.Color({ day: '#6f879f', dusk: '#4a5273', night: '#0f1730' }[time]), lit = new THREE.Color('#ffd49a');
    blocks.forEach((b, i) => { if (b.win) colM.setColorAt(i, b.h2 < { day: 0.15, dusk: 0.5, night: 0.6 }[time] ? lit : dark); else colM.setColorAt(i, cm.copy(BODY).lerp(BODY2, b.h1)); });
    colM.instanceColor.needsUpdate = true;
  }
  const CCX = (CB.x0 + CB.x1) / 2, CCZ = CB.zf - CB.d / 2;
  function updateCollapse(t, tCol) {
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i]; let x = b.x0, y = b.y0, z = b.z0, rx = 0, ry = 0, rz = 0;
      if (tCol !== null && t >= tCol) {
        const delay = 0.15 + b.iy * 0.05 + b.h1 * 0.35, tau = t - tCol - delay;
        if (tau < 0) { x += Math.sin(t * 40 + b.seed) * 0.04 * Math.min(1, (t - tCol) * 2); }
        else {
          const rest = BS * 0.5 + 1.6 * b.h2 * b.h2 + (Math.abs(b.x0 - CCX) < 4 ? 0.8 : 0), hf = Math.max(y - rest, 0), tl = Math.sqrt(2 * hf / 18), ta = Math.min(tau, tl), tg = Math.max(0, tau - tl);
          const sx = (b.x0 - CCX) * 0.35 * (0.4 + b.h3), sz = 2.0 + b.iy * 0.28 * (0.5 + b.h4);
          const k = 1 - Math.exp(-ta * 1.2) ;
          x = b.x0 + sx * k + (b.h4 - 0.5) * 2 * tg * 0.3; z = b.z0 + sz * k * (b.h3 > 0.25 ? 1 : 0.2) + sz * 0.08 * (1 - Math.exp(-tg * 4));
          y = y - 0.5 * 18 * ta * ta; if (tau > tl) y = rest;
          rx = (b.h1 - 0.5) * 6 * ta; ry = (b.h2 - 0.5) * 3 * ta; rz = (b.h4 - 0.5) * 6 * ta;
        }
      }
      setInst(colM, i, x, y, z, ry, BS * 0.97, BS * 0.97, BS * 0.97, rx, rz);
    }
    colM.instanceMatrix.needsUpdate = true;
  }

  // ================= humains : passants et zombies =================
  const MAXH = 100, HB = unitBox(0.12);
  const hMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const mTorso = makeInstanced(HB, hMat, MAXH), mHead = makeInstanced(HB, hMat, MAXH), mHair = makeInstanced(HB, hMat, MAXH), mLeg = makeInstanced(HB, hMat, MAXH * 2), mArm = makeInstanced(HB, hMat, MAXH * 2);
  // visages simples (yeux + bouche) : on reconnait un zombie meme de loin
  const mEye = makeInstanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' }), MAXH * 2, false), mMouth = makeInstanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#3a0d10' }), MAXH, false);
  group.add(mTorso, mHead, mHair, mLeg, mArm, mEye, mMouth);
  const SK = ['#f1c9a5', '#d9a47c', '#a6704c', '#7a4c30', '#f6d6b8'], SH = ['#e8c15a', '#d9534f', '#3b6fe0', '#5df2a0', '#c78bff', '#ff9f43', '#f2f2f2', '#2f9e8f'], PN = ['#2b3040', '#3a4254', '#4a3f35', '#23232b'], HR = ['#2a1d14', '#5a3a22', '#c89a4a', '#161616', '#8a8a8a'];
  const ZS = ['#7fbf5a', '#8cc46a', '#74b354', '#96c978'], ZSH = ['#5a4a3a', '#3f4f5f', '#6a3a3a', '#4a5a45', '#7a7466', '#3a3040'], ZH = ['#1a1a1a', '#3a3a2a', '#4a5a3a', '#2a2020'];
  const ents = { peds: [], zombies: [] };
  for (let i = 0; i < 24; i++) ents.peds.push({ id: i, x0: -60 + 114 * hash(i * 3.3 + 1), dir: hash(i * 1.7) > 0.5 ? 1 : -1, z: [-5.3, -20.6, -5.8, -20.2][i % 4] + (hash(i * 5.1) - 0.5) * 1.6, zr: -8 - 10 * hash(i * 6.1), ph: 6.283 * hash(i * 8.3), sp: 1.3 + 0.6 * hash(i), sk: SK[i % 5], sh: SH[i % SH.length], pn: PN[i % 4], hr: HR[(i * 3) % 5] });
  for (let i = 0; i < 80; i++) {
    const wed = i < 4, gather = i < 4 ? true : i % 2 === 0;
    const e = { id: 100 + i, wed, gather, x0: -60 + 116 * hash(i * 2.9 + 4), dir: hash(i * 4.7) > 0.5 ? 1 : -1, z: -6 - 13.5 * hash(i * 7.1 + 3), ph: 6.283 * hash(i * 9.1), sp: (hash(i * 3.1) < 0.1 ? 5.0 : 1.2 + 1.0 * hash(i * 1.3)), sk: ZS[i % 4], sh: ZSH[i % 6], pn: PN[(i + 1) % 4], hr: ZH[i % 4] };
    if (gather) { e.hx = i < 4 ? [-3.5, 0.5, 4.5, 8][i] : 0.8 + (hash(i * 5.7) - 0.5) * 30; e.hz = i < 4 ? -9.2 : -6.0 - 5.5 * hash(i * 6.7); }
    if (wed) { const bride = i % 2 === 0; e.sh = bride ? '#f6f3ee' : '#1a1a22'; e.pn = bride ? '#f6f3ee' : '#1a1a22'; e.hr = bride ? '#3a2a22' : '#161616'; e.sk = ZS[0]; }
    ents.zombies.push(e);
  }
  const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), ROOT = new THREE.Matrix4(), UP = new THREE.Matrix4(), T = new THREE.Matrix4(), tmpM = new THREE.Matrix4();
  const wrap = (x, lo, hi) => { const s = hi - lo; return lo + (((x - lo) % s) + s) % s; };
  function part(base, px, py, pz, rx, rz, cy, sx, sy, sz, mesh, idx, color) {
    tmpM.copy(base); T.makeTranslation(px, py, pz); tmpM.multiply(T);
    if (rx) { T.makeRotationX(rx); tmpM.multiply(T); } if (rz) { T.makeRotationZ(rz); tmpM.multiply(T); }
    if (cy) { T.makeTranslation(0, cy, 0); tmpM.multiply(T); } T.makeScale(sx, sy, sz); tmpM.multiply(T);
    mesh.setMatrixAt(idx, tmpM); if (color) mesh.setColorAt(idx, cm.set(color));
  }
  function human(n, x, z, yaw, e, kind, t, moving, speed) {
    const zomb = kind === 'z', run = kind === 'r', fq = zomb ? (speed > 3 ? 7 : 3.4) : run ? 9 : 5.2, ph = t * fq + e.ph;
    const s = Math.sin(ph), c = Math.cos(ph), bob = (moving ? 0.07 * Math.abs(s) : 0.015 * Math.sin(t * 2 + e.ph)) * (zomb ? 1.2 : 1), sc = 0.92 * (0.94 + 0.12 * hash(e.id * 1.1));
    ROOT.makeTranslation(x, bob, z); M1.makeRotationY(yaw); ROOT.multiply(M1); M1.makeScale(sc, sc, sc); ROOT.multiply(M1);
    const lean = zomb ? 0.22 + 0.05 * Math.sin(t * 1.3 + e.ph) : run ? 0.28 : 0.04, sway = zomb ? 0.07 * Math.sin(ph * 0.5) : 0;
    UP.copy(ROOT); T.makeTranslation(0, 0.85, 0); UP.multiply(T); T.makeRotationX(lean); UP.multiply(T); T.makeRotationZ(sway); UP.multiply(T);
    part(UP, 0, 0, 0, 0, 0, 0.475, 0.92, 0.95, 0.5, mTorso, n, e.sh);
    const hx = zomb ? 0.2 + 0.1 * Math.sin(t * 0.8 + e.ph) : -0.05, hz = zomb ? 0.38 * (e.id % 2 ? 1 : -1) : 0;
    part(UP, 0, 0.95, 0, hx, hz, 0.3, 0.62, 0.6, 0.6, mHead, n, e.sk);
    part(UP, 0, 0.95, 0, hx, hz, 0.56, 0.66, 0.26, 0.66, mHair, n, e.hr);
    const face = (ox, oy, sx, sy, mesh, idx, color) => { tmpM.copy(UP); T.makeTranslation(0, 0.95, 0); tmpM.multiply(T); T.makeRotationX(hx); tmpM.multiply(T); T.makeRotationZ(hz); tmpM.multiply(T); T.makeTranslation(ox, oy, 0.31); tmpM.multiply(T); T.makeScale(sx, sy, 0.03); tmpM.multiply(T); mesh.setMatrixAt(idx, tmpM); mesh.setColorAt(idx, cm.set(color)); };
    face(-0.15, 0.36, 0.13, zomb ? 0.1 : 0.13, mEye, n * 2, zomb ? '#f4f19a' : '#1c1c22'); face(0.15, 0.36, 0.13, zomb ? 0.1 : 0.13, mEye, n * 2 + 1, zomb ? '#f4f19a' : '#1c1c22');
    face(0, 0.17, zomb ? 0.34 : 0.2, zomb ? 0.1 : 0.04, mMouth, n, zomb ? '#3a0d10' : '#5a2a2a');
    const am = moving || zomb ? (run ? 0.9 : 0.55) : 0.06;
    for (let k = 0; k < 2; k++) {
      const sg = k ? 1 : -1;
      let arx = zomb ? -1.4 + 0.09 * Math.sin(ph * 1.3 + k * 2) : run ? -0.9 - 0.5 * sg * s : am * sg * s * 0.9, arz = zomb ? sg * 0.14 : sg * 0.07;
      part(UP, sg * 0.63, 0.8, 0, arx, arz, -0.42, 0.28, 0.86, 0.28, mArm, n * 2 + k, zomb ? e.sk : (e.wed ? e.sh : e.sh));
      const swing = zomb ? (k ? 0.22 : 0.4) * Math.sin(ph + k * Math.PI) - (k ? 0.18 : 0) : (moving ? (run ? 0.9 : 0.55) : 0.03) * Math.sin(ph + k * Math.PI);
      part(ROOT, sg * 0.22, 0.85, 0, swing, 0, -0.425, 0.38, 0.86, 0.42, mLeg, n * 2 + k, e.pn);
    }
  }
  // personne ne traverse une voiture : on sort le passant / zombie du rectangle de chaque voiture (repere de la voiture)
  function avoidCars(x, z) {
    for (const r of ctx.carRects || []) {
      const c = Math.cos(r.yaw), s = Math.sin(r.yaw), dx = x - r.x, dz = z - r.z;
      let lx = dx * c - dz * s, lz = dx * s + dz * c; const ex = r.hx + 0.5, ez = r.hz + 0.5;
      if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
        if (ex - Math.abs(lx) < ez - Math.abs(lz)) lx = Math.sign(lx || 1) * ex; else lz = Math.sign(lz || 1) * ez;
        x = r.x + lx * c + lz * s; z = r.z - lx * s + lz * c;
      }
    }
    return [x, z];
  }
  function updateHumans(t, state) {
    const city = state.city || 'calm'; const nPed = { calm: 14, smoke: 18, chaos: 8, doom: 0 }[city], nZ = { calm: 0, smoke: 4, chaos: 28, doom: 80 }[city];
    let n = 0;
    for (let i = 0; i < nPed; i++) {
      const e = ents.peds[i], run = city !== 'calm', sp = run ? 5.2 + e.sp : e.sp * 1.2, x = wrap(e.x0 + e.dir * sp * t, -62, 54);
      const z0 = run ? (e.zr > -13 ? -5.6 : -20.4) + Math.sin(t * 1.6 + e.ph) * 0.4 : e.z;   // en fuite : sur les trottoirs, pas sous les voitures
      const [ax, az] = avoidCars(x, z0);
      human(n++, ax, az, e.dir > 0 ? Math.PI / 2 : -Math.PI / 2, e, run ? 'r' : 'p', t, true, sp);
    }
    for (let i = 0; i < nZ; i++) {
      const e = ents.zombies[i];
      if (e.gather) {
        const [hx, hz] = avoidCars(e.hx + Math.sin(t * 0.4 + e.ph) * 0.9, e.hz + Math.cos(t * 0.33 + e.ph * 1.3) * 0.6);
        const yaw = Math.atan2(0.8 - hx, -3.6 - hz) + 0.25 * Math.sin(t * 0.5 + e.ph);   // face a la porte de l'immeuble
        human(n++, hx, hz, yaw, e, 'z', t, true, 0.9);
      } else {
        const sp = e.sp * (city === 'doom' ? 1.1 : 1); const [x, z] = avoidCars(wrap(e.x0 + e.dir * sp * t, -62, 44), e.z + Math.sin(t * 0.7 + e.ph) * 0.5);
        human(n++, x, z, e.dir > 0 ? Math.PI / 2 : -Math.PI / 2, e, 'z', t, true, sp);
      }
    }
    for (const m of [mTorso, mHead, mHair, mMouth]) m.count = n; mLeg.count = mArm.count = mEye.count = n * 2;
    for (const m of [mTorso, mHead, mHair, mLeg, mArm, mEye, mMouth]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  function update(t, state) {
    const eh = ev(state, 'heli', t), ec = ev(state, 'collapse', t);
    const tImp = eh && t >= impactTime(eh) ? impactTime(eh) : null, tCol = ec ? ec.t0 : null;
    if (eh) heliPose(t, eh); else heli.visible = false;
    updateImpact(t, tImp); updateFire(t, state, tImp); updateSmoke(t, state, tImp, tCol); updateAsh(t, state); updateRoom(t); updateDust(t, state);
    setCollapseColors(state.time || 'day'); updateCollapse(t, tCol); updateHumans(t, state);
  }
  // flash de l'explosion : intensite decroissante
  function flash(t, state) { const eh = ev(state, 'heli', t); if (!eh) return 0; const a = t - impactTime(eh); return a < 0 ? 0 : Math.exp(-a * 2.6) * (a < 0.06 ? a / 0.06 : 1); }
  return { group, update, flash, ents };
}
