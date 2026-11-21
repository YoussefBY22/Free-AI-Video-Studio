/* Plan painter for « Film muet 2 » : turns the script's timed actions (film.plans[].acts) into a tonal 4:3 / 3:4 frame.
   Deterministic : everything is replayed from the plan start up to the (hand-cranked) time asked, nothing is kept between frames.
   Units : X in the script = frame widths (0 = left edge, 1 = right edge, can go beyond), world px = X * PW. Y of props = heads above the floor.
   Adapted from the Lemo-Opuscar silent-film demo (palmsAt / poseAt idea; MIT, Copyright (c) 2026 Lemomo (LemoLab), licence text at the top of ./ink.js). */
import { drawFigure, solve, projector, BODY, walkBob, runBob } from './figure.js';
import { setFrame, S as IS } from './ink.js';
import { makeChar } from './chars2.js';
import { poseByName, EXPRS, clonePose, mixPose, ARMS_LOCKED, walkPose, runPose } from './poses2.js';
import { drawProp, propBase, ROLLS } from './props2.js';
import { SETS, contactShadow } from './sets2.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const nums = (s) => (String(s).match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
const after = (s, key) => { const m = new RegExp(`\\b${key}\\s+(-?[\\d.]+)`, 'i').exec(s); return m ? parseFloat(m[1]) : null; };
const YAWS = { right: 90, left: -90, right34: 55, left34: -55, camera: 0, front: 0, away: 180, back: 180 };

// ---------- geometry of the world for one plan ----------
export function metrics(PW, PH) { return { PW, PH, gy: PH * .87, s: PH * (PW < PH ? .099 : .082) }; }   // vertical frames : bigger figures, readable on a phone

function palms(ch, opt) {
  const B = BODY[ch.body || 'adult'], J = solve(opt.pose, B), s = opt.scale;
  const low = Math.min(J.legs.L.sole[1], J.legs.R.sole[1], J.legs.L.toe[1], J.legs.R.toe[1], J.legs.L.heel[1], J.legs.R.heel[1]);
  const pr = projector(opt.x, opt.ground + low * s, s, opt.yaw);
  const hc = (side) => { const a = pr.P(J.arms[side].wr), c = pr.P(J.arms[side].hand); return [(a[0] + c[0] * 2) / 3, (a[1] + c[1] * 2) / 3]; };
  const l = hc('L'), r = hc('R');
  return { mid: [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2 - s * .04], L: pr.P(J.arms.L.hand), R: pr.P(J.arms.R.hand), head: pr.P(J.head) };
}

// ---------- compile the acts of a plan (parsed once per plan) ----------
function compilePlan(plan, film) {
  const by = {};
  for (const a of plan.acts) {
    const o = { t: a.t, who: a.who, verb: a.verb, raw: a.args || '' };
    const n = nums(o.raw), w = o.raw.toLowerCase().split(/\s+/).filter(Boolean);
    if (film.cast[a.who]) {
      if (a.verb === 'at') { o.x = n[0]; const f = /face\s+(\w+)/i.exec(o.raw); if (f) o.face = f[1].toLowerCase(); }
      else if (a.verb === 'walk' || a.verb === 'run') { o.x = n[0]; o.over = after(o.raw, 'over'); }
      else if (a.verb === 'face') { o.face = w[0]; o.over = after(o.raw, 'over'); }
      else if (a.verb === 'pose' || a.verb === 'expr' || a.verb === 'look') { o.name = w[0]; o.over = after(o.raw, 'over'); }
      else if (a.verb === 'jump') o.h = n[0] ?? 1;
    } else {
      if (a.verb === 'at') { o.x = n[0]; o.yname = /\b(bench|floor|shelf)\b/i.exec(o.raw)?.[1]?.toLowerCase(); o.y = n.length > 1 ? n[1] : null; }
      else if (a.verb === 'held') { o.holder = (w[0] || '').toUpperCase(); o.hand = w[1] === 'l' || w[1] === 'left' ? 'L' : w[1] === 'r' || w[1] === 'right' ? 'R' : 'both'; }
      else if (a.verb === 'move') { o.x = n[0]; o.yname = /\b(bench|floor)\b/i.exec(o.raw)?.[1]?.toLowerCase(); o.y = o.yname ? null : (n.length > 1 && !/over/.test(w[1] || '') ? n[1] : null); o.over = after(o.raw, 'over') ?? 1; o.arc = after(o.raw, 'arc') ?? 0; }
      else if (a.verb === 'roll') { o.x = n[0]; o.over = after(o.raw, 'over') ?? 1; }
      else if (a.verb === 'fall') { o.yname = /\b(bench|floor)\b/i.exec(o.raw)?.[1]?.toLowerCase() || 'floor'; o.over = after(o.raw, 'over'); }
      else if (a.verb === 'give') { o.to = (w[0] || '').toUpperCase(); o.over = after(o.raw, 'over') ?? .6; }
      else if (a.verb === 'wobble' || a.verb === 'spin' || a.verb === 'ring') o.over = n[0] ?? 1;
    }
    (by[a.who] = by[a.who] || []).push(o);
  }
  for (const k in by) by[k].sort((a, b) => a.t - b.t);
  return by;
}

