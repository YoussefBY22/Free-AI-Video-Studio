// Realisateur de camera du style « cine » : transforme un plan decrit en mots (taille, angle, mouvement)
// en position / cible / focale pour chaque image. Tout est une fonction pure du temps (rendu image par image).
//
// Vocabulaire (voir lib/cine.js pour la lecture du script) :
//   tailles  : extreme-wide, wide, full, medium, close, extreme-close
//   angles   : front, back, left, right, 3q-left, 3q-right   (relatifs a l'orientation du sujet)
//   hauteur  : eye, low, high, top
//   speciaux : ots A B (par-dessus l'epaule de A vers B), pov A, insert ANCRE, fly A > B > C (trajectoire par des ancres)
//   mouvements (combinables) : push, pull, orbit [deg], arc, crane-up, crane-down, tilt-up, tilt-down, reveal,
//              pan-left/right [deg], track, follow, dolly-zoom, crash-zoom, lock, drift (par defaut)
//   options  : look CIBLE, dutch [deg], handheld [0-1], fov [deg], focus NOM, ease in|out|inout|linear, side left|right
import * as THREE from 'three';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const D2R = Math.PI / 180;
const EASES = {
  linear: (x) => x,
  in: (x) => x * x * x,
  out: (x) => 1 - (1 - x) ** 3,
  inout: (x) => x * x * x * (x * (x * 6 - 15) + 10),
};
const BASE_FOV = 50;   // focale verticale (cadre 9:16 : la largeur, etroite, decide du recul ; les tetes en bloc sont larges)

// hauteur visible (en unites du monde) au niveau du sujet, et point vise en fraction de la hauteur du sujet
// Regle (retour de Youssef, 20/11) : le personnage ne doit pas manger l'ecran ; on voit le decor autour de lui.
// Tailles = 1,5 fois plus de recul que la v2 ; « medium » montre le corps entier et la piece autour.
export const SIZES = {
  'extreme-wide': { H: 32, y: 0.45 },
  wide: { H: 16, y: 0.5 },
  full: { H: 8.4, y: 0.5 },
  medium: { H: 6.4, y: 0.6 },
  close: { H: 4.4, y: 0.7 },
  'extreme-close': { H: 2.5, y: 0.76 },
};
const MAX_FOV = 80;          // au-dela, l'image se deforme trop
const ACTOR_R = 1.15;       // la camera ne rentre jamais dans un personnage (rayon autour de son axe)
export const ANGLES = { front: 0, '3q-left': 35, '3q-right': -35, left: 90, right: -90, back: 180, '3q-back-left': 145, '3q-back-right': -145 };
export const VERTS = { eye: 4, low: -20, high: 30, top: 78 };
export const MOVES = ['push', 'pull', 'orbit', 'arc', 'crane-up', 'crane-down', 'tilt-up', 'tilt-down', 'reveal', 'pan-left', 'pan-right', 'track', 'follow', 'dolly-zoom', 'crash-zoom', 'lock', 'drift', 'static'];

// bruit deterministe (camera a l'epaule)
function noise(t, seed) {
  return 0.5 * Math.sin(t * 1.7 + seed) + 0.3 * Math.sin(t * 3.9 + seed * 2.1) + 0.2 * Math.sin(t * 7.3 + seed * 0.7);
}

