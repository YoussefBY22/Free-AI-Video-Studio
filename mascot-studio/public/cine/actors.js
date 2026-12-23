// Acteurs du style « cine » : les personnages en blocs du studio (meme visage, engine.js makeHuman) places dans le monde,
// qui marchent, se tournent, regardent, parlent. Tout est calcule a partir du temps t (deterministe).
// Commandes (temps absolus, venant de lib/cine.js) : at MARK|x,z [facing deg] · face CIBLE · turn deg · walk to CIBLE [via A,B] · run to CIBLE
//   · shuffle to CIBLE (demarche de zombie) · look CIBLE|none · pose NOM · emo NOM · gear on|off · fall · getup · sit · stand · hide · show
import * as THREE from 'three';
import { makeHuman, EMO, mixEmo, pose as basePose, mixPose } from '/engine.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const angDiff = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
const SPEED = { walk: 1.7, run: 3.8, shuffle: 0.75 };
const HEAD_Y = 1.74, HEIGHT = 2.35;

// poses de bras supplementaires (rotX, rotZ) : celles d'engine.js restent valables (talk, typing, wave, lean, shrug, cheer)
function pose(name, t) {
  const p = basePose(name === 'talk' || name === 'typing' || name === 'wave' || name === 'lean' || name === 'shrug' || name === 'cheer' || name === 'fall' ? name : 'idle', t);
  switch (name) {
    case 'guard': p.aL = [-2.05, -0.35]; p.aR = [-2.35, 0.3]; p.bx = 0.06; break;
    case 'swing': { const s = Math.sin(t * 9); p.aL = [-1.6 + 0.9 * s, -0.4]; p.aR = [-1.8 + 0.9 * s, 0.35]; p.bx = 0.1; break; }
    case 'point': p.aR = [-1.5, 0.12]; break;
    case 'hands-up': p.aL = [0, -2.75]; p.aR = [0, 2.75]; break;
    case 'scared': p.aL = [-1.2, -0.5]; p.aR = [-1.2, 0.5]; p.bx = -0.12; p.hx = 0.1; break;
    case 'think': p.aR = [-2.0, 0.55]; p.hx = 0.08; break;
    case 'phone': p.aR = [-1.45, 0.45]; p.hx = 0.32; break;
    case 'zombie': { const sw = Math.sin(t * 2.4); p.aL = [-1.3 + 0.06 * sw, -0.08]; p.aR = [-1.15 - 0.06 * sw, 0.08]; p.hx = 0.1; p.hz = 0.3 + 0.05 * Math.sin(t * 1.3); p.bx = 0.1; break; }
    case 'film': p.aL = [-1.55, -0.2]; break;     // tient la camera devant lui (bras gauche)
    case 'selfie': p.aR = [-1.95, 0.85]; p.hx = -0.04; p.hz = -0.06; break;   // bras tendu vers l'objectif (telephone)
    case 'hold': p.aR = [-0.9, 0.15]; break;
    default: break;
  }
  return p;
}