// ---------- actor replay ----------
function actorAt(name, list, lt, ch, M) {
  const { PW, s } = M;
  const st = { x: null, yaw: { from: 90, to: 90, t0: -9, dur: .3 }, pose: { from: poseByName('stand'), to: 'stand', t0: -9, dur: .35 }, expr: 'deadpan', gait: null, vis: false, hops: [], trem: false, look: null, wink: [], take: [] };
  const poseNow = (t) => { const k = ss((t - st.pose.t0) / st.pose.dur), tgt = clonePose(poseByName(st.pose.to, t - st.pose.t0)); delete tgt.expr; return mixPose(st.pose.from, tgt, k); };
  const yawNow = (t) => lerp(st.yaw.from, st.yaw.to, ss((t - st.yaw.t0) / st.yaw.dur));
  const xNow = (t) => { const g = st.gait; if (!g) return st.x; if (t >= g.t1) return g.x1; if (t <= g.t0) return g.x0; const u = (t - g.t0) / (g.t1 - g.t0); return lerp(g.x0, g.x1, g.kind === 'run' ? u : u * u * (3 - 2 * u) * .35 + u * .65); };
  const setPose = (t, name, dur) => { const from = poseNow(t); st.pose = { from, to: name, t0: t, dur: dur ?? .35 }; const e = poseByName(name).expr; if (e) st.expr = e; };
  for (const a of list) {
    if (a.t > lt) break;
    st.vis = true;
    if (a.verb === 'at') { st.x = a.x ?? .5; st.gait = null; if (a.face) { const y = YAWS[a.face] ?? 90; st.yaw = { from: y, to: y, t0: -9, dur: .01 }; } }
    else if (a.verb === 'walk' || a.verb === 'run') {
      const cur = st.x == null ? (a.x > .5 ? -.18 : 1.18) : xNow(a.t); if (st.x == null) st.x = cur;
      const dist = Math.abs(a.x - cur) * PW, sp = a.verb === 'run' ? PW * .5 : PW * .17, dur = a.over ?? Math.max(.3, dist / sp);
      st.x = cur; st.gait = { kind: a.verb, t0: a.t, t1: a.t + dur, x0: cur, x1: a.x, ph0: 0 };
      const ty = a.x >= cur ? 90 : -90; st.yaw = { from: yawNow(a.t), to: ty, t0: a.t, dur: .22 };
    } else if (a.verb === 'face') { const y = YAWS[a.face] ?? 90; st.yaw = { from: yawNow(a.t), to: y, t0: a.t, dur: a.over ?? .3 }; }
    else if (a.verb === 'pose') setPose(a.t, a.name, a.over ?? (a.name === 'doubletake' || a.name === 'stop' ? .12 : .4));
    else if (a.verb === 'hold') setPose(a.t, 'hold', .4);
    else if (a.verb === 'stop') { setPose(a.t, 'stop', .1); if (st.gait) { st.x = xNow(a.t); st.gait = null; } }
    else if (a.verb === 'expr') st.expr = a.name;
    else if (a.verb === 'look') st.look = { name: a.name, t0: a.t };
    else if (a.verb === 'wink') st.wink.push([a.t, a.t + .85]);
    else if (a.verb === 'doubletake') st.take.push([a.t, a.t + .7]);
    else if (a.verb === 'tremble') st.trem = true;
    else if (a.verb === 'jump') st.hops.push([a.t, a.t + .55, a.h]);
  }
  if (!st.vis || st.x == null) return { vis: false };
  let pose = poseNow(lt), x = xNow(lt), yaw = yawNow(lt), bob = 0;
  const g = st.gait;
  if (g && lt >= g.t0 && lt <= g.t1) {
    const dist = Math.abs(x - g.x0) * PW, stride = s * (g.kind === 'run' ? 4.4 : 2.7), ph = dist / stride, gp = g.kind === 'run' ? runPose(ph, 1) : walkPose(ph, 1);
    const w = Math.min(ss((lt - g.t0) / .18), ss((g.t1 - lt) / .15));
    const tgt = clonePose(pose); tgt.L = gp.L; tgt.R = gp.R; tgt.lean = Math.max(tgt.lean, gp.lean); tgt.flutter = gp.flutter;
    if (!ARMS_LOCKED.has(st.pose.to)) { tgt.aL = gp.aL; tgt.aR = gp.aR; }
    pose = mixPose(pose, tgt, w);
    bob = (g.kind === 'run' ? runBob(ph, s) : walkBob(ph, s)) * w;
  }
  // gags: double take = snap to alarm for .7 s (a little hop) then back ; wink = expression only
  let expr = st.expr;
  for (const [t0, t1] of st.take) if (lt >= t0 && lt < t1) { const al = clonePose(poseByName('doubletake')); delete al.expr; pose = mixPose(pose, al, lt < t0 + .1 ? 1 : 1 - ss((lt - t0 - .45) / .25)); expr = 'alarm'; if (lt < t0 + .35) bob -= Math.sin((lt - t0) / .35 * Math.PI) * s * .34; }
  for (const [t0, t1] of st.wink) if (lt >= t0 && lt < t1) expr = 'wink';
  for (const [t0, t1, h] of st.hops) if (lt >= t0 && lt < t1) bob -= Math.sin((lt - t0) / (t1 - t0) * Math.PI) * s * h;
  if (st.look) { const L = st.look.name; if (L === 'audience' || L === 'camera') pose.headTurn = -yaw * Math.PI / 180 * .95; else if (L === 'left') pose.headTurn = (-90 - yaw) * Math.PI / 180 * .5; else if (L === 'right') pose.headTurn = (90 - yaw) * Math.PI / 180 * .5; }
  if (ch.stoop && !(st.pose.to === 'lift' || st.pose.to === 'cheer' || st.pose.to === 'proud')) { pose.lean += ch.stoop; pose.nod += ch.stoop * .6; }
  const ex = { ...(EXPRS[expr] || EXPRS.deadpan) };
  if (expr === 'wink') { ex.wink = 1; ex.winkAmt = ss(Math.min((lt - (st.wink.find((w) => lt >= w[0] && lt < w[1])?.[0] ?? lt)) / .12, 1)); }
  if (st.look && (st.look.name === 'audience' || st.look.name === 'camera')) ex.look = [0, 0];
  if (st.trem) { const w = Math.sin(lt * 41) * .06 + Math.sin(lt * 67) * .03; for (const k of ['aL', 'aR']) if (pose[k]) pose[k] = { ...pose[k], fl: pose[k].fl + w, wr: (pose[k].wr || 0) + w * 2.2 }; }
  pose.expr = ex;
  return { vis: true, x: x * PW, yaw, pose, bob, expr, moving: !!(g && lt > g.t0 && lt < g.t1) };
}