// world : { anchors, marks } ; who(name, t) -> { pos, facing, height, head } ou null
export function createDirector(world, who, names = () => []) {
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const tmp = v3(0, 0, 0);

  // ---- ce qui peut se mettre entre la camera et le sujet (meubles, murs, voitures) ----
  const ray = new THREE.Raycaster();
  const actorOf = (o) => { for (let p = o; p; p = p.parent) if (p.userData.actor) return p.userData.actor; return null; };
  const shown = (o) => { for (let p = o; p; p = p.parent) { if (!p.visible || p.userData.noBlock) return false; } const m = [].concat(o.material || [])[0]; return !m || (m.colorWrite !== false && !(m.transparent && m.opacity < 0.35)); };
  // distance libre depuis la cible vers la camera (Infinity si rien ne gene)
  // les AUTRES personnages bouchent aussi la vue (seul le sujet filme est ignore)
  function clearFrom(target, pos, subject = null) {
    const objs = [...(world.blockers || []), ...(world.actorGroups ? world.actorGroups() : [])];
    if (!objs.length) return Infinity;
    const d0 = pos.clone().sub(target), L = d0.length(); if (L < 0.05) return Infinity;
    // rayon « epais » : l'axe + 4 rayons qui partent des bords du sujet (un meuble a cote de l'axe cache aussi l'image)
    const side = v3(d0.z, 0, -d0.x).normalize();
    // (un meuble bas devant le bas du cadre est accepte, comme au cinema : on ne compte un rayon de bord que si deux sont coupes)
    const hits = [];
    for (const o of [v3(0, 0, 0), side.clone().multiplyScalar(0.6), side.clone().multiplyScalar(-0.6), v3(0, 0.5, 0)]) {
      const from = target.clone().add(o), d = pos.clone().sub(from), l = d.length(); let hd = Infinity;
      ray.set(from, d.divideScalar(l)); ray.near = 0.45; ray.far = l + 0.4;
      for (const h of ray.intersectObjects(objs, true)) { const a = actorOf(h.object); if ((a === null || (a !== subject && subject)) && shown(h.object)) { if (h.distance < l - 0.2) hd = h.distance * L / l; break; } }
      hits.push(hd);
    }
    const edges = hits.slice(1).sort((a, b) => a - b);
    return Math.min(hits[0], edges[1]);
  }

  // un point nomme : personnage (tete), ancre, ou "x,y,z"
  function pointOf(name, t, part = 'head') {
    if (!name) return null;
    if (name instanceof THREE.Vector3) return name.clone();
    const s = who(name, t);
    if (s) return part === 'feet' ? s.pos.clone() : part === 'chest' ? s.pos.clone().setY(s.pos.y + s.height * 0.6) : s.head.clone();
    if (world.anchors[name]) return world.anchors[name].clone();
    if (world.marks[name]) return world.marks[name].pos.clone().setY(world.marks[name].pos.y + 1.7);
    const m = /^(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/.exec(name);
    if (m) return v3(+m[1], +m[2], +m[3]);
    return null;
  }

  // parametres de depart / d'arrivee d'un plan simple (sujet + taille + angle), puis interpolation
  function baseParams(cam, subj) {
    const sz = SIZES[cam.size] || SIZES.medium;
    const fov = cam.fov || BASE_FOV;
    const dist = sz.H / (2 * Math.tan((fov * D2R) / 2));
    return {
      az: (ANGLES[cam.angle] ?? 0) * D2R + (cam.side === 'left' ? 0.12 : cam.side === 'right' ? -0.12 : 0),
      el: (VERTS[cam.vert] ?? VERTS.eye) * D2R,
      dist, lookY: sz.y, fov, raise: 0, panYaw: 0, panPitch: 0,
      size: cam.size || 'medium',
    };
  }

  function applyMoves(cam, p0) {
    const p1 = { ...p0 };
    const mv = cam.moves || [];
    const has = (m) => mv.find((x) => x.type === m);
    if (!mv.length || has('drift')) { p1.dist *= 0.965; p1.az += 0.035; }                 // respiration : jamais d'image morte
    if (has('push')) { const a = has('push').amt ?? 0.4; p0.dist *= 1 + a * 0.6; p1.dist *= 1 - a * 0.55; }
    if (has('pull')) { const a = has('pull').amt ?? 0.6; p0.dist *= 1 - a * 0.35; p1.dist *= 1 + a * 1.1; }
    if (has('orbit')) p1.az += (has('orbit').amt ?? 90) * D2R;
    if (has('arc')) p1.az += (has('arc').amt ?? 30) * D2R;
    if (has('crane-up')) { p0.el = -8 * D2R; p0.raise = -0.6; p1.el = (has('crane-up').amt ?? 40) * D2R; p1.raise = 1.2; }
    if (has('crane-down')) { p0.el = (has('crane-down').amt ?? 45) * D2R; p0.raise = 1.4; p1.el = 2 * D2R; p1.raise = 0; }
    if (has('tilt-up') || has('reveal')) {                           // des pieds a la tete
      p0.lookY = 0.06; p0.el = 12 * D2R; p0.dist = Math.min(p0.dist, SIZES.medium.H / (2 * Math.tan((p0.fov * D2R) / 2)));
      p1.lookY = Math.max(p1.lookY, 0.8); p1.el = 6 * D2R; p1.dist = SIZES.medium.H / (2 * Math.tan((p1.fov * D2R) / 2)) * 1.15;
      if (has('reveal')) p1.az += (has('reveal').amt ?? 360) * D2R;
    }
    if (has('tilt-down')) { p0.lookY = 0.85; p1.lookY = 0.1; p1.el = -10 * D2R; }
    if (has('pan-left')) { p0.panYaw = (has('pan-left').amt ?? 35) * D2R; p1.panYaw = 0; }
    if (has('pan-right')) { p0.panYaw = -(has('pan-right').amt ?? 35) * D2R; p1.panYaw = 0; }
    if (has('dolly-zoom')) { p1.dist = p0.dist * 0.5; p1.fov = 2 * Math.atan(Math.tan((p0.fov * D2R) / 2) * 2) / D2R; }
    if (has('crash-zoom')) { p1.fov = p0.fov * 0.45; p1.crash = 1; }
    return p1;
  }

  // position et cible d'un plan standard a partir des parametres interpoles
  function solve(p, subj, look) {
    const yaw = subj.facing + p.az;
    const lookPt = subj.pos.clone().setY(subj.pos.y + subj.height * p.lookY);
    if (look) lookPt.lerp(look, 0.0);
    const dir = v3(Math.sin(yaw) * Math.cos(p.el), Math.sin(p.el), Math.cos(yaw) * Math.cos(p.el));
    const pos = lookPt.clone().addScaledVector(dir, p.dist);
    pos.y += p.raise;
    pos.y = Math.max(pos.y, subj.pos.y + 0.18);      // jamais sous le sol
    let target = lookPt;
    if (p.panYaw || p.panPitch) {
      const d = target.clone().sub(pos), r = d.length();
      const a = Math.atan2(d.x, d.z) + p.panYaw, e = Math.asin(clamp(d.y / r, -1, 1)) + p.panPitch;
      target = pos.clone().add(v3(Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r, Math.cos(a) * Math.cos(e) * r));
    }
    return { pos, target };
  }

  // piece contenant un point, et distance maximale de recul de la camera depuis la cible dans cette piece
  const roomOf = (pt) => (world.rooms || []).find((r) => pt.x > r.min.x - 0.3 && pt.x < r.max.x + 0.3 && pt.y > r.min.y - 1 && pt.y < r.max.y + 1 && pt.z > r.min.z - 0.3 && pt.z < r.max.z + 0.3);
  function allowed(pos, target, room) {
    const want = pos.distanceTo(target), dirv = pos.clone().sub(target).normalize();
    if (pos.clone().clamp(room.min, room.max).distanceToSquared(pos) < 1e-6) return want;
    let lo = 0, hi = want;
    for (let it = 0; it < 18; it++) { const m = (lo + hi) / 2, q = target.clone().addScaledVector(dirv, m); if (q.clone().clamp(room.min, room.max).distanceToSquared(q) < 1e-6) lo = m; else hi = m; }
    return lo;
  }
  const azCache = new WeakMap(), blockCache = new WeakMap();
  const pathCache = new WeakMap();
  function flyPath(cam, t0) {
    if (pathCache.has(cam)) return pathCache.get(cam);
    const pts = cam.fly.map((n) => pointOf(n, t0, 'head')).filter(Boolean);
    const curve = pts.length > 1 ? new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5) : null;
    pathCache.set(cam, curve);
    return curve;
  }

  // shot = { start, end, cam } ; t absolu. Retourne { pos, target, fov, roll, focus, crash }
  function frame(shot, t, idx = 0) {
    const cam = shot.cam || {};
    const span = Math.max(0.01, shot.end - shot.start);
    const e = EASES[cam.ease] || EASES.inout;
    const k = e(clamp((t - shot.start) / span));
    const subjName = cam.on || cam.ots?.[1] || cam.pov || null;
    const lockT = cam.moves?.some((m) => m.type === 'track' || m.type === 'follow') ? t : null;
    let out;

    if (cam.fly) {
      const curve = flyPath(cam, shot.start);
      const pos = curve ? curve.getPointAt(k) : pointOf(cam.fly[0], t);
      let target;
      if (cam.look === 'ahead' || !cam.look) target = curve ? curve.getPointAt(clamp(k + 0.04)).addScaledVector(curve.getTangentAt(clamp(k + 0.04)), 4) : pos.clone().add(v3(0, 0, -1));
      else target = pointOf(cam.look, t);
      if (cam.lookTo) target.lerp(pointOf(cam.lookTo, t), k);
      if (target.distanceTo(pos) < 2 && curve) target = pos.clone().addScaledVector(curve.getTangentAt(clamp(k)), 6).setY(pos.y - 1.5);
      out = { pos, target, fov: cam.fov || BASE_FOV, free: true };
    } else if (cam.pov) {
      const s = who(cam.pov, t);
      if (!s) {   // camera posee sur une ancre (ex. le trepied de Dex) qui regarde une cible
        const tgt0 = pointOf(cam.look, t), pos = pointOf(cam.pov, t);
        const tgt = tgt0 || pos.clone().add(v3(0, 0, -1));
        pos.addScaledVector(tgt.clone().sub(pos).normalize(), Math.min(0.9, pos.distanceTo(tgt) * 0.3));   // a la lentille : devant le boitier et la ring light, sans avancer vers le sujet
        out = { pos, target: tgt, fov: cam.fov || 64, free: true };   // objectif grand-angle de camescope
      } else {
      const tgt = pointOf(cam.look, t) || s.head.clone().add(v3(Math.sin(s.facing) * 5, 0, Math.cos(s.facing) * 5));
      const fwd = tgt.clone().sub(s.head).setY(0).normalize();
      const pos = s.head.clone().addScaledVector(fwd, 0.12).add(v3(0, 0.05, 0));   // dans les yeux (le corps du personnage est cache pendant ce plan, cine.js)
      out = { pos, target: tgt, fov: cam.fov || 48 };
      }
    } else if (cam.selfie) {
      // autoportrait au telephone, bras tendu : objectif devant le visage, un peu au-dessus et du cote de la main droite
      const s = who(cam.selfie, t);
      const fwd = v3(Math.sin(s.facing), 0, Math.cos(s.facing)), right = v3(Math.cos(s.facing), 0, -Math.sin(s.facing));
      const back = cam.size === 'close' ? 1.7 : cam.size === 'wide' ? 2.8 : 2.2;
      // le bras part vers la droite de l'image (gauche de la camera) : l'objectif reste dans l'axe du visage, le bras ne le cache pas
      const pos = s.head.clone().addScaledVector(fwd, back).addScaledVector(right, 0.12).add(v3(0, 0.3, 0));
      out = { pos, target: s.head.clone().add(v3(0, -0.3, 0)), fov: cam.fov || 68 };
      cam.handheld ??= 0.4;
    } else if (cam.ots) {
      const [aN, bN] = cam.ots;
      const a = who(aN, t), bp = pointOf(bN, t);
      const ab = bp.clone().sub(a.head).setY(0).normalize();
      // cote fixe pour la scene (regle des 180 degres) : la normale a la ligne A-B, orientee par l'ordre alphabetique des noms
      let n = v3(ab.z, 0, -ab.x); if (aN > bN) n.negate();
      if (cam.side === 'left') n.negate();
      const back = (cam.size === 'close' ? 3.2 : cam.size === 'wide' ? 6 : 4.4);
      const pos = a.head.clone().addScaledVector(ab, -back).addScaledVector(n, cam.size === 'close' ? 1.4 : 1.8).add(v3(0, 0.6, 0));
      const target = bp.clone().addScaledVector(n, -0.1);
      const pushK = cam.moves?.some((m) => m.type === 'push') ? lerp(1, 0.75, k) : 1;
      pos.lerp(target, 1 - pushK);
      out = { pos, target, fov: cam.fov || 44 };
    } else if (cam.insert) {
      const p = pointOf(cam.insert, t);
      const lead = who(cam.on || world.lead || 'DEX', t);
      const toward = lead ? lead.pos.clone().setY(p.y).sub(p) : v3(0, 0, 1);
      const base = Math.atan2(toward.x, toward.z);   // l'objet est filme depuis le cote du personnage (l'interieur de la piece)
      const az = base + ((ANGLES[cam.angle] ?? 15) + (cam.moves?.find((m) => m.type === 'orbit')?.amt ?? 20) * k) * D2R;
      const el = (VERTS[cam.vert] ?? 18) * D2R;
      const push = cam.moves?.some((m) => m.type === 'push') ? lerp(1.25, 0.8, k) : lerp(1.05, 0.95, k);
      const d = 2.6 * push * (cam.size === 'extreme-close' ? 0.6 : cam.size === 'wide' ? 2 : 1);
      out = { pos: p.clone().add(v3(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d)), target: p, fov: cam.fov || 38 };
    } else {
      const s = who(subjName || 'DEX', lockT ?? t) || who(subjName || 'DEX', t);
      if (!s) return { pos: v3(0, 2, 8), target: v3(0, 1.5, 0), fov: BASE_FOV, roll: 0 };
      // sujet fige au debut du plan (camera posee) sauf track/follow : la camera reste en place et pivote pour suivre
      const sStart = lockT == null ? who(subjName || 'DEX', shot.start) : s;
      const ref = cam.moves?.some((m) => m.type === 'follow') ? { ...s, facing: s.facing } : sStart;
      const p0 = baseParams(cam, ref);
      if (cam.moves?.some((m) => m.type === 'follow')) { p0.az = Math.PI; p0.el = 12 * D2R; }
      const p1 = applyMoves(cam, p0);
      const p = {};
      for (const key of Object.keys(p0)) p[key] = typeof p0[key] === 'number' ? lerp(p0[key], p1[key], k) : p0[key];
      // angle « triche » comme sur un plateau : si le mur empeche de reculer assez, on tourne autour du sujet jusqu'a trouver la place
      if (!azCache.has(cam)) {
        let delta = 0;
        const s0 = solve(p0, sStart, null), room = roomOf(s0.target);
        if (room && !cam.strict && !cam.moves?.some((m) => ['follow', 'track', 'reveal', 'orbit'].includes(m.type))) {
          // place libre = le mur de la piece ET les meubles entre le sujet et la camera
          const ratio = (sol) => Math.min(allowed(sol.pos, sol.target, room), clearFrom(sol.target, sol.pos, subjName || 'DEX') - 0.35) / sol.pos.distanceTo(sol.target);
          if (ratio(s0) < 0.8) {
            let best = 0, bestR = ratio(s0);
            for (const d of [25, -25, 50, -50, 75, -75, 100, -100]) {   // jamais au point de filmer le dos a la place du visage
              const r = ratio(solve({ ...p0, az: p0.az + d * D2R }, sStart, null));
              if (r > bestR + 0.02) { best = d; bestR = r; }
              if (r >= 0.9) break;
            }
            delta = best * D2R;
          }
        }
        azCache.set(cam, delta);
      }
      p.az += azCache.get(cam);
      const sol = solve(p, ref, null);
      // camera posee : elle garde sa position de rig mais regarde ou est le sujet maintenant
      if (lockT == null && sStart !== s) {
        const now = s.pos.clone().setY(s.pos.y + s.height * p.lookY);
        sol.target.lerp(now, 0.85);
      }
      if (cam.look) sol.target.lerp(pointOf(cam.look, t), 0.5);
      out = { pos: sol.pos, target: sol.target, fov: p.fov, crash: p1.crash ? k : 0 };
    }

    // la camera reste dans la piece ou se trouve ce qu'elle filme (comme sur un vrai plateau) ; la focale s'elargit pour garder le cadre
    if (!out.free && world.rooms) {
      const room = roomOf(out.target);
      if (room) {
        const before = out.pos.distanceTo(out.target);
        const lo = allowed(out.pos, out.target, room);
        if (lo < before - 1e-4) {
          // on recule le long de la ligne de visee jusqu'au bord de la piece, puis on compense par la focale
          const dirv = out.pos.clone().sub(out.target).normalize();
          const after = Math.max(0.6, lo);
          out.pos = out.target.clone().addScaledVector(dirv, after);
          out.fov = Math.min(MAX_FOV, 2 * Math.atan(Math.tan((out.fov * D2R) / 2) * before / after) / D2R);
        }
      }
    }

    // meuble ou objet entre la camera et le sujet : on avance devant lui (comme un cadreur), une seule fois par plan
    // (pas image par image : sinon la camera sauterait quand un bord d'objet passe)
    if (!out.free && !cam._raw && !cam.ots && !cam.pov && !cam.selfie && world.blockers?.length) {
      if (!blockCache.has(cam)) {
        let worst = 1;
        for (const kk of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
          const tt = shot.start + kk * span, o = frame({ ...shot, cam: { ...cam, _raw: true } }, tt, idx);
          const L = o.pos.distanceTo(o.target), c = clearFrom(o.target, o.pos, subjName || (cam.insert ? '__none' : 'DEX'));
          if (c < L + 0.35) worst = Math.min(worst, Math.max(0.25, (c - 0.35) / L));
        }
        blockCache.set(cam, worst);
      }
      const sc = blockCache.get(cam);
      if (sc < 0.999) {
        const before = out.pos.distanceTo(out.target), after = before * sc;
        out.pos = out.target.clone().addScaledVector(out.pos.clone().sub(out.target).normalize(), after);
        out.fov = Math.min(MAX_FOV, 2 * Math.atan(Math.tan((out.fov * D2R) / 2) * before / after) / D2R);
      }
    }
    // jamais dans un personnage : on sort la camera du volume de chaque acteur visible
    for (const n of names()) {
      const s = who(n, t); if (!s) continue;
      const dx = out.pos.x - s.pos.x, dz = out.pos.z - s.pos.z, r = Math.hypot(dx, dz);
      if (r < ACTOR_R && out.pos.y > s.pos.y - 0.3 && out.pos.y < s.pos.y + s.height + 0.4) {
        const k = r > 1e-3 ? ACTOR_R / r : 1; out.pos.x = s.pos.x + (r > 1e-3 ? dx : ACTOR_R) * k; out.pos.z = s.pos.z + (r > 1e-3 ? dz : 0) * k;
      }
    }

    // jamais dans une voiture (09/12) : sous le toit d'une voiture (rectangle gonfle de 0,4 m), la camera passe au-dessus du toit
    if (out.pos.y < 2.3) for (const r of world.cars || []) {
      const dx = out.pos.x - r.x, dz = out.pos.z - r.z, lx = dx * Math.cos(r.yaw) - dz * Math.sin(r.yaw), lz = dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw);
      if (Math.abs(lx) < r.hx + 0.4 && Math.abs(lz) < r.hz + 0.4) { out.pos.y = 2.3; break; }
    }

    // camera a l'epaule, inclinaison
    const hh =cam.handheld ?? (cam.pov ? 0.35 : 0);
    if (hh) {
      const sd = idx * 3.17;
      out.pos.add(v3(noise(t, sd) * 0.05 * hh, noise(t, sd + 9) * 0.04 * hh, noise(t, sd + 4) * 0.03 * hh));
      out.target.add(v3(noise(t * 0.8, sd + 2) * 0.09 * hh, noise(t * 0.8, sd + 5) * 0.07 * hh, 0));
    }
    out.roll = (cam.dutch || 0) * D2R;
    const fName = cam.focus || subjName;
    const fp = fName ? pointOf(fName, t) : out.target;
    out.focus = fp ? fp.distanceTo(out.pos) : out.pos.distanceTo(out.target);
    return out;
  }

  return { frame, pointOf, clearFrom };
}

