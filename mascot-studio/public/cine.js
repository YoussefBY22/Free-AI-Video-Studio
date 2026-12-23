// Style « cine » : vrai plateau 3D (monde public/cine/world.js), personnages en blocs du studio qui jouent dans le decor
// (public/cine/actors.js), camera de cinema decrite en mots (public/cine/director.js), post-traitement de film
// (profondeur de champ, halo, etalonnage, grain, vignette). Pilote par sb.film (lib/cine.js). 0 token par video.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createHud } from '/hud.js';
import { buildWorld } from '/cine/world.js';
import { createActors } from '/cine/actors.js';
import { createDirector, autoCam } from '/cine/director.js';
import { createTown, PLACES } from '/cine/town/town.js';
import { makePost } from '/cine/town/post.js';   // decor « town » : ville miniature en tilt-shift (09/12/2026)

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// etalonnage de film : contraste doux, ombres froides / hautes lumieres chaudes, vignette, grain anime, fondu au noir
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uFade: { value: 0 }, uWarm: { value: 0.5 }, uGrain: { value: 0.035 }, uVig: { value: 0.3 }, uFlash: { value: 0 }, uRays: { value: 0 }, uAspect: { value: 0.5625 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uFade, uWarm, uGrain, uVig, uFlash, uRays, uAspect; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      // rayons de soleil du matin : bandes chaudes diagonales depuis le coin haut gauche, qui ondulent lentement
      if (uRays > 0.001) {
        vec2 p = vec2((vUv.x + 0.15) * uAspect, 1.12 - vUv.y);
        float a = atan(p.x, p.y), d = length(p);
        float s = 0.5 + 0.5 * sin(a * 23.0 + sin(a * 7.0 + uTime * 0.02) * 1.6 + uTime * 0.008);
        s = pow(s, 6.0) * (0.6 + 0.4 * sin(a * 9.0 - uTime * 0.013));
        c.rgb += vec3(1.0, 0.86, 0.55) * s * uRays * 0.16 * smoothstep(1.25, 0.15, d);
      }
      // securite des yeux : les hautes lumieres sont compressees (pas de blanc qui brule)
      c.rgb = min(c.rgb, 0.82 + (c.rgb - 0.82) / (1.0 + max(c.rgb - 0.82, 0.0) * 4.0));
      float l = dot(c.rgb, vec3(0.299,0.587,0.114));
      vec3 shadow = vec3(0.92, 1.0, 1.08), hi = vec3(1.06, 1.0, 0.9);
      c.rgb *= mix(shadow, hi, smoothstep(0.15, 0.85, l) * uWarm + (1.0 - uWarm) * 0.5);
      c.rgb = mix(vec3(l), c.rgb, 1.06);                       // un peu plus de saturation
      c.rgb = c.rgb * c.rgb * (3.0 - 2.0 * c.rgb) * 0.25 + c.rgb * 0.75;   // courbe en S legere
      vec2 q = vUv - 0.5; q.x *= 0.75;
      c.rgb *= 1.0 - uVig * smoothstep(0.25, 0.75, length(q));
      c.rgb += (h(vUv * 1000.0 + uTime) - 0.5) * uGrain;
      c.rgb = mix(c.rgb, vec3(1.0, 0.92, 0.8), uFlash);
      c.rgb *= 1.0 - uFade;
      gl_FragColor = c;
    }`,
};

export function createStage(canvas, sb) {
  const film = sb.film;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 9 / 16, 0.05, 900);
  let world = null, cast = null, dir = null, composer = null, bokeh = null, bloom = null, grade = null, draft = true, town = null, mini = null;
  const hud = createHud(sb);

  // plans : camera calculee une fois (auto si le script ne dit rien)
  const shots = sb.shots;
  let lastSet = null;
  shots.forEach((s, i) => {
    const p = s.plan;
    p.newSet = p.set !== lastSet; lastSet = p.set;
    if (!p.cam) p.cam = autoCam(p, i, shots[i - 1]?.plan, { lead: film.lead });
  });
  const events = film.events || [];

  function setup(w, h) {
    draft = w < 900;
    world = buildWorld(scene, { quality: draft ? 'draft' : 'final' });
    cast = createActors(scene, sb, world);
    dir = createDirector(world, (n, t) => cast.who(n, t), () => Object.keys(cast.actors).filter((n) => cast.actors[n].h.group.visible));
    if (film.look === 'miniature') {   // rendu « maquette » : bande nette, couleurs saturees, soleil franc, ombres bleues (reference tilt-shift)
      renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
      scene.traverse((o) => { if (o.isHemisphereLight) o.intensity *= 1.7; else if (o.isDirectionalLight) o.intensity *= 1.35; else if (o.isAmbientLight) o.intensity *= 1.4; });
      mini = makePost(renderer, scene, camera, w, h, { ssaa: draft ? 1 : 2, ao: !draft, aoRadius: 0.5, aoThickness: 0.6, aoScale: 1.2, aoAmt: 0.6 });
      mini.bloom.strength = 0.2; mini.bloom.threshold = 1.05; mini.bloom.radius = 0.45;
    }
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bokeh = new BokehPass(scene, camera, { focus: 6, aperture: 0.0016, maxblur: 0.008 });
    if (!draft) composer.addPass(bokeh);
    bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.2, 0.5, 0.93);
    composer.addPass(bloom);
    grade = new ShaderPass(GradeShader); composer.addPass(grade);
    composer.addPass(new OutputPass());
    world.actorGroups = () => Object.values(cast.actors).filter((a) => a.h.group.visible).map((a) => a.h.group);
    if (shots.some((s) => s.plan.set === 'town')) { for (const s of shots) if (s.plan.placeName) s.plan.place = PLACES[s.plan.placeName] || PLACES.center; town = createTown(renderer, w, h, shots, { draft, sign: film.sign || [String(film.title || 'MAIN STREET').toUpperCase().slice(0, 14), ''] }); }
    window.__cine = { world, cast, dir, camera, shots, town };   // aide au reglage (inspection dans le navigateur)
  }

  function resize(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (!world) setup(w, h);
    composer.setSize(w, h);
    if (town) town.setSize(w, h);
    if (mini) mini.composer.setSize(w, h);
  }

  const shotAt = (t) => { let i = 0; while (i + 1 < shots.length && shots[i + 1].start <= t) i++; return i; };
  const tmpV = new THREE.Vector3();

  function renderAt(t) {
    if (!world) resize(canvas.width || 1080, canvas.height || 1920);
    const i = shotAt(t), shot = shots[i], p = shot.plan;
    if (p.set === 'town' && town) {   // ville miniature : son propre monde, sa camera et son rendu tilt-shift
      const fin = p.fadeIn ? clamp((t - shot.start) / 0.6) : 1, fout = p.fadeOut ? clamp((shot.end - t) / 0.7) : 1, first = i === 0 ? clamp(t / 0.8) : 1, last = i === shots.length - 1 ? clamp((shot.end - t) / 1.0) : 1;
      town.render(t, shot, p, 1 - Math.min(fin, fout, first, last) + (p.black ? 1 : 0));
      hud.update(t, shot); drawOverlay(t, shot, i); return;
    }
    const state = { city: p.city || 'calm', time: p.time || 'day', events, set: p.set };
    world.update(t, state);
    cast.update(t);
    scene.updateMatrixWorld();   // positions a jour AVANT les calculs de visibilite de la camera (sinon ceux de l'image precedente)

    // camera
    const fr = dir.frame({ start: shot.start, end: shot.end, cam: p.cam }, t, i);
    camera.position.copy(fr.pos);
    // vue subjective : on est dans les yeux du personnage, son propre corps ne doit pas boucher l'objectif
    const povA = p.cam.pov && cast.actors[p.cam.pov]; if (povA) povA.h.group.visible = false;
    camera.up.set(Math.sin(fr.roll || 0), Math.cos(fr.roll || 0), 0);
    camera.lookAt(fr.target);
    const sh = (world.shake ? world.shake(t, state) : 0) + (p.shake || 0);
    if (sh > 0) {
      camera.position.x += Math.sin(t * 61) * 0.045 * sh; camera.position.y += Math.sin(t * 47 + 1) * 0.04 * sh;
      camera.rotateZ(Math.sin(t * 53) * 0.012 * sh);
    }
    camera.fov = fr.fov; camera.updateProjectionMatrix();

    // murs « sauvages » : retires seulement si le plan le demande (cutaway). Regle du 20/11 : un mur ne disparait jamais
    // en cours de film ; la camera reste dans la piece et elargit sa focale (voir director.js).
    const inside = fr.target;
    for (const w of world.wild || []) {
      const n = w.userData.normal; if (!n) continue;
      w.getWorldPosition(tmpV);
      const camSide = camera.position.clone().sub(tmpV).dot(n), tgtSide = inside.clone().sub(tmpV).dot(n);
      const hide = !!p.cutaway && camSide < 0 && tgtSide > 0;
      if (w.userData._hid !== hide) { w.userData._hid = hide; w.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) { m.colorWrite = !hide; m.depthWrite = !hide; } }); }
    }

    // mise au point, halo, etalonnage, fondus
    if (bokeh && !draft) { bokeh.uniforms.focus.value = fr.focus; bokeh.uniforms.aperture.value = (p.cam.size === 'close' || p.cam.size === 'extreme-close' || p.cam.ots || p.cam.insert ? 0.003 : 0.0012); }
    grade.uniforms.uTime.value = (t * 24) % 97;
    grade.uniforms.uWarm.value = p.city === 'doom' || p.city === 'chaos' ? 0.65 : 0.5;
    // lumiere = emotion : matin calme = rayons de soleil (auto), apocalypse = aucun
    grade.uniforms.uRays.value = p.rays != null ? p.rays : ((p.city || 'calm') === 'calm' && (p.time || 'day') === 'day' ? 0.6 : 0);
    grade.uniforms.uAspect.value = camera.aspect;
    const fin = p.fadeIn ? clamp((t - shot.start) / 0.6) : 1, fout = p.fadeOut ? clamp((shot.end - t) / 0.7) : 1;
    const first = i === 0 ? clamp(t / 0.8) : 1, last = i === shots.length - 1 ? clamp((shot.end - t) / 1.0) : 1;
    grade.uniforms.uFade.value = 1 - Math.min(fin, fout, first, last) + (p.black ? 1 : 0);
    const flash = events.filter((e) => e.flash != null).reduce((m, e) => Math.max(m, Math.max(0, 1 - Math.abs(t - e.flash) / 0.18)), 0);
    grade.uniforms.uFlash.value = flash * 0.2;   // eclair d'explosion doux (securite des yeux)
    if (fr.crash) camera.rotateZ(0);

    if (mini) {   // rendu maquette : la bande nette suit le sujet du plan, la mise au point aussi
      const d = mini.dof, close = p.cam.size === 'close' || p.cam.size === 'extreme-close' || p.cam.ots;
      const pr = fr.target.clone().project(camera);
      Object.assign(d.band, { y: clamp((pr.y + 1) / 2, 0.25, 0.75), w: close ? 0.12 : 0.16, amp: close ? 22 : 16, mix: 0.45, tilt: 0, pow: 1.3 });
      d.focus = Math.max(0.5, fr.focus || camera.position.distanceTo(fr.target)); d.aper = close ? 5 : 2.5; d.maxCoc = 20;
      const night = p.time === 'night' ? 1 : p.time === 'dusk' ? 0.4 : 0, G = mini.grade.uniforms;
      G.expo.value = 1.12 - 0.15 * night; G.sat.value = 1.42 - 0.22 * night; G.contrast.value = 0.36; G.warm.value = 0.32 * (1 - night); G.fade.value = 1 - grade.uniforms.uFade.value;
      mini.composer.render();
    } else composer.render();
    hud.update(t, shot);
    drawOverlay(t, shot, i);
  }

  // incrustations propres au style : titre de serie, cadre REC de la camera de Dex
  const ov = document.getElementById('overlays');
  let recEl = null, titleEl = null;
  function drawOverlay(t, shot, i) {
    const p = shot.plan;
    if (p.rec) {
      if (!recEl) { recEl = document.createElement('div'); recEl.style.cssText = 'position:absolute;inset:4%;border:.3vw solid rgba(255,255,255,.85);border-radius:1.8vw;pointer-events:none;font:700 5vw/1 Consolas,monospace;color:#fff;text-shadow:0 2px 6px #000'; recEl.innerHTML = '<div style="position:absolute;left:4vw;top:3.5vw"><span id="recdot" style="color:#ff3030">●</span> REC</div><div id="rectime" style="position:absolute;right:4vw;top:3.5vw">00:00</div><div style="position:absolute;left:4vw;bottom:4vw;font-size:3.8vw">SURVIVAL LOG</div>'; ov.parentNode.appendChild(recEl); }
      recEl.style.display = 'block';
      recEl.querySelector('#recdot').style.opacity = Math.floor(t * 2) % 2 ? 0.2 : 1;
      const s = Math.max(0, t - shot.start); recEl.querySelector('#rectime').textContent = `00:${String(Math.floor(s)).padStart(2, '0')}`;
    } else if (recEl) recEl.style.display = 'none';
    if (p.title) {
      if (!titleEl) { titleEl = document.createElement('div'); titleEl.style.cssText = 'position:absolute;left:0;right:0;top:38%;text-align:center;color:#fff;pointer-events:none;font:900 12vw/1.05 Impact,"Arial Black",sans-serif;letter-spacing:6px;text-shadow:0 6px 30px rgba(0,0,0,.8)'; ov.parentNode.appendChild(titleEl); }
      // titre ecrit lettre par lettre : chaque lettre tombe comme un bloc et rebondit, un trait se trace dessous, puis le sous-titre
      if (titleEl.dataset.key !== `${i}|${p.title}`) {
        titleEl.dataset.key = `${i}|${p.title}`;
        const [main, ...rest] = p.title.split('|');
        // mot par mot (jamais coupe au milieu d'un mot) ; police plus petite pour une phrase longue
        const fs = main.length > 22 ? 7.5 : main.length > 12 ? 9.5 : 12;
        titleEl.innerHTML = `<div class="tmain" style="font-size:${fs}vw;padding:0 5vw">${main.trim().split(/\s+/).map((w) => `<span style="display:inline-block;white-space:nowrap;margin:0 1.4vw">${[...w].map((c) => `<span class="tl" style="display:inline-block;will-change:transform">${c}</span>`).join('')}</span>`).join(' ')}</div>`
          + `<div class="tbar" style="height:.7vw;margin:1.2vw auto 0;background:#fff;border-radius:.4vw;width:0"></div>`
          + rest.map((x) => `<div class="tsub" style="font:600 4.4vw/1.4 Georgia,serif;letter-spacing:.3vw;margin-top:1.8vw">${x}</div>`).join('');
      }
      const s0 = t - shot.start, out = clamp((shot.end - t) / 0.8), back = (x) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
      const L = titleEl.querySelectorAll('.tmain .tl');
      L.forEach((el, j) => { const q = clamp((s0 - 0.2 - j * 0.085) / 0.45), e = back(q);
        el.style.opacity = clamp(q * 3); el.style.transform = `translateY(${(1 - e) * -90}%) scale(${0.35 + 0.65 * e}) rotate(${(1 - q) * -14}deg)`; });
      const tEnd = 0.2 + L.length * 0.085 + 0.35;
      titleEl.querySelector('.tbar').style.width = `${70 * Math.pow(clamp((s0 - tEnd) / 0.5), 0.6)}%`;
      titleEl.querySelectorAll('.tsub').forEach((el, j) => { el.style.opacity = clamp((s0 - tEnd - 0.3 - j * 0.25) / 0.5); });
      titleEl.style.opacity = out; titleEl.style.display = 'block';
    } else if (titleEl) titleEl.style.display = 'none';
  }

  // ---- controle automatique (0 token) : ce qu'un humain remarquerait au visionnage ----
  // camera dans un objet, objet devant l'objectif, personnage qui traverse un meuble. Appele une fois par le pipeline.
  function check(step = 0.33) {
    if (!world) resize(canvas.width || 1080, canvas.height || 1920);
    const out = [], seen = new Set(), rc = new THREE.Raycaster(), mats = [];
    world.root.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.side === THREE.FrontSide) { mats.push(m); m.side = THREE.DoubleSide; } });
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((d) => new THREE.Vector3(...d));
    const say = (i, t, what, grave = false) => { const k = i + what; if (seen.has(k)) return; seen.add(k); out.push({ shot: i + 1, t: +t.toFixed(1), what, grave }); };
    // rectangle de voiture (centre, cap, demi-longueur, demi-largeur) : test des axes separateurs
    const corners = (r) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [r.x + a * r.hx * Math.cos(r.yaw) + b * r.hz * Math.sin(r.yaw), r.z - a * r.hx * Math.sin(r.yaw) + b * r.hz * Math.cos(r.yaw)]);
    const sat = (A, B) => { const ca = corners(A), cb = corners(B); for (const P of [ca, cb]) for (let k = 0; k < 4; k++) { const [x1, z1] = P[k], [x2, z2] = P[(k + 1) % 4], nx = z1 - z2, nz = x2 - x1;
      const pa = ca.map(([x, z]) => x * nx + z * nz), pb = cb.map(([x, z]) => x * nx + z * nz); if (Math.max(...pa) < Math.min(...pb) + 0.05 || Math.max(...pb) < Math.min(...pa) + 0.05) return false; } return true; };
    const inCar = (r, x, z, m = 0) => { const dx = x - r.x, dz = z - r.z, lx = dx * Math.cos(r.yaw) - dz * Math.sin(r.yaw), lz = dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw); return Math.abs(lx) < r.hx - m && Math.abs(lz) < r.hz - m; };
    try {
      for (let i = 0; i < shots.length; i++) {
        const s = shots[i], p = s.plan;
        if (p.black) continue;   // plan noir (titre de fin) : rien a voir
        for (let t = s.start + 0.05; t < s.end; t += step) {
          world.update(t, { city: p.city || 'calm', time: p.time || 'day', events, set: p.set }); cast.update(t); scene.updateMatrixWorld();
          const fr = dir.frame({ start: s.start, end: s.end, cam: p.cam }, t, i);
          // dedans un objet ferme : la plupart des rayons partant de la camera touchent l'envers d'une face
          let back = 0;
          for (const d of dirs) { rc.set(fr.pos, d); rc.near = 0; rc.far = 3; const h = rc.intersectObjects(world.blockers, true).find((x) => x.face && x.object.visible); if (h) { const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.dot(d) > 0.2) back++; } }
          if (back >= 3) say(i, t, 'camera a l\'interieur d\'un objet ou d\'un mur');
          // objet tout pres de l'objectif, entre la camera et ce qu'elle filme
          const L = fr.pos.distanceTo(fr.target); rc.set(fr.pos, fr.target.clone().sub(fr.pos).normalize()); rc.near = 0.05; rc.far = Math.min(L, 1.2);
          const hit = rc.intersectObjects(world.blockers, true).find((x) => { for (let q = x.object; q; q = q.parent) if (!q.visible || q.userData.noBlock) return false; return true; });
          if (hit && !p.cam.fly) say(i, t, `objet devant l'objectif (a ${hit.distance.toFixed(1)} m)`);   // un vol traverse volontairement la fenetre
          const subj = p.cam.on || null;
          if (subj && !p.cam.fly && !p.cam.ots && !p.cam.pov && !p.cam.selfie && dir.clearFrom(fr.target, fr.pos, subj) < L - 0.5) say(i, t, `quelque chose cache ${subj}`);
          // personnage qui traverse un meuble
          for (const [n, a] of Object.entries(cast.actors)) {
            if (!a.h.group.visible) continue; const w = a.who(t);
            for (const o of world.obstacles || []) if (w.pos.x > o.x0 + 0.15 && w.pos.x < o.x1 - 0.15 && w.pos.z > o.z0 + 0.15 && w.pos.z < o.z1 - 0.15 && Math.abs(w.pos.y - o.y0) < 0.5) say(i, t, `${n} traverse « ${o.name} »`, true);
            if (n !== p.cam.pov && n !== p.cam.selfie && Math.hypot(fr.pos.x - w.pos.x, fr.pos.z - w.pos.z) < 0.6 && fr.pos.y > w.pos.y && fr.pos.y < w.pos.y + w.height) say(i, t, `camera dans ${n}`);
            // personnage dans une voiture, ou qui « patine » (jambes qui marchent sans avancer = course sur place)
            for (const r of world.cars || []) if (w.pos.y < 1 && inCar(r, w.pos.x, w.pos.z, 0.2)) say(i, t, `${n} traverse une voiture`, true);
            const s0 = a.stateAt(t), s1 = a.stateAt(t + 0.1);
            if (s0.gait && Math.hypot(s1.x - s0.x, s1.z - s0.z) < 0.01 && Math.abs((s1.f || 0) - (s0.f || 0)) < 0.01) say(i, t, `${n} court sur place`, true);
          }
          // personnages superposes, voitures qui se chevauchent
          const vis = Object.entries(cast.actors).filter(([, a]) => a.h.group.visible).map(([n, a]) => [n, a.h.group.position]);
          for (let u = 0; u < vis.length; u++) for (let v = u + 1; v < vis.length; v++) { const [na, A] = vis[u], [nb, B] = vis[v]; if (Math.abs(A.y - B.y) < 1 && Math.hypot(A.x - B.x, A.z - B.z) < 0.9) say(i, t, `${na} et ${nb} sont superposes`, true); }
          const cars = world.cars || [];
          for (let u = 0; u < cars.length; u++) for (let v = u + 1; v < cars.length; v++) if (Math.abs(cars[u].x - cars[v].x) < 6 && Math.abs(cars[u].z - cars[v].z) < 6 && sat(cars[u], cars[v])) { say(i, t, 'deux voitures se chevauchent', true); break; }
          {
          }
        }
      }
    } finally { for (const m of mats) m.side = THREE.FrontSide; }
    return out;
  }

  return { renderAt, resize, check };
}