// ---------- prop replay ----------
const GRAV = 2.3;   // x PH per s^2
function propAt(name, list, lt, spec, M, anch, figs, chars) {
  const { PW, PH, gy, s } = M, r = s * propBase(spec.kind) * (spec.size || 1), rest = (yn, yh) => (yn === 'bench' ? anch.benchY : yn === 'floor' || yn == null ? gy : gy - (yh ?? 0) * s);
  const st = { x: null, surf: gy, y: null, rot: 0, holder: null, hand: 'both', vis: false, mv: null, shown: true, wob: [], ring: [], spin: [] };
  const bottom = (k) => (spec.kind === 'clock' ? r * 1.1 : spec.kind === 'letter' ? r : r);
  const cur = (t) => {                // position at time t, ignoring holders
    if (!st.mv) return { x: st.x, y: st.y ?? st.surf - bottom(), rot: st.rot };
    const m = st.mv, u = clamp((t - m.t0) / Math.max(.001, m.t1 - m.t0));
    if (m.kind === 'roll') {
      const x = lerp(m.x0, m.x1, Math.pow(u, 1.15)), rot = m.rot0 + (x - m.x0) / r; let y = m.y0;
      if (m.surf === 'bench' && x > anch.benchX1 + r * .2 && anch.benchX1 < PW * 1.5) {
        const xe = anch.benchX1 + r * .2, ue = Math.pow(clamp((xe - m.x0) / (m.x1 - m.x0 || 1)), 1 / 1.15), te = m.t0 + ue * (m.t1 - m.t0), dt = Math.max(0, t - te), drop = .5 * GRAV * PH * dt * dt, floorY = gy - bottom();
        y = m.y0 + drop; if (y > floorY) { const tf = Math.sqrt(2 * (floorY - m.y0) / (GRAV * PH)), tb = dt - tf; y = floorY - (tb > 0 && tb < .42 ? Math.abs(Math.sin(tb / .42 * Math.PI)) * s * .55 * (1 - tb / .42) : 0); }
      }
      return { x, y, rot };
    }
    if (m.kind === 'fall') { const e = u * u; let y = lerp(m.y0, m.y1, e); if (u >= 1) { const tb = t - m.t1; y = m.y1 - (tb < .36 ? Math.abs(Math.sin(tb / .36 * Math.PI)) * s * .45 * (1 - tb / .36) : 0); } return { x: m.x0, y, rot: m.rot0 }; }
    const e = ss(u); return { x: lerp(m.x0, m.x1, e), y: lerp(m.y0, m.y1, e) - 4 * (m.arc || 0) * s * u * (1 - u), rot: m.rot0 + (m.spin || 0) * e };
  };
  const settle = (t) => { const c = cur(t); st.x = c.x; st.y = c.y; st.rot = c.rot; if (st.mv && st.mv.kind === 'roll') st.surf = st.mv.surf === 'bench' && c.x <= anch.benchX1 + r * .2 ? anch.benchY : gy; if (st.mv && st.mv.kind === 'fall') st.surf = st.mv.surfTo; st.mv = null; };
  let give = null;
  for (const a of list) {
    if (a.t > lt) break;
    st.vis = true;
    if (st.mv && lt >= st.mv.t1 && a.t >= st.mv.t1) settle(st.mv.t1);
    if (a.verb === 'at') { st.mv = null; st.x = (a.x ?? .5) * PW; st.surf = rest(a.yname, a.y); st.y = a.yname || a.y == null ? st.surf - bottom() : gy - a.y * s; st.holder = null; give = null; }
    else if (a.verb === 'held') { st.holder = a.holder; st.hand = a.hand; st.mv = null; give = null; }
    else if (a.verb === 'hide') st.shown = false; else if (a.verb === 'show') st.shown = true;
    else if (a.verb === 'wobble') st.wob.push([a.t, a.t + a.over]); else if (a.verb === 'ring') st.ring.push([a.t, a.t + a.over]); else if (a.verb === 'spin') st.spin.push([a.t, a.t + a.over]);
    else if (a.verb === 'give') { give = { to: a.to, t0: a.t, t1: a.t + a.over, from: st.holder }; }
    else { // movements start from where the prop is at that instant
      if (st.holder && figs[st.holder]) { const p = figs[st.holder].palm(a.t, st.hand); st.x = p[0]; st.y = p[1]; st.holder = null; }
      if (st.mv) settle(Math.min(a.t, st.mv.t1)); if (st.x == null) { st.x = (a.x ?? .5) * PW; st.surf = gy; st.y = gy - bottom(); }
      const m = { t0: a.t, x0: st.x, y0: st.y, rot0: st.rot, surf: st.surf === anch.benchY && anch.benchY !== gy ? 'bench' : 'floor' };
      if (a.verb === 'move') { m.kind = 'move'; m.t1 = a.t + a.over; m.x1 = a.x * PW; m.arc = a.arc; m.y1 = a.yname ? (a.yname === 'bench' ? anch.benchY - bottom() : gy - bottom()) : a.y != null ? gy - a.y * s : st.y; st.surf = a.yname === 'bench' ? anch.benchY : a.yname === 'floor' ? gy : st.surf; if (a.y != null && a.y >= 6) st.surf = gy; }
      else if (a.verb === 'roll') { m.kind = 'roll'; m.t1 = a.t + a.over; m.x1 = a.x * PW; }
      else if (a.verb === 'fall') { m.kind = 'fall'; const to = a.yname === 'bench' ? anch.benchY : gy; m.y1 = to - bottom(); m.surfTo = to; m.t1 = a.t + (a.over ?? Math.sqrt(2 * Math.max(0, m.y1 - m.y0) / (GRAV * PH))); }
      st.mv = m;
    }
  }
  if (!st.vis || !st.shown) return { vis: false };
  if (st.mv && lt >= st.mv.t1 && st.mv.kind !== 'roll' && st.mv.kind !== 'fall') settle(st.mv.t1);
  let p = (st.holder && figs[st.holder]) ? (() => { const q = figs[st.holder].palm(lt, st.hand); return { x: q[0], y: q[1], rot: 0, held: true, hand: st.hand }; })() : cur(lt);
  if (give) {
    const u = ss((lt - give.t0) / (give.t1 - give.t0)), a = figs[give.from]?.palm(lt, 'both'), b = figs[give.to]?.palm(lt, 'both');
    if (a && b) { p = { x: lerp(a[0], b[0], u), y: lerp(a[1], b[1], u) - Math.sin(u * Math.PI) * s * .15, rot: 0, held: false }; if (lt >= give.t1) p = { x: b[0], y: b[1], rot: 0, held: true, hand: 'both', holder: give.to }; }
  }
  let rot = p.rot || 0;
  for (const [t0, t1] of st.wob) if (lt >= t0 && lt < t1) rot += Math.sin((lt - t0) * 26) * .22 * (1 - (lt - t0) / (t1 - t0));
  for (const [t0, t1] of st.spin) if (lt >= t0) rot += Math.PI * 4 * ss((lt - t0) / (t1 - t0));
  const ring = st.ring.some(([t0, t1]) => lt >= t0 && lt < t1);
  return { vis: true, x: p.x, y: p.y, rot, r, held: p.held, hand: p.hand, holder: p.holder || st.holder, ring, kind: spec.kind, color: spec.color, spec, giving: !!give && lt < give.t1 };
}