// ---------- mise en scene automatique (quand le script ne dit rien de la camera) ----------
// Regles : premier plan d'un lieu = plan d'ensemble qui avance ; dialogue a deux = champ / contre-champ par-dessus l'epaule
// (meme cote : regle des 180 degres) ; un seul personnage = alternance plan moyen 3/4 et gros plan ; deplacement = suivi.
export function autoCam(shot, i, prev, ctx) {
  const speaker = shot.lines?.[0]?.speaker || ctx.lead;
  const others = (shot.present || []).filter((n) => n !== speaker);
  if (shot.newSet) return { size: 'wide', angle: '3q-left', vert: 'high', on: speaker, moves: [{ type: 'push', amt: 0.35 }] };
  if (shot.walking) return { size: 'full', angle: '3q-right', on: shot.walking, moves: [{ type: 'track' }] };
  if (others.length) return { ots: [others[0], speaker], size: i % 3 === 2 ? 'close' : 'medium', moves: [{ type: 'push', amt: 0.2 }] };
  const pick = i % 4;
  if (pick === 0) return { size: 'medium', angle: '3q-left', on: speaker, moves: [{ type: 'push', amt: 0.25 }] };
  if (pick === 1) return { size: 'close', angle: 'front', on: speaker, moves: [{ type: 'drift' }] };
  if (pick === 2) return { size: 'medium', angle: '3q-right', vert: 'low', on: speaker, moves: [{ type: 'arc', amt: -20 }] };
  return { size: 'close', angle: '3q-left', on: speaker, moves: [{ type: 'push', amt: 0.2 }] };
}