// ---- contournement des meubles : chemin le plus court entre les coins des obstacles (gonfles du rayon du personnage) ----
const BODY_R = 0.6;
const MIN_SEP = 1.5;   // distance minimale entre deux personnages (m)
function segHitsRect(ax, az, bx, bz, r) {   // segment contre rectangle (Liang-Barsky)
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  for (const [p, q] of [[-dx, ax - r.x0], [dx, r.x1 - ax], [-dz, az - r.z0], [dz, r.z1 - az]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const u = q / p; if (p < 0) { if (u > t1) return false; if (u > t0) t0 = u; } else { if (u < t0) return false; if (u < t1) t1 = u; }
  }
  return t1 - t0 > 1e-4;
}
export function planPath(a, b, obstacles, r = BODY_R) {
  const inside = (p, o) => p.x > o.x0 && p.x < o.x1 && p.z > o.z0 && p.z < o.z1;
  const obs = (obstacles || []).map((o) => ({ ...o, x0: o.x0 - r, z0: o.z0 - r, x1: o.x1 + r, z1: o.z1 + r }))
    .filter((o) => !inside(a, o) && !inside(b, o));   // un obstacle sur lequel on part ou arrive (chaise, canape) ne bloque pas
  const clear = (p, q) => !obs.some((o) => segHitsRect(p.x, p.z, q.x, q.z, { x0: o.x0 + 0.01, z0: o.z0 + 0.01, x1: o.x1 - 0.01, z1: o.z1 - 0.01 }));
  if (clear(a, b)) return [b];
  const nodes = [a, b];
  for (const o of obs) for (const [x, z] of [[o.x0 - 0.02, o.z0 - 0.02], [o.x1 + 0.02, o.z0 - 0.02], [o.x0 - 0.02, o.z1 + 0.02], [o.x1 + 0.02, o.z1 + 0.02]]) {
    const p = { x, y: a.y, z }; if (!obs.some((q) => inside(p, q))) nodes.push(p);
  }
  const dist = nodes.map(() => Infinity), prev = nodes.map(() => -1), done = nodes.map(() => false); dist[0] = 0;
  for (;;) {
    let u = -1; for (let i = 0; i < nodes.length; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity || u === 1) break; done[u] = true;
    for (let v = 0; v < nodes.length; v++) if (!done[v] && clear(nodes[u], nodes[v])) { const d = dist[u] + Math.hypot(nodes[u].x - nodes[v].x, nodes[u].z - nodes[v].z); if (d < dist[v]) { dist[v] = d; prev[v] = u; } }
  }
  if (prev[1] < 0) return [b];
  const out = []; for (let v = 1; v > 0; v = prev[v]) out.unshift(v === 1 ? b : new THREE.Vector3(nodes[v].x, a.y, nodes[v].z));
  return out;
}

export function createActors(scene, sb, world) {
  const film = sb.film;
  const actors = {};
  const resolvePt = (name, fallback) => {
    if (!name) return fallback;
    if (world.marks[name]) return world.marks[name].pos.clone();
    if (world.anchors[name]) return world.anchors[name].clone();
    const m = /^(-?[\d.]+),(-?[\d.]+)(?:,(-?[\d.]+))?$/.exec(name);
    if (m) return m[3] != null ? new THREE.Vector3(+m[1], +m[2], +m[3]) : new THREE.Vector3(+m[1], fallback ? fallback.y : 0, +m[2]);
    return null;
  };

  for (const [name, spec] of Object.entries(film.cast)) {
    const look = { ...(spec.look || {}), headphones: false };
    const h = makeHuman(spec.color || '#4a6fd1', look);
    h.group.name = name;
    h.group.traverse((o) => { o.userData.actor = name; });
    // telephone dans la main droite (poses phone et selfie) : ecran tourne vers le visage
    const phone = new THREE.Group(); phone.position.set(0, -0.68, 0.06); phone.rotation.x = -0.64; phone.visible = false; h.armR.add(phone);
    { const b = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.27, 0.035), new THREE.MeshStandardMaterial({ color: '#16171d', roughness: 0.4 })); phone.add(b);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.23), new THREE.MeshBasicMaterial({ color: '#9fd0ff' })); s.position.z = 0.019; phone.add(s); }
    h.phone = phone;
    scene.add(h.group);
    const cmds = film.acts.filter((a) => a.who === name).sort((a, b) => a.t - b.t);

    // ---- trajectoire : segments precalcules ----
    const first = cmds.find((c) => c.verb === 'at');
    const startMark = first ? first.args[0] : spec.mark || 'room';
    const p0 = resolvePt(startMark, new THREE.Vector3(0, 0, 0)) || new THREE.Vector3();
    const f0 = first && first.args[1] != null && !isNaN(+first.args[1]) ? (+first.args[1] * Math.PI) / 180 : world.marks[startMark]?.facing ?? 0;
    const segs = [];   // { t0, t1, a:{x,y,z,f}, b:{x,y,z,f}, gait }
    let cur = { x: p0.x, y: p0.y, z: p0.z, f: f0 }, tFree = -1e9;
    const push = (t0, dur, b, gait) => { const s = { t0, t1: t0 + Math.max(0.001, dur), a: { ...cur }, b: { ...b }, gait }; segs.push(s); cur = { ...b }; tFree = s.t1; };
    for (const c of cmds) {
      const t = Math.max(c.t, tFree);
      if (c.verb === 'at') {
        if (c === first) continue;
        const p = resolvePt(c.args[0], new THREE.Vector3(cur.x, cur.y, cur.z));
        if (!p) continue;
        const f = c.args[1] != null && !isNaN(+c.args[1]) ? (+c.args[1] * Math.PI) / 180 : world.marks[c.args[0]]?.facing ?? cur.f;
        // « at » = une coupe : tout deplacement encore en cours s'arrete ici (sinon les jambes continuent de marcher
        // au plan suivant alors que l'acteur est immobile : la « course sur place » du 09/12)
        for (let i = segs.length - 1; i >= 0; i--) {
          const g = segs[i];
          if (g.t0 >= c.t) segs.splice(i, 1);
          else if (g.t1 > c.t) { const k = (c.t - g.t0) / (g.t1 - g.t0); g.b = { x: lerp(g.a.x, g.b.x, k), y: lerp(g.a.y, g.b.y, k), z: lerp(g.a.z, g.b.z, k), f: g.b.f }; g.t1 = c.t; }
        }
        tFree = Math.min(tFree, c.t);
        push(c.t, 0.001, { x: p.x, y: p.y, z: p.z, f }, 'place');
      } else if (c.verb === 'face' || c.verb === 'turn') {
        let f;
        if (c.verb === 'turn') f = cur.f + ((+c.args[0] || 180) * Math.PI) / 180;
        else {
          const tgt = resolvePt(c.args[0]) || (actors[c.args[0]] ? actors[c.args[0]].posAt(c.t) : null);
          if (world.marks[c.args[0]] && !tgt) f = world.marks[c.args[0]].facing;
          else if (tgt) f = Math.atan2(tgt.x - cur.x, tgt.z - cur.z);
          else continue;
        }
        f = cur.f + angDiff(cur.f, f);
        push(t, 0.25 + Math.abs(f - cur.f) * 0.18, { ...cur, f }, 'turn');
      } else if (c.verb === 'walk' || c.verb === 'run' || c.verb === 'shuffle') {
        const route = [...(c.via || []), c.args[0]].map((n) => {
          const r = resolvePt(n); if (r) return r;
          if (actors[n]) { const o = actors[n].posAt(t), d = new THREE.Vector3(cur.x - o.x, 0, cur.z - o.z); const L = d.length() || 1; return o.addScaledVector(d, Math.max(MIN_SEP, c.stop || 0) / L); }   // vers un autre acteur : s'arrete a distance (jamais colle, voir MIN_SEP)
          return null;
        }).filter(Boolean);
        // cote a cote : chacun decale de 0,8 m de part et d'autre du trajet commun (1,6 m entre eux, au-dessus de MIN_SEP), meme vitesse
        if (c.side && route.length) { const L = route[route.length - 1], dx = L.x - cur.x, dz = L.z - cur.z, n = Math.hypot(dx, dz) || 1;
          for (const q of route) { q.x += (dz / n) * c.side * 0.8; q.z += (-dx / n) * c.side * 0.8; } }
        let tt = t;
        const legs = []; { let from = { ...cur }; for (const p of route) { const obs = (world.obstacles || []).filter((o) => Math.abs((o.y0 ?? 0) - from.y) < 1); for (const q of planPath(from, p, obs)) { legs.push(q); from = { x: q.x, y: q.y, z: q.z }; } } }
        for (const p of legs) {
          const f = cur.f + angDiff(cur.f, Math.atan2(p.x - cur.x, p.z - cur.z));
          const dd = Math.hypot(p.x - cur.x, p.z - cur.z);
          if (dd < 0.05) continue;
          if (Math.abs(f - cur.f) > 0.3) { push(tt, 0.3, { ...cur, f }, 'turn'); tt = tFree; }
          push(tt, dd / (SPEED[c.verb] * (c.speed || 1)), { x: p.x, y: p.y, z: p.z, f }, c.verb);
          tt = tFree;
        }
        const endMark = world.marks[c.args[0]];
        if (endMark && Math.abs(angDiff(cur.f, endMark.facing)) > 0.2) push(tFree, 0.35, { ...cur, f: cur.f + angDiff(cur.f, endMark.facing) }, 'turn');
      }
    }

    // ---- etats ponctuels (pose, emotion, regard, tenue, chute, assis, visible) ----
    const track = (verb) => cmds.filter((c) => c.verb === verb).map((c) => ({ t: c.t, v: c.args.join(' ') }));
    const poses = [{ t: -1e9, v: spec.pose || (look.zombie ? 'zombie' : 'idle') }, ...cmds.filter((c) => c.verb === 'pose').map((c) => ({ t: c.t, v: c.args[0] }))];
    const lines = sb.lines.filter((l) => l.speaker === name);
    const emos = [{ t: -1e9, v: 'neutral' }, ...[...lines.map((l) => ({ t: l.start - 0.15, v: l.emotion || 'neutral' })), ...track('emo')].sort((a, b) => a.t - b.t)];
    // un regard dure jusqu'au prochain geste qui oriente le corps (face, turn, marche) ou un selfie : sinon la tete reste tournee des plans plus tard
    const looks = [{ t: -1e9, v: 'none' }, ...[...track('look'), ...cmds.filter((c) => ['face', 'turn', 'walk', 'run', 'shuffle'].includes(c.verb) || (c.verb === 'pose' && c.args[0] === 'selfie')).map((c) => ({ t: c.t - 0.001, v: 'none' }))].sort((a, b) => a.t - b.t)];
    const gears = [{ t: -1e9, v: spec.gear ? 'on' : 'off' }, ...track('gear')];
    const falls = [{ t: -1e9, v: 'up' }, ...cmds.filter((c) => c.verb === 'fall' || c.verb === 'getup').map((c) => ({ t: c.t, v: c.verb === 'fall' ? 'down' : 'up' }))];
    // un « at » (nouveau plan) remet debout : l'etat assis ne passe jamais au plan suivant (Tessa assise par terre, 09/12)
    const sits = [{ t: -1e9, v: 'stand' }, ...cmds.filter((c) => c.verb === 'sit' || c.verb === 'stand' || (c.verb === 'at' && c !== first)).map((c) => ({ t: c.t, v: c.verb === 'at' ? 'stand' : c.verb, o: c.verb === 'at' ? 0 : 1 }))].sort((a, b) => a.t - b.t || (a.o ?? 0) - (b.o ?? 0));
    const vis = [{ t: -1e9, v: spec.hidden ? 'hide' : 'show' }, ...cmds.filter((c) => c.verb === 'hide' || c.verb === 'show').map((c) => ({ t: c.t, v: c.verb }))];
    const lastOf = (arr, t) => { let i = 0; while (i + 1 < arr.length && arr[i + 1].t <= t) i++; return i; };

    function stateAt(t) {
      let s = { x: p0.x, y: p0.y, z: p0.z, f: f0 }, gait = null, dist = 0;
      for (const g of segs) {
        if (t < g.t0) break;
        const k = clamp((t - g.t0) / (g.t1 - g.t0));
        const kk = g.gait === 'turn' ? ease(k) : g.gait === 'place' ? 1 : k;
        s = { x: lerp(g.a.x, g.b.x, kk), y: lerp(g.a.y, g.b.y, kk), z: lerp(g.a.z, g.b.z, kk), f: lerp(g.a.f, g.b.f, g.gait === 'turn' ? kk : Math.min(1, k * 6)) };
        if (g.gait === 'walk' || g.gait === 'run' || g.gait === 'shuffle') {
          dist += Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z) * k;
          if (k < 1) gait = g.gait;
        }
      }
      return { ...s, gait, dist };
    }
    function posAt(t) { const s = stateAt(t); return new THREE.Vector3(s.x, s.y, s.z); }

    const fallK = (t) => { const i = lastOf(falls, t), c = falls[i]; const prevDown = i > 0 && falls[i - 1].v === 'down'; return c.v === 'down' ? (prevDown ? 1 : ease((t - c.t) / 0.55)) : prevDown ? 1 - ease((t - c.t) / 0.9) : 0; };

    actors[name] = {
      name, h, look, posAt, stateAt, lines,
      who(t) {
        const s = stateAt(t), fk = fallK(t);
        const pos = new THREE.Vector3(s.x, s.y, s.z);
        const sit = sits[lastOf(sits, t)].v === 'sit' ? 0.5 : 0;
        const head = pos.clone().add(new THREE.Vector3(-Math.sin(s.f) * 1.3 * fk, HEAD_Y - sit - (HEAD_Y - 0.35) * fk, -Math.cos(s.f) * 1.3 * fk));
        return { pos, facing: s.f, height: HEIGHT - sit, head };
      },
      update(t) {
        const g = h.group, s = stateAt(t);
        g.visible = vis[lastOf(vis, t)].v === 'show';
        if (!g.visible) return;
        g.position.set(s.x, s.y, s.z); g.rotation.set(0, s.f, 0);
        // marche
        const moving = s.gait;
        const stride = s.gait === 'run' ? 0.75 : s.gait === 'shuffle' ? 0.35 : 0.55;
        const ph = (s.dist / stride) * Math.PI;
        const amp = moving ? (s.gait === 'run' ? 0.85 : s.gait === 'shuffle' ? 0.3 : 0.55) : 0;
        h.legL.rotation.x = Math.sin(ph) * amp; h.legR.rotation.x = -Math.sin(ph) * amp;
        // pose des bras et buste
        const gi = lastOf(poses, t);
        let pname = poses[gi].v;
        const speaking = lines.find((l) => t >= l.start && t < l.end);
        if (speaking && (pname === 'idle' || !pname)) pname = speaking.gesture || 'talk';
        if (look.zombie && (pname === 'idle' || pname === 'talk')) pname = 'zombie';
        const prevName = gi > 0 ? poses[gi - 1].v : pname;
        const p = mixPose(pose(prevName, t), pose(pname, t), ease((t - poses[gi].t) / 0.3));
        if (moving && pname !== 'guard' && pname !== 'film' && pname !== 'zombie' && pname !== 'phone') {
          p.aL = [-Math.sin(ph) * amp * 0.9, -0.08]; p.aR = [Math.sin(ph) * amp * 0.9, 0.08];
          p.bx = s.gait === 'run' ? 0.22 : 0.05;
        }
        p.by += moving ? Math.abs(Math.sin(ph)) * (s.gait === 'run' ? 0.12 : 0.05) : 0;
        h.armL.rotation.set(p.aL[0], 0, p.aL[1]); h.armR.rotation.set(p.aR[0], 0, p.aR[1]);
        // accessoires selon la pose : telephone (phone, selfie), camera a main (film), batte levee en garde, pointee vers le sol sinon
        h.phone.visible = pname === 'phone' || pname === 'selfie';
        if (h.bat) h.bat.rotation.x = pname === 'guard' || pname === 'swing' ? -1.15 : -0.3;
        if (h.heldCam) h.heldCam.userData.want = pname === 'film';
        h.body.rotation.x = p.bx; h.body.position.y = p.by;
        // assis
        const sitOn = sits[lastOf(sits, t)].v === 'sit';
        if (sitOn) {
          // point d'assise : sur un siege (marque avec « seat » = hauteur du coussin), les hanches (pivot a 0,42 m) se posent sur le coussin ;
          // sans siege proche, il s'assoit par terre
          let seat = null, bd = 0.8;
          for (const m of Object.values(world.marks)) if (m.seat != null) { const d = Math.hypot(m.pos.x - g.position.x, m.pos.z - g.position.z); if (d < bd) { bd = d; seat = m; } }
          if (seat) { g.position.set(seat.pos.x, seat.seat - 0.42, seat.pos.z); g.rotation.y = seat.facing; } else g.position.y -= 0.5;
          h.legL.rotation.x = h.legR.rotation.x = -1.45;
        }
        // regard : la tete se tourne vers la cible (+-75 deg), au-dela le buste suit un peu
        const li = lastOf(looks, t), lk = looks[li].v;
        let yawHead = 0;
        if (lk && lk !== 'none') {
          // pour un regard, une ancre (point en hauteur) passe avant une marque au sol ; trop pres = on regarde droit devant
          const tgt = (world.anchors[lk] ? world.anchors[lk].clone() : null) || resolvePt(lk) || (actors[lk] ? actors[lk].who(t).head : null);
          if (tgt && Math.hypot(tgt.x - s.x, tgt.z - s.z) > 0.7) {
            const want = angDiff(s.f, Math.atan2(tgt.x - s.x, tgt.z - s.z));
            const prev = li > 0 ? 0 : 0;
            yawHead = lerp(prev, clamp(want, -1.3, 1.3), ease((t - looks[li].t) / 0.35));
          }
        }
        // emotion
        const ei = lastOf(emos, t);
        const e = mixEmo(EMO[emos[Math.max(0, ei - 1)].v] || EMO.neutral, EMO[emos[ei].v] || EMO.neutral, ease((t - emos[ei].t) / 0.22));
        if (look.zombie) { e.mh = Math.max(e.mh, 0.13); e.eye = Math.min(e.eye, 0.8); }
        let open = 0;
        if (speaking) {
          const w = (speaking.words || []).find((x) => t >= x.s && t < x.e);
          if (w) open = (0.35 + 0.65 * Math.abs(Math.sin((t - w.s) * 21))) * Math.min(1, (t - w.s) / 0.04, (w.e - t) / 0.04);
        }
        const bp = (t + name.length * 0.7) % 3.6;
        const blink = bp < 0.13 ? Math.abs(Math.cos((Math.PI * bp) / 0.13)) : 1;
        h.eyeL.scale.y = h.eyeR.scale.y = Math.max(0.06, e.eye * blink);
        h.browL.position.y = 0.3 + e.bl[0]; h.browL.rotation.z = e.bl[1];
        h.browR.position.y = 0.3 + e.br[0]; h.browR.rotation.z = e.br[1];
        for (const eye of [h.eyeL, h.eyeR]) eye.userData.pup.position.set(e.mx * 0.4 + clamp(yawHead, -0.6, 0.6) * 0.03, -0.01 + e.py, 0.012);
        const mh = e.mh + open * 0.17, mw = e.mw * (1 - 0.12 * open);
        h.mouth.scale.set(mw, mh, 1); h.mouth.rotation.z = e.mr; h.mouth.position.x = e.mx;
        h.teeth.visible = mh > 0.09 && (e.teeth > 0.5 || open > 0.5);
        const talk = speaking ? 1 : 0;
        h.head.rotation.set(p.hx + talk * 0.05 * Math.sin(t * 4.3), yawHead * 0.85 + talk * 0.05 * Math.sin(t * 2.1), p.hz + talk * 0.03 * Math.sin(t * 3.1));
        h.body.rotation.y = yawHead * 0.15;
        // tenue
        const gv = gears[lastOf(gears, t)].v === 'on';
        if (h.setGear && h._gear !== gv) { h.setGear(gv); h._gear = gv; }
        if (h.heldCam) h.heldCam.visible = gv && !!h.heldCam.userData.want;   // une main = un objet clair : la camera seulement quand il filme
        if (h.bat && gv && h.phone.visible) h.bat.visible = false; else if (h.bat) h.bat.visible = gv;
        // chute en arriere
        const fk = fallK(t);
        if (fk > 0) { g.rotation.x = -1.45 * fk; g.position.x -= Math.sin(s.f) * 0.5 * fk; g.position.z -= Math.cos(s.f) * 0.5 * fk; g.position.y += 0.32 * Math.sin(1.45 * fk); }
      },
    };
  }

  return {
    actors,
    who(name, t) { return actors[name] ? actors[name].who(t) : null; },
    update(t) {
      const list = Object.values(actors);
      for (const a of list) a.update(t);
      // Regle (retour du 04/12) : deux personnages ne se collent JAMAIS (pas de « bisou » involontaire).
      // Sous MIN_SEP, celui qui bouge (ou le second) est repousse. Un contact voulu viendra d'un mot explicite.
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const A = list[i].h.group, B = list[j].h.group;
        if (!A || !B || !A.visible || !B.visible || Math.abs(A.position.y - B.position.y) > 1) continue;
        const dx = B.position.x - A.position.x, dz = B.position.z - A.position.z, d = Math.hypot(dx, dz);
        if (d >= MIN_SEP) continue;
        const ux = d > 1e-4 ? dx / d : 1, uz = d > 1e-4 ? dz / d : 0, k = MIN_SEP - d;
        B.position.x += ux * k; B.position.z += uz * k;
      }
    },
  };
}