// ---------- the painter ----------
export function createScene(film, PW, PH) {
  const M = metrics(PW, PH), chars = {}, cache = new Map();
  for (const [n, sp] of Object.entries(film.cast)) chars[n] = makeChar(sp);
  const SHADOW_X = M.s * .9;
  // returns { iris: {x, y, r} | null, heads: {...} }
  function paint(g, mask, plan, pi, lt, absT) {
    let C = cache.get(pi); if (!C) { C = { acts: compilePlan(plan, film) }; cache.set(pi, C); }
    const set = SETS[plan.set] || SETS.shop, age = plan.age ?? 0;
    setFrame(absT, { boil: 1 }); IS.sepLine = .5;
    g.fillStyle = '#fff'; g.fillRect(0, 0, PW, PH);
    // 1. actors
    const figs = {}, opts = {};
    // camera position first (needs the tracked actor)
    const cam = plan.cam || { mode: 'fixed' };
    const A0 = {};
    for (const n of Object.keys(film.cast)) A0[n] = actorAt(n, C.acts[n] || [], lt, chars[n], M);
    let camX = 0;
    if (cam.mode === 'track' && A0[cam.who]?.vis) { const a = A0[cam.who]; camX = a.x - PW * (a.yaw >= 0 ? .36 : .64); }
    const ch = plan.clockHold, clockTime = !ch ? lt : lt < ch[0] ? lt : lt < ch[1] ? ch[0] : lt - (ch[1] - ch[0]);
    const sc = { ...M, camX, t: absT, age, clockTime };
    const anch = set.anchors(sc);
    for (const n of Object.keys(film.cast)) {
      const a = A0[n]; if (!a.vis) continue;
      const kid = chars[n].body === 'child', scale = kid ? M.s * 1.02 : M.s;
      const opt = { x: a.x, ground: M.gy + a.bob, scale, yaw: a.yaw, pose: a.pose, t: absT };
      opts[n] = opt;
      figs[n] = { palm: (t, hand) => { const aa = actorAt(n, C.acts[n] || [], t, chars[n], M); if (!aa.vis) return [0, 0]; const q = palms(chars[n], { x: aa.x, ground: M.gy + aa.bob, scale, yaw: aa.yaw, pose: aa.pose }); return hand === 'L' ? q.L : hand === 'R' ? q.R : q.mid; } };
    }
    // 2. props
    const P = {};
    for (const [n, spec] of Object.entries(film.props)) { const p = propAt(n, C.acts[n] || [], lt, spec, M, anch, figs, chars); if (p.vis) P[n] = p; }
    // zoom focus
    let z = 1, fx = PW / 2, fy = PH * .5;
    if (cam.z0 != null && cam.z1 != null && (cam.z0 !== 1 || cam.z1 !== 1)) {
      z = lerp(cam.z0, cam.z1, ss(lt / plan.dur));
      const on = cam.on, mm = on && /^([\d.]+)\s*,\s*([\d.]+)$/.exec(on);
      if (mm) { fx = +mm[1] * PW; fy = +mm[2] * PH; } else if (on && A0[on.toUpperCase()]?.vis) { const q = palms(chars[on.toUpperCase()], opts[on.toUpperCase()]); fx = q.head[0] - camX; fy = q.head[1] + M.s * 1.6; } else { fx = PW / 2; fy = M.gy - M.s * 3.2; }
    }
    const cx = (x, y) => [(x - camX - fx) * z + fx, (y - fy) * z + fy];
    // --- draw ---
    g.save(); g.translate(fx, fy); g.scale(z, z); g.translate(-fx, -fy);
    set.back(g, sc);
    g.save(); g.translate(-camX, 0);
    // contact shadows + props resting on the ground
    for (const n in opts) contactShadow(g, opts[n].x, M.gy + 4, SHADOW_X * 1.15, 11, .3);
    const drawP = (p, flat) => drawProp(flat || g, p.kind, p.x, p.y, p.r, p.rot, { t: absT, ring: p.ring, stretch: 1, glow: p.kind === 'lantern', ...(flat ? { flat: p.color } : {}) });
    for (const n in P) { const p = P[n]; if (p.held || p.giving) continue; if (p.y > M.gy - p.r * 1.6) contactShadow(g, p.x, M.gy + 3, p.r * .9, 6, .26); drawP(p); }
    const heads = {};
    for (const n of Object.keys(film.cast)) {
      if (!opts[n]) continue;
      const mine = Object.entries(P).filter(([, p]) => p.held && p.holder === n);
      let props = null;
      if (mine.length) {
        props = {};
        for (const [pn, p] of mine) {
          if (p.hand === 'both') props.between = (gg, J, pr, s2) => { const hc = (side) => { const a = pr.P(J.arms[side].wr), b = pr.P(J.arms[side].hand); return [(a[0] + b[0] * 2) / 3, (a[1] + b[1] * 2) / 3]; }, l = hc('L'), r2 = hc('R'); drawProp(gg, p.kind, (l[0] + r2[0]) / 2, (l[1] + r2[1]) / 2 - s2 * .04, p.r, p.rot, { t: absT, ring: p.ring, glow: p.kind === 'lantern' }); };
          else props['hold' + p.hand] = (gg, wr, hd, s2) => drawProp(gg, p.kind, hd[0], hd[1], p.r, p.rot, { t: absT, glow: p.kind === 'lantern' });
        }
      }
      const res = drawFigure(g, chars[n], { ...opts[n], props });
      heads[n] = res.pr.P(res.J.head);
    }
    for (const n in P) if (P[n].giving) drawP(P[n]);
    g.restore();
    set.front(g, sc);
    g.restore();
    // colour mask (a prop that keeps its colour in the sepia print): same transform, flat colour
    if (mask) {
      mask.save(); mask.clearRect(0, 0, PW, PH); mask.translate(fx, fy); mask.scale(z, z); mask.translate(-fx, -fy); mask.translate(-camX, 0);
      for (const n in P) { const p = P[n]; if (!p.color) continue; let q = p; if (p.held && opts[p.holder]) { const pl = palms(chars[p.holder], opts[p.holder]); const pos = p.hand === 'L' ? pl.L : p.hand === 'R' ? pl.R : pl.mid; q = { ...p, x: pos[0], y: pos[1] }; } drawProp(mask, q.kind, q.x, q.y, q.r, q.rot, { t: absT, flat: p.color }); }
      mask.restore();
    }
    // 3. iris (in screen space of the plan)
    return { iris: irisAt(plan, lt, PW, PH, (who) => { const h = heads[who]; return h ? cx(h[0], h[1]) : null; }) };
  }
  return { paint, M };
}

function irisAt(plan, lt, PW, PH, headOf) {
  if (!plan.iris || !plan.iris.length) return null;
  const full = Math.hypot(PW, PH) * .62;
  let r = null, tgt = null, seg = null;
  const where = (on) => { if (!on) return [PW / 2, PH * .45]; const m = /^([\d.]+),([\d.]+)$/.exec(on); if (m) return [+m[1] * PW, +m[2] * PH]; return headOf(on.toUpperCase()) || [PW / 2, PH * .45]; };
  const sorted = [...plan.iris].sort((a, b) => a.t - b.t);
  r = sorted[0].mode === 'open' ? 0 : full; let c = where(sorted[0].on);
  for (const a of sorted) {
    if (a.t > lt) break;
    const to = a.mode === 'open' ? full : a.mode === 'close' ? 0 : (a.r ?? .15) * PH;
    const u = ss((lt - a.t) / Math.max(.05, a.over)); seg = { r0: r, to };
    r = lerp(r, to, u); c = where(a.on || (sorted.find((q) => q.t <= a.t && q.on) || {}).on);
    if (u >= 1) { /* finished segment: the radius becomes the new start for the next */ } else break;
  }
  // radius at the end of finished segments is accumulated above because r is overwritten with the finished value
  if (r >= full * .999) return null;
  return { x: c[0], y: c[1], r: Math.max(.5, r) };
}
