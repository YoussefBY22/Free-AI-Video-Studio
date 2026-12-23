// Monde du stickman (09/12/2026) : vrais decors 2D en profondeur (parallaxe), camera de cinema, acteurs qui agissent
// (marcher, velo, s'asseoir, taper, prendre un objet et le garder en main), objets, figurants, carte motion par-dessus.
// Appele par stick.js pour la scene "world" du style stick pro. Tout est fonction du temps : 0 token, rendu sur le PC.
//
// Syntaxe d'un plan (dans [ ], elements separes par ";") :
//   [world office night; cam close MAYA push; BOSS at -260 right; BOSS yell; MAYA at 120 left; MAYA sit; extras 4]
//   decor : office | shop | street | home | cafe | bank | park  (+ day | dusk | night)
//   camera : cam two (les 2 premiers acteurs) | wide|medium|close|face|low|high|ots A B [CIBLE] [push|pull|pan-left|pan-right|track|shake|whip|tilt-up|tilt-down]
//   acteur : NOM at X [left|right] · NOM walk|run|bike|drive to X [@t] · NOM sit|type|phone|yell|cower|point|cheer|think|wave|shrug|talk|sad
//            NOM hold bag|phone|coffee|money|box|card|flowers · NOM pick ITEM [@t] (le prend sur l'etagere, le garde en main)
//   decor vivant : extras N (collegues, clients, passants) · rain · cars
//   ecran dedie plein ecran : explain TITRE / element = texte @mot / element ...   (+ from MOT : il prend la place du monde quand ce mot est dit ; titre en acronyme = lettres allumees mot par mot)
//   pastille fixe : tag TEXTE · telephone : phonezoom NOM / App: msg / me: msg · image figee : freeze T|MOT ETIQUETTE=NOM / ... · retour VHS : rewind [T]
//   ecran partage : world split AVANT :: plan, plan :: APRES :: plan, plan
//   carte : card <scene motion> <texte...>  (dessinee en haut, le monde reste dessous)
const W = 1080, H = 1920;
const { sin, cos, abs, max, min, PI, floor, sqrt } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const hh = (a) => { const x = sin(a * 127.1 + 311.7) * 43758.5453; return x - floor(x) - 0.5; };
const SETS = ['office', 'shop', 'street', 'home', 'cafe', 'bank', 'park'];
export const WORLD_SETS = SETS;

// ---------- lecture du plan ----------
function parse(arg) {
  const parts = String(arg || '').split(';').map((x) => x.trim()).filter(Boolean);
  const w = { set: 'street', time: 'day', cam: { frame: 'medium', target: null, moves: [], ots: null }, actors: {}, order: [], extras: 0, rain: false, cars: false, card: null };
  const actor = (n) => { if (!w.actors[n]) { w.actors[n] = { name: n, x: 0, dir: 1, acts: [], hold: null, path: [] }; w.order.push(n); } return w.actors[n]; };
  for (const p of parts) {
    const t = p.split(/\s+/), k = t[0].toLowerCase();
    if (SETS.includes(k)) { w.set = k; for (const x of t.slice(1)) if (/^(day|dusk|night)$/.test(x)) w.time = x; }
    else if (k === 'cam' || k === 'camera') {
      for (let i = 1; i < t.length; i++) {
        const x = t[i], lx = x.toLowerCase();
        if (lx === 'ots') { w.cam.frame = 'ots'; w.cam.ots = [t[i + 1], t[i + 2]]; w.cam.target = t[i + 2]; i += 2; }
        else if (/^(two|wide|medium|close|face|low|high|full|pov)$/.test(lx)) w.cam.frame = lx;
        else if (/^(push|pull|pan-left|pan-right|track|shake|whip|tilt-up|tilt-down|drift)$/.test(lx)) w.cam.moves.push(lx);
        else if (/^[A-Z][A-Z0-9_]*$/.test(x)) w.cam.target = x;
      }
    }
    else if (k === 'extras') w.extras = min(8, parseInt(t[1]) || 3);
    else if (k === 'rain') w.rain = true;
    else if (k === 'cars') w.cars = true;
    else if (k === 'chat') w.chat = t.slice(1).join(' ').split('/').map((x) => x.trim()).filter(Boolean);   // messages du telephone (vue pov) : "Nom: texte / me: texte"
    else if (k === 'type') w.typing = t.slice(1).join(' ');   // texte tape au clavier puis envoye (vue pov)
    else if (k === 'explain') { const [ttl, ...its] = p.slice(7).trim().split(/\s+\/\s+/); w.explain = { title: (ttl || '').trim(), items: its.map((x) => { const km = x.match(/\s@([\w']+)\s*$/), txt = x.replace(/\s@[\w']+\s*$/, '').trim(), [l, r2] = txt.split(/\s*=\s*/); return { txt, left: r2 ? l : '', label: r2 || l, key: km ? km[1] : null }; }) }; }   // ecran dedie plein ecran : titre ; elements ("valeur = texte", "@mot" = mot qui le declenche)
    else if (k === 'from') w.xfrom = t.slice(1).join(' ');   // l'ecran explain prend la place du monde a partir de ce mot dit
    else if (k === 'tag') w.tag = t.slice(1).join(' ');   // pastille fixe en haut de l'ecran (ex. BIFF)
    else if (k === 'phonezoom') { const [who, ...ms] = p.slice(9).trim().split(/\s+\/\s+/); w.pz = { who: who.trim().toUpperCase(), msgs: ms }; }   // le stickman tourne son telephone, la camera entre dans l'ecran
    else if (k === 'freeze') { const [head, ...rest] = p.slice(6).trim().split(/\s+\/\s+/), hm = head.match(/^(\S+)\s+(.*)$/) || [0, '', head]; w.freeze = { at: hm[1], labels: [hm[2], ...rest].map((x) => { const [a, b] = x.split(/\s*=\s*/); return { text: (a || '').trim(), who: (b || '').trim().toUpperCase() }; }) }; }   // image figee, couleurs eteintes, fleches
    else if (k === 'rewind') w.rewind = { t: parseFloat(t[1]) || null };   // retour en arriere VHS a la fin du plan
    else if (k === 'card') w.card = { scene: (t[1] || 'big').toLowerCase(), arg: t.slice(2).join(' ').replace(/\s*\/\s*/g, '; ') };   // dans une carte, "/" separe les elements
    else if (/^[A-Z][A-Z0-9_]*$/.test(t[0])) {
      const a = actor(t[0]), v = (t[1] || '').toLowerCase(), at = (() => { const m = p.match(/@\s*([\d.]+)/); return m ? parseFloat(m[1]) : 0; })();
      if (v === 'at') { a.x = parseFloat(t[2]) || 0; if (/left/.test(p)) a.dir = -1; if (/right/.test(p)) a.dir = 1; }
      else if (/^(walk|run|bike|drive|bus)$/.test(v) && t[2] === 'to') a.path.push({ mode: v, to: parseFloat(t[3]) || 0, at });
      else if (v === 'hold') a.hold = (t[2] || 'bag').toLowerCase();
      else if (v === 'wear') a.outfit = (t[2] || 'suit').toLowerCase();
      else if (v === 'emo') a.emo = (t[2] || 'neutral').toLowerCase();
      else if (v === 'pick') a.acts.push({ act: 'pick', item: (t[2] || 'box').toLowerCase(), at });
      else if (v === 'face') a.dir = /left/.test(p) ? -1 : 1;
      else if (v) a.acts.push({ act: v, at });
    }
  }
  return w;
}

// ---------- palettes par moment de la journee ----------
const SKY = { day: ['#7fc4f2', '#d9f0ff'], dusk: ['#2b2257', '#f28d5c'], night: ['#060a1a', '#1a2246'] };
const AMB = { day: null, dusk: 'rgba(255,140,80,0.10)', night: 'rgba(10,20,60,0.32)' };

// ---------- trace : contour epais comme le stickman pro ----------
let OUT = '#100c16';
function box(ctx, x, y, w, h, fill, r = 10, lw = 6) { ctx.fillStyle = fill; ctx.strokeStyle = OUT; ctx.lineWidth = lw; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); if (lw) ctx.stroke(); }
function circ(ctx, x, y, r, fill, lw = 6) { ctx.fillStyle = fill; ctx.strokeStyle = OUT; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(x, y, r, 0, PI * 2); ctx.fill(); if (lw) ctx.stroke(); }
function line(ctx, pts, col = OUT, lw = 6) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
const PROD = ['#ff6b6b', '#ffd166', '#06d6a0', '#4cc9f0', '#f77f00', '#b388eb', '#ef476f', '#90be6d'];

// objets tenus en main ou poses
function item(ctx, kind, x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  if (kind === 'bag') { box(ctx, -26, -6, 52, 56, '#f4a261', 6, 5); line(ctx, [[-14, -6], [-14, -22], [14, -22], [14, -6]], OUT, 5); }
  else if (kind === 'phone') { box(ctx, -14, -26, 28, 50, '#14141c', 6, 4); ctx.fillStyle = '#8fd3ff'; ctx.fillRect(-10, -21, 20, 38); }
  else if (kind === 'coffee') { box(ctx, -14, -18, 28, 36, '#fff', 4, 4); box(ctx, -15, -22, 30, 8, '#6f4e37', 3, 3); }
  else if (kind === 'money') { for (let i = 0; i < 3; i++) box(ctx, -30 + i * 4, -16 - i * 5, 60, 30, '#7bc67b', 4, 4); ctx.fillStyle = OUT; ctx.font = 'bold 22px Arial'; ctx.textAlign = 'center'; ctx.fillText('$', -22 + 12 + 8, -4 - 10); }
  else if (kind === 'card') { box(ctx, -26, -16, 52, 32, '#ffd166', 5, 4); ctx.fillStyle = OUT; ctx.fillRect(-26, -8, 52, 6); }
  else if (kind === 'flowers') { line(ctx, [[0, 30], [0, -10]], '#2d6a4f', 5); for (let i = 0; i < 5; i++) circ(ctx, cos(i * 1.26) * 14, -18 + sin(i * 1.26) * 12, 9, PROD[i], 3); }
  else { box(ctx, -24, -24, 48, 48, '#d4a373', 4, 5); line(ctx, [[-24, -8], [24, -8]], OUT, 3); }   // box / produit
  ctx.restore();
}

// ---------- decors : chaque decor dessine 3 couches (fond lointain, milieu, sol) entre x = -1400 et 1400, sol a y = 0 ----------
function windowCity(ctx, x, y, w, h, time, seed) {   // fenetre avec la ville derriere
  const sky = SKY[time]; const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]);
  box(ctx, x, y, w, h, '#000', 6, 8); ctx.fillStyle = g; ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
  for (let i = 0; i < 6; i++) { const bw = w / 6, bh = h * (0.3 + 0.5 * (hh(seed + i) + 0.5)); ctx.fillStyle = time === 'day' ? '#9bb3c9' : '#1c2340'; ctx.fillRect(x + 4 + i * bw, y + h - 4 - bh, bw - 4, bh);
    if (time !== 'day') for (let j = 0; j < 5; j++) if (hh(seed * 7 + i * 13 + j) > -0.1) { ctx.fillStyle = '#ffd98a'; ctx.fillRect(x + 10 + i * bw, y + h - bh + 10 + j * 22, 8, 10); } }
  line(ctx, [[x + w / 2, y], [x + w / 2, y + h]], OUT, 6);
}
const SET = {
  office(ctx, L, w) {
    if (L === 0) { box(ctx, -1800, -2600, 3600, 2600, '#dfe4ea', 0, 0); box(ctx, -1800, -2600, 3600, 1600, '#eef1f4', 0, 0); for (let i = -4; i <= 4; i++) box(ctx, i * 420 - 90, -1180, 180, 26, '#fffbe6', 6, 4); for (let i = -3; i <= 3; i++) windowCity(ctx, i * 380 - 150, -820, 300, 380, w.time, i + 9); box(ctx, -1500, -930, 3000, 40, '#c9ced6', 0, 0); for (let i = -3; i <= 3; i++) { box(ctx, i * 380 - 60, -900, 120, 16, '#fff9db', 4, 3); } }
    if (L === 1) { for (const x of [-900, -480, 480, 900]) { desk(ctx, x, -0, 260, true, w); } box(ctx, 1200, -420, 90, 420, '#9fd3c7', 8, 6); circ(ctx, 1245, -470, 40, '#e0f2f1', 5); plant(ctx, -1250, 0); }
    if (L === 2) { box(ctx, -1500, 0, 3000, 600, '#b9c0cb', 0, 0); for (let i = -10; i <= 10; i++) line(ctx, [[i * 160, 0], [i * 240, 600]], 'rgba(0,0,0,0.08)', 4); }
  },
  shop(ctx, L, w) {
    if (L === 0) { box(ctx, -1800, -2600, 3600, 2600, '#fff1e6', 0, 0); for (let i = -4; i <= 4; i++) box(ctx, i * 420 - 90, -1150, 180, 26, '#fffbe6', 6, 4); ctx.fillStyle = '#e63946'; ctx.fillRect(-1500, -900, 3000, 70); ctx.fillStyle = '#fff'; ctx.font = 'bold 54px Arial'; ctx.textAlign = 'center'; for (let i = -2; i <= 2; i++) ctx.fillText('SALE  %', i * 620, -848);
      for (let s = -3; s <= 3; s++) shelf(ctx, s * 380 - 140, -640, 300, s); }
    if (L === 1) { box(ctx, 380, -230, 520, 230, '#8d6e63', 10, 6); box(ctx, 420, -290, 120, 70, '#333', 6, 5); ctx.fillStyle = '#7CFC00'; ctx.fillRect(432, -280, 96, 24); box(ctx, -1100, -300, 220, 300, '#ffd6a5', 8, 6); cart(ctx, -560, 0); shelf(ctx, 980, -640, 260, 3); }
    if (L === 2) { box(ctx, -1500, 0, 3000, 600, '#e9ecef', 0, 0); for (let i = -12; i <= 12; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) { ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.fillRect(i * 120, j * 150, 120, 150); } }
  },
  street(ctx, L, w, cx) {
    if (L === 0) { for (let i = -8; i <= 8; i++) { const bh = 700 + 500 * (hh(i) + 0.5), bw = 300; box(ctx, i * 340 - 150, -bh - 380, bw, bh, w.time === 'day' ? ['#a9b8c9', '#c3ccd8', '#9aa9bd'][abs(i) % 3] : '#1d2546', 0, 0);
      for (let r = 0; r < 12; r++) for (let c = 0; c < 4; c++) if (hh(i * 31 + r * 7 + c) > (w.time === 'day' ? 0.2 : -0.05)) { ctx.fillStyle = w.time === 'day' ? 'rgba(255,255,255,0.35)' : '#ffd98a'; ctx.fillRect(i * 340 - 130 + c * 70, -bh - 350 + r * 60, 34, 34); } } }
    if (L === 1) { for (let i = -5; i <= 5; i++) shopFront(ctx, i * 560 - 260, i, w); for (let i = -6; i <= 6; i++) { lamp(ctx, i * 480, w); if (i % 2) tree(ctx, i * 480 + 240); } }
    if (L === 2) { box(ctx, -2600, 0, 5200, 150, '#c8c8c8', 0, 0); box(ctx, -2600, 150, 5200, 500, '#454a57', 0, 0); for (let i = -20; i <= 20; i++) { ctx.fillStyle = '#f1f1f1'; ctx.fillRect(i * 260, 380, 130, 16); } line(ctx, [[-2600, 150], [2600, 150]], OUT, 6); }
  },
  home(ctx, L, w) {
    if (L === 0) { box(ctx, -1800, -2600, 3600, 2600, '#f2e8cf', 0, 0); box(ctx, -1800, -2600, 3600, 1500, '#e9dcbc', 0, 0); for (let i = -6; i <= 6; i++) box(ctx, i * 300 - 6, -1100, 12, 1100, 'rgba(0,0,0,0.04)', 0, 0); box(ctx, -60, -1300, 120, 30, '#8d6e63', 6, 4); line(ctx, [[0, -1270], [0, -1080]], OUT, 4); circ(ctx, 0, -1060, 34, '#ffe8a3', 5); windowCity(ctx, -260, -760, 520, 420, w.time, 3); for (let i = 0; i < 4; i++) box(ctx, 600, -760 + i * 130, 380, 14, '#8d6e63', 3, 4); for (let i = 0; i < 12; i++) box(ctx, 610 + i * 30, -840 + floor(i / 4) * 130 + 12, 24, 70, PROD[i % 8], 3, 3); box(ctx, -1000, -620, 160, 200, '#bde0fe', 6, 6); }
    if (L === 1) { box(ctx, -380, -230, 760, 120, '#457b9d', 30, 6); box(ctx, -420, -300, 90, 300, '#457b9d', 30, 6); box(ctx, 330, -300, 90, 300, '#457b9d', 30, 6); box(ctx, -380, -360, 760, 150, '#5a8fb0', 30, 6); box(ctx, -900, -380, 300, 190, '#111', 8, 6); box(ctx, -1000, -1000, 220, 300, '#a8dadc', 6, 6); box(ctx, -1000, -1000, 220, 300, 'rgba(0,0,0,0)', 6, 6); ctx.fillStyle = w.time === 'night' ? '#4cc9f0' : '#2b2b2b'; ctx.fillRect(-888, -368, 276, 166); line(ctx, [[-750, -190], [-750, 0]], OUT, 8); lampFloor(ctx, 800, w); }
    if (L === 2) { box(ctx, -1500, 0, 3000, 600, '#c69c72', 0, 0); for (let i = -12; i <= 12; i++) line(ctx, [[i * 140, 0], [i * 140 + 40, 600]], 'rgba(0,0,0,0.12)', 4); ctx.fillStyle = 'rgba(230,57,70,0.6)'; ctx.beginPath(); ctx.ellipse(0, 120, 520, 80, 0, 0, PI * 2); ctx.fill(); }
  },
  cafe(ctx, L, w) {
    if (L === 0) { box(ctx, -1800, -2600, 3600, 2600, '#3d2c29', 0, 0); for (let i = -6; i <= 6; i++) box(ctx, i * 300 - 10, -2600, 20, 2600, 'rgba(255,255,255,0.04)', 0, 0); for (let i = -3; i <= 3; i++) { line(ctx, [[i * 380, -1300], [i * 380, -960]], OUT, 4); circ(ctx, i * 380, -940, 30, '#ffd166', 5); } box(ctx, -420, -560, 840, 34, '#8d6e63', 6, 5); for (let i = 0; i < 9; i++) { box(ctx, -390 + i * 90, -620, 50, 60, ['#fff', '#e9c46a', '#f4a261'][i % 3], 8, 4); } box(ctx, -180, -900, 360, 260, '#b0bec5', 16, 6); box(ctx, -140, -860, 280, 70, '#37474f', 8, 4); circ(ctx, -60, -720, 18, '#ef476f', 4); circ(ctx, 60, -720, 18, '#06d6a0', 4); line(ctx, [[0, -640], [0, -600]], OUT, 8); /* etagere de tasses et machine a espresso au fond */ box(ctx, 380, -1050, 420, 260, '#1b1b1b', 10, 8); ctx.fillStyle = '#fff'; ctx.font = 'bold 34px Arial'; ctx.textAlign = 'left'; ['ESPRESSO 2.50', 'LATTE 4.20', 'CAKE 3.80'].forEach((s, i) => ctx.fillText(s, 410, -985 + i * 70)); for (let i = 0; i < 5; i++) box(ctx, -900 + i * 120, -700, 90, 120, ['#8d6e63', '#a1887f', '#6d4c41'][i % 3], 6, 4); for (let i = -3; i <= 3; i++) circ(ctx, i * 380, -880, 26, '#ffd166', 4); }
    if (L === 1) { box(ctx, -1300, -260, 900, 260, '#a1887f', 10, 6); box(ctx, -1180, -400, 160, 140, '#cfd8dc', 10, 6); for (const x of [200, 750]) { box(ctx, x - 140, -200, 280, 20, '#8d6e63', 6, 5); line(ctx, [[x, -180], [x, 0]], OUT, 10); item(ctx, 'coffee', x - 40, -222, 0.9); } }
    if (L === 2) box(ctx, -1500, 0, 3000, 600, '#6d4c41', 0, 0);
  },
  bank(ctx, L, w) {
    if (L === 0) { box(ctx, -1800, -2600, 3600, 2600, '#eef1f5', 0, 0); for (let i = -4; i <= 4; i++) box(ctx, i * 330 - 40, -900, 80, 900, '#dde3ea', 0, 0); circ(ctx, 900, -450, 230, '#b0bec5', 10); circ(ctx, 900, -450, 150, '#90a4ae', 8); for (let a = 0; a < 6; a++) line(ctx, [[900, -450], [900 + cos(a) * 140, -450 + sin(a) * 140]], OUT, 8); ctx.fillStyle = '#1d3557'; ctx.font = 'bold 70px Arial'; ctx.textAlign = 'center'; ctx.fillText('BANK', 150, -1080); }
    if (L === 1) { box(ctx, -900, -260, 1100, 260, '#1d3557', 10, 6); for (let i = 0; i < 3; i++) box(ctx, -860 + i * 360, -520, 300, 260, 'rgba(200,230,255,0.35)', 6, 5); box(ctx, 380, -420, 180, 420, '#457b9d', 10, 6); ctx.fillStyle = '#a8dadc'; ctx.fillRect(400, -400, 140, 100); }
    if (L === 2) { box(ctx, -1500, 0, 3000, 600, '#d6d6d6', 0, 0); for (let i = -10; i <= 10; i++) line(ctx, [[i * 200, 0], [i * 260, 600]], 'rgba(0,0,0,0.07)', 4); }
  },
  park(ctx, L, w) {
    if (L === 0) { for (let i = -6; i <= 6; i++) { ctx.fillStyle = '#7fb069'; ctx.beginPath(); ctx.ellipse(i * 420, -60, 380, 200 + 80 * hh(i), 0, PI, 0); ctx.fill(); } }
    if (L === 1) { for (let i = -5; i <= 5; i++) tree(ctx, i * 520 + 120, 1.3); box(ctx, -260, -150, 520, 30, '#8d6e63', 6, 6); box(ctx, -260, -260, 520, 26, '#8d6e63', 6, 6); line(ctx, [[-220, -120], [-220, 0]], OUT, 10); line(ctx, [[220, -120], [220, 0]], OUT, 10); }
    if (L === 2) { box(ctx, -2600, 0, 5200, 600, '#95d5b2', 0, 0); box(ctx, -2600, 60, 5200, 120, '#e9c46a', 0, 0); }
  },
};
function desk(ctx, x, y, wd, pc, w) { box(ctx, x - wd / 2, y - 210, wd, 22, '#f5f5f5', 6, 6); line(ctx, [[x + wd / 2 - 24, y - 190], [x + wd / 2 - 24, y]], OUT, 10); line(ctx, [[x - wd / 2 + 24, y - 190], [x - wd / 2 + 24, y]], OUT, 10); if (pc) { box(ctx, x - 10, y - 350, 150, 110, '#14141c', 8, 6); ctx.fillStyle = '#8fd3ff'; ctx.globalAlpha = 0.8; ctx.fillRect(x - 2, y - 342, 134, 94); ctx.globalAlpha = 1; line(ctx, [[x + 65, y - 240], [x + 65, y - 212]], OUT, 8); } }
function cart(ctx, x, y) { line(ctx, [[x - 120, y - 260], [x - 90, y - 90], [x + 110, y - 90], [x + 140, y - 230], [x - 110, y - 230]], '#8a8f96', 9); for (let i = 1; i < 5; i++) line(ctx, [[x - 105 + i * 48, y - 230], [x - 85 + i * 40, y - 90]], '#b0b5bb', 4); line(ctx, [[x - 120, y - 260], [x - 170, y - 290]], '#8a8f96', 9); circ(ctx, x - 70, y - 22, 20, '#333', 5); circ(ctx, x + 90, y - 22, 20, '#333', 5); line(ctx, [[x - 90, y - 90], [x - 70, y - 40]], '#8a8f96', 7); line(ctx, [[x + 110, y - 90], [x + 90, y - 40]], '#8a8f96', 7); }
function chair(ctx, x, y) { box(ctx, x - 60, y - 150, 120, 20, '#37474f', 6, 5); line(ctx, [[x, y - 130], [x, y - 20]], OUT, 8); line(ctx, [[x - 50, y], [x + 50, y]], OUT, 8); box(ctx, x - 70, y - 300, 22, 160, '#37474f', 6, 5); }
function plant(ctx, x, y) { box(ctx, x - 50, y - 110, 100, 110, '#bc6c25', 10, 6); for (let i = 0; i < 6; i++) { ctx.fillStyle = '#2d6a4f'; ctx.beginPath(); ctx.ellipse(x + (i - 2.5) * 22, y - 170 - abs(i - 2.5) * -8, 24, 70, (i - 2.5) * 0.35, 0, PI * 2); ctx.fill(); } }
function shelf(ctx, x, y, wd, seed) { box(ctx, x, y, wd, 600, '#d4a373', 6, 6); for (let r = 0; r < 4; r++) { line(ctx, [[x, y + 150 * r + 140], [x + wd, y + 150 * r + 140]], OUT, 6); for (let c = 0; c < 5; c++) box(ctx, x + 16 + c * 56, y + 150 * r + 50, 44, 88, PROD[abs(seed * 5 + r * 3 + c) % 8], 4, 4); } }
function shopFront(ctx, x, i, w) { box(ctx, x, -560, 480, 560, ['#e76f51', '#2a9d8f', '#e9c46a', '#8ab17d', '#b5838d'][abs(i) % 5], 6, 6); box(ctx, x + 40, -420, 240, 300, w.time === 'night' ? '#ffd98a' : '#cfe8f3', 4, 5); box(ctx, x + 320, -300, 120, 300, '#3d405b', 4, 5); box(ctx, x - 10, -600, 500, 60, '#264653', 6, 5); ctx.fillStyle = '#fff'; ctx.font = 'bold 34px Arial'; ctx.textAlign = 'center'; ctx.fillText(['CAFE', 'SHOP', 'BANK', 'BOOKS', 'BIKES', 'MARKET'][abs(i) % 6], x + 240, -558); }
function lamp(ctx, x, w) { line(ctx, [[x, 0], [x, -620], [x + 70, -620]], '#2b2d42', 12); circ(ctx, x + 80, -600, 20, w.time === 'day' ? '#eee' : '#ffe08a', 5); if (w.time !== 'day') { const g = ctx.createRadialGradient(x + 80, -600, 10, x + 80, -600, 260); g.addColorStop(0, 'rgba(255,220,140,0.35)'); g.addColorStop(1, 'rgba(255,220,140,0)'); ctx.fillStyle = g; ctx.fillRect(x - 200, -880, 560, 560); } }
function lampFloor(ctx, x, w) { line(ctx, [[x, 0], [x, -520]], OUT, 8); box(ctx, x - 70, -620, 140, 110, '#ffe8a3', 10, 6); }
function tree(ctx, x, s = 1) { line(ctx, [[x, 0], [x, -260 * s]], '#6d4c41', 26 * s); circ(ctx, x, -330 * s, 120 * s, '#52b788', 6); circ(ctx, x - 70 * s, -270 * s, 80 * s, '#40916c', 6); }
function car(ctx, x, col, dir, y = 260, sc = 1, spin = null) { ctx.save(); ctx.translate(x, y); ctx.scale(dir * sc, sc); box(ctx, -170, -110, 340, 90, col, 24, 6); box(ctx, -100, -170, 190, 70, col, 20, 6); ctx.fillStyle = '#cfe8f3'; ctx.fillRect(-88, -160, 80, 48); ctx.fillRect(4, -160, 74, 48); wheel(ctx, -100, -18, 34, spin ?? x / 34); wheel(ctx, 100, -18, 34, spin ?? x / 34); box(ctx, 150, -95, 22, 18, '#ffe08a', 4, 3); box(ctx, -172, -95, 16, 18, '#ff5d5d', 4, 3); ctx.restore(); }
function wheel(ctx, x, y, r, a) { circ(ctx, x, y, r, '#222', 6); circ(ctx, x, y, r * 0.45, '#bbb', 4); for (let k = 0; k < 4; k++) line(ctx, [[x, y], [x + cos(a + k * PI / 2) * r * 0.42, y + sin(a + k * PI / 2) * r * 0.42]], '#555', 4); }
function vehicle(ctx, kind, x, dir, col, ph, drawDriver) {   // voiture ou bus avec le conducteur derriere la vitre
  ctx.save(); ctx.translate(x, 0); ctx.scale(dir, 1);
  if (kind === 'bus') {
    box(ctx, -420, -420, 840, 360, '#f2c230', 30, 8); for (let k = 0; k < 5; k++) { box(ctx, -380 + k * 150, -380, 120, 120, 'rgba(180,220,240,0.55)', 12, 5); if (k) { const px = -320 + k * 150; line(ctx, [[px, -282], [px, -262]], PROD[k % 8], 30); circ(ctx, px, -306, 24, '#fdf3e1', 4); ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(px + 6, -310, 3.5, 0, PI * 2); ctx.arc(px - 6, -310, 3.5, 0, PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(px, -298, 7, 0.2, PI - 0.2); ctx.stroke(); } }
    ctx.restore(); drawDriver(-1); ctx.save(); ctx.translate(x, 0); ctx.scale(dir, 1);
    box(ctx, 300, -390, 110, 150, 'rgba(180,220,240,0.35)', 14, 6); box(ctx, -420, -170, 840, 110, '#e0a81a', 20, 8); wheel(ctx, -260, -50, 58, ph); wheel(ctx, 260, -50, 58, ph);
  } else {
    box(ctx, -250, -300, 300, 130, 'rgba(0,0,0,0)', 40, 0);
    ctx.restore(); drawDriver(-1); ctx.save(); ctx.translate(x, 0); ctx.scale(dir, 1);
    ctx.fillStyle = 'rgba(190,225,245,0.38)'; ctx.strokeStyle = OUT; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(-210, -175); ctx.lineTo(-150, -330); ctx.lineTo(120, -330); ctx.lineTo(210, -175); ctx.closePath(); ctx.fill(); ctx.stroke();
    box(ctx, -330, -185, 660, 140, col, 40, 8); box(ctx, 290, -160, 36, 26, '#ffe08a', 6, 4); box(ctx, -332, -160, 26, 26, '#ff5d5d', 6, 4);
    line(ctx, [[-20, -175], [-20, -60]], shade2(col), 5); wheel(ctx, -200, -45, 56, ph); wheel(ctx, 200, -45, 56, ph);
  }
  ctx.restore();
}
function shade2(hex) { const n = parseInt(String(hex).replace('#', ''), 16); return `rgb(${(n >> 16) * 0.6 | 0},${((n >> 8) & 255) * 0.6 | 0},${(n & 255) * 0.6 | 0})`; }
function bike(ctx, x, y, ph, col) { const R = 70; for (const wx of [-110, 110]) { circ(ctx, x + wx, y - R, R, 'rgba(0,0,0,0)', 8); for (let a = 0; a < 4; a++) line(ctx, [[x + wx, y - R], [x + wx + cos(ph + a * PI / 2) * R, y - R + sin(ph + a * PI / 2) * R]], OUT, 3); }
  line(ctx, [[x - 110, y - R], [x - 20, y - 190], [x + 80, y - 190], [x + 110, y - R]], col, 12); line(ctx, [[x - 20, y - 190], [x + 10, y - R], [x - 110, y - R]], col, 12); line(ctx, [[x + 80, y - 190], [x + 70, y - 240], [x + 40, y - 250]], OUT, 8); box(ctx, x - 50, y - 212, 60, 16, OUT, 6, 0); }

// ---------- acteurs ----------
function posAt(a, t) {   // position et mode a l'instant t (chemin : marche, course, velo, voiture)
  let x = a.x, mode = null, last = 0, dir = a.dir;
  for (const s of a.path) {
    const speed = { walk: 230, run: 520, bike: 620, drive: 900, bus: 600 }[s.mode], d = s.to - x, T = abs(d) / speed, start = max(s.at, last);
    if (t < start) break;
    if (t < start + T) { const k = (t - start) / T; return { x: x + d * k, mode: s.mode, dir: d < 0 ? -1 : 1, moving: true }; }
    x = s.to; last = start + T; dir = d < 0 ? -1 : 1; mode = s.mode === 'bike' || s.mode === 'drive' || s.mode === 'bus' ? s.mode : null;
  }
  return { x, mode, dir, moving: false };
}
function actNow(a, t) { let cur = null; for (const c of a.acts) if (c.at <= t && c.act !== 'pick') cur = c.act; return cur; }

// ---------- camera ----------
const FR = { two: 1.2, wide: 0.9, full: 1.25, medium: 1.65, close: 2.3, face: 2.7, low: 1.55, high: 1.1, ots: 1.9 };   // video verticale : le personnage remplit l'image
const ANCHOR = { two: 1250, wide: 1230, full: 1260, medium: 1250, close: 1120, face: 1060, low: 1380, high: 1080, ots: 1200 };   // ou tombe le point vise a l'ecran
export function drawWorld(ctx, arg, lt0, dur, api) {
  if (/^\s*split\b/i.test(arg)) return drawSplit(ctx, arg, lt0, dur, api);
  const w = parse(arg); OUT = api.outline || OUT;
  const words = api.words || [];
  let lt = lt0, fzAt = null, rw = null;
  if (w.freeze) { fzAt = tOf(w.freeze.at, words, dur * 0.4); if (lt0 >= fzAt) lt = fzAt; }   // image figee : le temps du monde s'arrete
  if (w.rewind) { const T = w.rewind.t || max(0.8, dur - 1.4), D = max(0.4, dur - T); rw = { T, D }; if (lt0 > T) lt = max(0, T - (lt0 - T) * T / D); }   // retour en arriere, deux fois plus vite
  const names = w.order, idx = api.idx;
  const A = names.map((n, i) => { const a = w.actors[n], p = posAt(a, lt); return { a, p, face: api.stateFor(n, idx, api.TT, a.emo || null, i + 1, !!a.emo), look: api.lookOf(n) }; });
  const tgt = A.find((x) => x.a.name === w.cam.target) || A[0];
  // cadrage : zoom, point vise (en coordonnees du monde), mouvements
  let z = FR[w.cam.frame] || 0.95, cx = tgt ? tgt.p.x : 0, cy = -260, k = ease(lt / max(1.5, dur));
  const inVeh = tgt && (tgt.p.mode === 'bus' || actNow(tgt.a, lt) === 'bus' || tgt.p.mode === 'drive' || actNow(tgt.a, lt) === 'drive');
  if (w.cam.frame === 'wide') { cx = A.length ? A.reduce((s, x) => s + x.p.x, 0) / A.length : 0; cy = -420; }
  if (w.cam.frame === 'two' && A.length > 1) { cx = (A[0].p.x + A[1].p.x) / 2; cy = -300; z = min(z, 1000 / max(300, abs(A[0].p.x - A[1].p.x) + 380)); }   // plan a deux : les deux dans le cadre
  if (w.cam.frame === 'close') cy = -330; if (w.cam.frame === 'face') cy = -420;
  if (w.cam.frame === 'low') cy = -150; if (w.cam.frame === 'high') cy = -520;
  if (inVeh && /^(wide|full|medium)$/.test(w.cam.frame)) { cy = -230; z = max(z, (tgt.p.mode === 'bus' || actNow(tgt.a, lt) === 'bus') ? 0.78 : 1.15); }   // vehicule : il occupe environ 60 % de la largeur
  if (tgt && /^(sit|type)$/.test(actNow(tgt.a, lt) || '') && (w.cam.frame === 'close' || w.cam.frame === 'face')) cy += 110;
  for (const m of w.cam.moves) {
    if (m === 'push') z *= 1 + 0.22 * k; if (m === 'pull') z *= 1.22 - 0.22 * k; if (m === 'drift') z *= 1 + 0.06 * k;
    if (m === 'pan-left') cx += 260 * (0.5 - k); if (m === 'pan-right') cx -= 260 * (0.5 - k);
    if (m === 'tilt-up') cy -= 300 * k; if (m === 'tilt-down') cy += 300 * k - 300;
  }
  if (!w.cam.moves.length) z *= 1 + 0.05 * k;   // jamais d'image figee : leger travelling
  let sx = 0, sy = 0, rot = 0;
  if (w.cam.moves.includes('shake')) { sx = hh(floor(lt * 24)) * 22; sy = hh(floor(lt * 24) + 5) * 22; rot = hh(floor(lt * 12) + 2) * 0.012; }
  else { sx = 5 * sin(lt * 0.9); sy = 4 * sin(lt * 1.3 + 1); }   // camera a l'epaule tres douce
  const HORIZ = (ANCHOR[w.cam.frame] || 1250) + (w.card ? 260 : 0), halfW = 540 / z;   // carte en haut : le personnage descend, la tete reste libre
  const toScreenY = (wy) => HORIZ + sy + (wy - cy) * z;
  const sky = SKY[w.time], g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]); ctx.fillStyle = g; ctx.fillRect(-W, 0, W * 3, H);
  if (w.cam.frame === 'pov') ctx.filter = 'blur(18px)';   // vue subjective : la piece floue derriere le telephone
  const layer = (L, par) => { ctx.save(); ctx.translate(540 + sx, HORIZ + sy); ctx.rotate(rot); ctx.scale(z * (0.75 + 0.25 * par), z * (0.75 + 0.25 * par)); ctx.translate(-cx * par, -cy * (0.6 + 0.4 * par)); SET[w.set](ctx, L, w, cx); ctx.restore(); };
  layer(0, 0.55); layer(1, 0.85);
  ctx.save(); ctx.translate(540 + sx, HORIZ + sy); ctx.rotate(rot); ctx.scale(z, z); ctx.translate(-cx, -cy);
  SET[w.set](ctx, 2, w, cx);
  if (w.cars || w.set === 'street') for (let i = 0; i < 2; i++) { const d = i ? -1 : 1, x = ((lt * 700 * d + i * 1900) % 4200 + 4200) % 4200 - 2100; car(ctx, x, ['#e63946', '#3a86ff'][i], d); }
  // lumiere du decor : la nuit et le soir assombrissent le fond, pas les personnages (ils restent en couleur)
  if (AMB[w.time]) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = AMB[w.time]; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); }
  // figurants : une rangee derriere (75 % de la taille des principaux, plus pales et un peu flous), jamais coupes au bord ni colles a un principal
  const N = w.extras, span = halfW * 2 - 200, scrX = (X) => 540 + sx + (X - cx) * z;
  const blockers = A.map(({ a, p }) => { const v = p.mode === 'bus' || actNow(a, lt) === 'bus', d = p.mode === 'drive' || actNow(a, lt) === 'drive'; return { x: p.x, half: v ? 540 : d ? 230 : 95 }; });
  for (let i = 0; i < N; i++) {
    const ex = cx - span / 2 + (N > 1 ? (i / (N - 1)) * span : span / 2) + (w.set === 'office' ? 0 : 40 * hh(i));
    const walk = w.set === 'street' || w.set === 'park', office = w.set === 'office';
    let bodyX = office ? ex - 32 : walk ? ex + 0.8 * ((lt * 110 * (i % 2 ? 1 : -1)) % 260) : ex;   // centre du corps dans le monde (rangee du fond : echelle 0,8)
    const half = 62;   // demi-largeur du corps d'un figurant
    if (!walk) for (const bl of blockers) { const need = bl.half + half + 70; if (abs(bodyX - bl.x) < need) bodyX = bl.x + (bodyX >= bl.x ? need : -need); }   // trop pres d'un principal : on le pousse sur le cote
    const shiftX = bodyX - (office ? ex - 32 : ex);
    let vis = min((scrX(bodyX) - half * z - 24) / 25, (1056 - scrX(bodyX) - half * z) / 25);   // dans le cadre, corps entier : fondu pres du bord
    for (const bl of blockers) vis = min(vis, (abs(bodyX - bl.x) - bl.half - half - 60) / 20);   // au moins une largeur de corps d'un principal
    vis = clamp(vis); if (walk ? vis <= 0.02 : vis < 0.98) continue;   // figurants opaques ; seuls les passants qui entrent par le bord apparaissent en fondu
    const look = (i + 2) % 4, st = { emo: ['neutral', 'happy', 'thinking', 'neutral'][i % 4], talk: false, open: 0, blink: floor(lt * 0.7 + i) % 5 === 0 }, fx = { look, face: st, named: true, flip: i % 2 === 1 };
    ctx.save(); ctx.globalAlpha = walk ? vis : 1; ctx.translate(0, -95); ctx.scale(0.8, 0.8); ctx.filter = 'blur(1.2px) saturate(0.72) brightness(1.06)';
    if (office) { const ox = (ex + shiftX) / 0.8; chair(ctx, ox - 40, 0); desk(ctx, ox + 150, 0, 240, true, w); api.fig(ctx, ox - 40, -152, 1.4, api.POSE.type(lt + i), { ...fx, flip: false }); }
    else if (walk) api.fig(ctx, bodyX / 0.8, 40, 1.4, api.POSE.walk(lt * 5 + i, 0.1), fx);
    else api.fig(ctx, (ex + shiftX) / 0.8, 0, 1.4, api.POSE.listen(lt + i), fx);
    ctx.restore();
  }
  const yScale = 1.5; let capHead = null, capTop = 700;
  for (const { a, p, face, look } of A) {
    const act = actNow(a, lt), flip = p.dir < 0, talk = face && face.talk;
    let pose, gy = 0, hold = a.hold;
    for (const c of a.acts) if (c.act === 'pick' && lt >= c.at + 0.6) hold = c.item;
    const pick = a.acts.find((c) => c.act === 'pick' && lt >= c.at && lt < c.at + 0.6);
    const inV = p.mode === 'drive' || p.mode === 'bus' || act === 'drive' || act === 'bus';
    if (inV) {
      const kind = p.mode === 'bus' || act === 'bus' ? 'bus' : 'drive', ph = p.x / 56, ddir = p.dir < 0 ? -1 : 1;
      vehicle(ctx, kind, p.x, ddir, a.color || api.accent, ph, () => { api.fig(ctx, p.x + ddir * (kind === 'bus' ? 340 : 30), kind === 'bus' ? -136 : -90, kind === 'bus' ? 0.95 : 1.0, { ...api.POSE.sit(lt), ls: 1.5, le: 0.2, rs: 1.6, re: 0.2 }, { face, look, flip: ddir < 0, named: true, outfit: a.outfit }); }, api, lt);
      if (a === tgt.a) { capHead = toScreenY(kind === 'bus' ? -320 : -250); capTop = toScreenY(kind === 'bus' ? -430 : -320); }
      continue;
    }
    shadow(ctx, p.x, 0, p.mode === 'bike' ? 260 : 120);   // ombre au sol sous chaque personnage
    if (p.mode === 'bike') { const r = rideBike(ctx, p.x, lt, flip, api); gy = r.gy; pose = r.pose; }
    else if (p.moving) pose = p.mode === 'run' ? api.POSE.run(lt * 9) : api.POSE.walk(lt * 5.6, 0.1);
    else if (pick) pose = api.POSE.reach(lt);
    else if (act === 'sit' || act === 'type') { chair(ctx, p.x + (flip ? 30 : -30), 0); if (act === 'type') desk(ctx, p.x + (flip ? -190 : 190), 0, 260, true, w); gy = -152; pose = act === 'type' ? api.POSE.type(lt) : api.POSE.sit(lt); }
    else if (act === 'yell') pose = api.POSE.argue(lt);
    else if (act === 'cower') pose = { ...api.POSE.listen(lt), lean: -0.25, ls: 1.9, le: 1.6, rs: 2.0, re: 1.5 };
    else if (act === 'phone') pose = api.POSE.phone(lt);
    else if (act === 'call') pose = { ...api.POSE.listen(lt), lean: 0, ls: 0.12, le: 0.2, rs: 0.18, re: 0.2 };   // les deux bras pendent : le bras du telephone est dessine a part
    else if (act === 'point') pose = api.POSE.point(lt);
    else if (act === 'cheer') pose = api.POSE.cheer(lt);
    else if (act === 'think') pose = api.POSE.think(lt);
    else if (act === 'wave') pose = { ...api.POSE.listen(lt), rs: 2.6 + 0.3 * sin(lt * 9), re: 0.4 };
    else if (act === 'shrug') pose = { ...api.POSE.listen(lt), ls: 0.6, le: -1.6, rs: 0.6, re: -1.6 };
    else if (act === 'sad') pose = { ...api.POSE.listen(lt), lean: 0.12 };
    else pose = talk || act === 'talk' ? api.POSE.talk(lt) : api.POSE.listen(lt);
    if ((act === 'phone' || act === 'call') && !hold) hold = 'phone';
    const SK = api.skin || '#fdf3e1', finger = (cc, x, y, rx, ry, r2 = 0) => { cc.fillStyle = SK; cc.strokeStyle = OUT; cc.lineWidth = 5; cc.beginPath(); cc.ellipse(x, y, rx, ry, r2, 0, PI * 2); cc.fill(); cc.stroke(); };
    const sleeve = api.bodyOf(look), callFront = (cc, pts) => {   // bras plie : epaule > coude > main ronde qui serre le telephone contre l'oreille
      const lean = pose.lean || 0, S = [pts.sh[0] - sin(lean) * 12, pts.sh[1] + cos(lean) * 12], R = 58, hd = pts.head;
      const Hd = [hd[0] - R * 0.95, hd[1] + R * 0.12];
      const E = [Hd[0] + 4, Hd[1] + 100];   // coude vers le bas, derriere : l'avant-bras monte le long de la tete jusqu'a l'oreille (le visage reste libre)
      cc.lineCap = 'round'; cc.lineJoin = 'round'; cc.beginPath(); cc.moveTo(S[0], S[1]); cc.lineTo(E[0], E[1]); cc.lineTo(Hd[0] - 6, Hd[1] + 14); cc.strokeStyle = OUT; cc.lineWidth = 31; cc.stroke(); cc.strokeStyle = sleeve; cc.lineWidth = 22; cc.stroke();
      cc.save(); cc.translate(Hd[0] - 4, Hd[1] - 6); cc.rotate(0.1);   // telephone : boitier sombre, ecran qui brille
      cc.fillStyle = '#16161e'; cc.strokeStyle = OUT; cc.lineWidth = 5; cc.beginPath(); cc.roundRect(-22, -48, 44, 96, 9); cc.fill(); cc.stroke();
      cc.fillStyle = '#3c5f86'; cc.beginPath(); cc.roundRect(-16, -41, 32, 82, 5); cc.fill(); cc.fillStyle = 'rgba(255,255,255,0.28)'; cc.beginPath(); cc.moveTo(-16, -41); cc.lineTo(2, -41); cc.lineTo(-16, -8); cc.closePath(); cc.fill();
      cc.fillStyle = '#0a0a10'; cc.beginPath(); cc.arc(0, -45, 2.5, 0, PI * 2); cc.fill();
      finger(cc, 8, 16, 20, 17); for (const fy of [-18, -2, 14]) finger(cc, 20, fy, 13, 9);   // paume et doigts qui enroulent le bord du telephone
      cc.restore();
    };
    const front = act === 'call' ? callFront : (hold && !(w.pz && hold === 'phone' && lt > 0.12)) ? (cc, pts) => {
      const [hx, hy] = pts.handR;
      item(cc, hold, hx + 8, hy + 14, 1.25); for (const [fx, fy] of [[-14, -4], [-14, 12], [-12, 27]]) finger(cc, hx + fx, hy + fy, 11, 8); finger(cc, hx + 26, hy - 2, 9, 12, 0.4);   // doigts autour de l'objet, pouce devant
    } : null;
    const back = null;
    api.fig(ctx, p.x, gy, yScale, pose, { face, look, flip, front, back, named: true, outfit: a.outfit, onBike: p.mode === 'bike' });
    if (p.mode === 'bike') rideBike(ctx, p.x, lt, flip, api, true);   // guidon et mains par-dessus
    if (a === (tgt && tgt.a)) { capHead = toScreenY(gy - (gy ? 210 : 400) * yScale / 1.5); capTop = toScreenY(p.mode === 'bike' ? gy - 330 : gy - 355 * yScale); }
    if (act === 'yell' && talk) ['!', '#@!', '!!'].forEach((s, i) => { const q = ((lt * 0.8 + i / 3) % 1); api.label(ctx, s, p.x + (flip ? -1 : 1) * (120 + i * 70), -560 - q * 130, 70, i === 1 ? api.gold : api.red, sin(q * PI)); });
  }
  // lampe chaude autour du personnage la nuit, a l'interieur
  if (w.time !== 'day' && tgt && !['street', 'park'].includes(w.set)) { const gx = tgt.p.x, gr = ctx.createRadialGradient(gx, -300, 40, gx, -300, 700); gr.addColorStop(0, 'rgba(255,200,120,0.16)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = gr; ctx.fillRect(gx - 800, -1100, 1600, 1200); }
  ctx.restore(); ctx.filter = 'none';
  if (w.cam.frame === 'ots' && w.cam.ots) {   // par-dessus l'epaule : A vu de dos (epaule, nuque, cheveux a ses couleurs), un peu flou, en bas a gauche
    const lk = api.lookOf(w.cam.ots[0]), bc = api.bodyOf(lk), hc = ['#8a5a2b', '#c0502a', '#8a8f9c', '#a45bd6'][lk] || '#2a1830', sk = api.skin || '#fdf3e1', ol = api.outline || '#100d1a';
    ctx.save(); ctx.filter = 'blur(3px)'; ctx.lineWidth = 7; ctx.strokeStyle = ol; ctx.lineJoin = 'round';
    ctx.translate(0, H);
    ctx.fillStyle = bc; ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(-30, -250); ctx.quadraticCurveTo(10, -330, 110, -345); ctx.quadraticCurveTo(230, -330, 262, -230); ctx.lineTo(268, 0); ctx.closePath(); ctx.fill(); ctx.stroke();   // dos et epaules
    ctx.fillStyle = sk; ctx.beginPath(); ctx.rect(78, -420, 66, 90); ctx.fill();   // nuque
    ctx.fillStyle = hc; ctx.beginPath(); ctx.ellipse(112, -500, 98, 108, 0, 0, PI * 2); ctx.fill(); ctx.stroke();   // arriere de la tete = cheveux
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(112, -595); ctx.quadraticCurveTo(90, -520, 112, -440); ctx.stroke();   // epi
    ctx.restore(); ctx.filter = 'none';
  }
  if (w.rain) { ctx.save(); ctx.strokeStyle = 'rgba(200,220,255,0.5)'; ctx.lineWidth = 3; for (let i = 0; i < 140; i++) { const x = ((i * 97.3 + lt * 300) % (W + 200)) - 100, y = ((i * 211.7 + lt * 1900) % (H + 200)) - 100; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 12, y + 40); ctx.stroke(); } ctx.restore(); }
  const vg = ctx.createRadialGradient(540, 960, 500, 540, 960, 1250); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.3)'); ctx.fillStyle = vg; ctx.fillRect(-W, 0, W * 3, H);   // vignette de cinema
  if (w.cam.moves.includes('whip') && lt < 0.25) { const q = 1 - lt / 0.25, sn = document.createElement('canvas'); sn.width = ctx.canvas.width; sn.height = ctx.canvas.height; sn.getContext('2d').drawImage(ctx.canvas, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.25 * q; for (let k = -3; k <= 3; k++) if (k) ctx.drawImage(sn, k * 14 * q, 0); ctx.restore(); }
  if (w.cam.frame === 'pov') phonePOV(ctx, lt, dur, w, { ...api, body: w.cam.target ? api.bodyOf(api.lookOf(w.cam.target)) : tgt ? api.bodyOf(tgt.look) : api.body });   // bras = manches du personnage dont c'est la vue
  const QT = w.card && w.card.scene === 'quote' ? quoteSetup(w.card.arg, words, dur) : null;
  if (QT && QT.sync) drawQuote(ctx, QT, lt0, dur, api);
  else if (w.card) {   // carte motion design en haut, le monde reste visible dessous
    ctx.save(); { const pg = ctx.createLinearGradient(0, 0, 0, 900); pg.addColorStop(0, 'rgba(8,8,16,0.97)'); pg.addColorStop(0.92, 'rgba(8,8,16,0.95)'); pg.addColorStop(1, 'rgba(8,8,16,0)'); ctx.fillStyle = pg; ctx.fillRect(-W, 0, W * 3, 900); } ctx.translate(540, -140); ctx.scale(0.78, 0.78); ctx.translate(-540, 0); api.drawMotion(ctx, w.card.scene, w.card.arg, lt, dur, api.accent); ctx.restore();
  }
  const find = (n) => A.find((x) => x.a.name === n), headOf = (x) => ({ x: scrX(x.p.x), y: toScreenY(/^(sit|type)$/.test(actNow(x.a, lt) || '') ? -360 : -480) });
  if (w.tag) drawTag(ctx, w.tag, api);
  if (w.pz) { const x = find(w.pz.who) || A[0]; if (x) drawPhoneZoom(ctx, w.pz, lt0, dur, api, { x: scrX(x.p.x) + (x.a.dir || 1) * 70, y: toScreenY(-300) }); }
  if (fzAt != null && lt0 >= fzAt) drawFreeze(ctx, w.freeze, lt0 - fzAt, find, headOf);
  if (rw && lt0 > rw.T) drawRewind(ctx, (lt0 - rw.T) / rw.D, lt0);
  let exOn = false;
  if (w.explain) {
    const E = w.explain, acr = isAcronym(E), nzw = (x) => String(x).toLowerCase().replace(/[^a-z0-9']/g, '');
    let cue = 0;
    if (w.xfrom || acr) { const key = nzw(w.xfrom || E.title), q = words.find((x) => nzw(x.w) === key); cue = q ? max(0, q.s - 0.12) : w.xfrom ? 0 : 0.3; }
    if (lt0 >= cue) { exOn = true; drawExplain(ctx, E, lt0, dur, api, cue, acr, words, w.xfrom || (acr ? E.title : null)); }
  }
  // ou poser les sous-titres sans cacher le visage : tiers bas par defaut (au-dessus des 20 % de securite des Shorts), en haut si le visage est bas
  const head = capHead == null ? 700 : capHead;
  let capY = w.cam.frame === 'pov' ? 0.075 : QT && QT.sync ? 0.86 : w.card ? 0.8 : head > 1100 ? 0.16 : 0.72;
  if (!w.card && w.cam.frame !== 'pov' && tgt && (tgt.p.moving || tgt.p.mode)) capY = clamp((capTop - 170) / H, 0.08, 0.72);   // plan d'action : sous-titre au-dessus de la tete
  if (w.pz && !exOn) capY = 0.78;   // sous le telephone (jamais sur son en-tete)
  if (exOn) capY = 0.9;
  return { captionY: capY };
}
// ---------- ecran dedie : une methode s'explique en plein ecran, exacte et synchronisee sur la voix ----------
const back = (x) => { x = clamp(x); const c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
function tOf(spec, words, dflt) {   // "2.5" = secondes ; sinon un mot dit
  if (spec != null && /^[\d.]+$/.test(spec)) return parseFloat(spec);
  const n = (x) => String(x).toLowerCase().replace(/[^a-z0-9']/g, ''), q = words.find((x) => n(x.w) === n(spec || ''));
  return q ? q.s : dflt;
}
function isAcronym(E) { const t = E.title.replace(/[^A-Za-z]/g, ''); return t.length >= 3 && t.length === E.items.length && [...t.toUpperCase()].every((ch, i) => (E.items[i].label || '').trim().toUpperCase().startsWith(ch)); }
function fitText(ctx, str, x, y, size, col, o = {}) {
  let sz = size; ctx.font = `${o.weight || 900} ${sz}px "Segoe UI", Arial`; while (o.maxW && ctx.measureText(str).width > o.maxW && sz > 18) { sz -= 2; ctx.font = `${o.weight || 900} ${sz}px "Segoe UI", Arial`; }
  ctx.fillStyle = col; ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y); ctx.textBaseline = 'alphabetic';
}
function itemTimes(E, words, from, cue, dur) {   // instant (s) ou chaque element est dit : on cherche son mot-cle dans les mots entendus, dans l'ordre
  const n = (x) => String(x).toLowerCase().replace(/[^a-z0-9']/g, '');
  let cur = 0; if (from) { const j = words.findIndex((x) => n(x.w) === n(from)); if (j >= 0) cur = j + 1; }
  const out = E.items.map((it) => {
    const key = n(it.key || (it.label || it.txt).split(/\s+/)[0]); let f = -1;
    for (let j = cur; j < words.length; j++) if (n(words[j].w) === key) { f = j; break; }
    if (f < 0 && key.length >= 4) for (let j = cur; j < words.length; j++) if (n(words[j].w).startsWith(key.slice(0, 4))) { f = j; break; }
    if (f < 0) return null; cur = f + 1; return max(cue + 0.2, words[f].s - 0.05);
  });
  const a = cue + 0.7, b = max(a + 1, dur - 0.8);
  return out.map((v, i) => (v == null ? a + (b - a) * (i / max(1, out.length)) : v));
}
function drawExplain(ctx, E, lt, dur, api, cue, acr, words, from) {
  const A = api.accent || '#5b8cff', q = ease((lt - cue) / 0.3), times = itemTimes(E, words, from, cue, dur), n = E.items.length;
  ctx.save(); ctx.globalAlpha = q; ctx.translate(0, (1 - q) * 120);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d1230'); g.addColorStop(1, '#202c72'); ctx.fillStyle = g; ctx.fillRect(-W, -300, W * 3, H + 600);
  ctx.save(); ctx.globalAlpha = q * 0.2; ctx.fillStyle = A; ctx.beginPath(); ctx.arc(120 + 40 * sin(lt * 0.6), 330, 360, 0, PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(980, 1450 + 30 * cos(lt * 0.5), 420, 0, PI * 2); ctx.fill(); ctx.restore();
  // titre : en acronyme, chaque lettre s'allume quand son mot est dit
  let tsz = 112, tl2 = null; if (!acr) { ctx.font = `900 ${tsz}px "Segoe UI", Arial`; while (ctx.measureText(E.title.toUpperCase()).width > 980 && tsz > 88) { tsz -= 2; ctx.font = `900 ${tsz}px "Segoe UI", Arial`; } if (ctx.measureText(E.title.toUpperCase()).width > 980) { const ws = E.title.toUpperCase().split(' '), h = Math.ceil(ws.length / 2); tl2 = [ws.slice(0, h).join(' '), ws.slice(h).join(' ')]; } }
  const tt = ease((lt - cue) / 0.35), pop = back((lt - cue) / 0.45), ty = acr ? 330 : tl2 ? 300 : 270;
  ctx.save(); ctx.translate(540, ty); ctx.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop); ctx.globalAlpha = q * tt;
  if (acr) { const letters = [...E.title.replace(/[^A-Za-z]/g, '').toUpperCase()], sz = 300, step = sz * 0.68, x0 = -((letters.length - 1) * step) / 2; letters.forEach((ch, i) => { const lit = lt >= times[i]; ctx.save(); ctx.translate(x0 + i * step, 0); const bump = lit ? 1 + 0.18 * max(0, 1 - (lt - times[i]) * 3) : 1; ctx.scale(bump, bump); ctx.shadowColor = lit ? A : 'transparent'; ctx.shadowBlur = lit ? 50 : 0; fitText(ctx, ch, 0, 0, sz, lit ? A : 'rgba(255,255,255,0.28)'); ctx.restore(); }); }
  else if (tl2) { fitText(ctx, tl2[0], 0, -48, 92, '#ffffff'); fitText(ctx, tl2[1], 0, 48, 92, '#ffffff'); }
  else fitText(ctx, E.title.toUpperCase(), 0, 0, tsz, '#ffffff', { maxW: 980 });
  ctx.restore();
  const rowH = min(300, 1100 / max(1, n)), y0 = (acr ? 600 : 520 + (tl2 ? 70 : 0)) + rowH / 2;
  E.items.forEach((it, i) => {
    const lit = lt >= times[i], pp = back((lt - times[i]) / 0.4); if (!acr && !lit) return;
    const y = y0 + i * rowH, sc = acr ? (lit ? 1 + 0.04 * max(0, 1 - (lt - times[i]) * 2.5) : 1) : 0.7 + 0.3 * pp, RW = 490;
    ctx.save(); ctx.globalAlpha = q * (acr ? (lit ? 1 : 0.38) : clamp(pp)); ctx.translate(540, y); ctx.scale(sc, sc); if (!acr) ctx.translate((1 - clamp(pp)) * -160, 0);
    ctx.fillStyle = lit ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.06)'; ctx.strokeStyle = lit ? A : 'rgba(255,255,255,0.18)'; ctx.lineWidth = lit ? 6 : 3; ctx.beginPath(); ctx.roundRect(-RW, -rowH / 2 + 10, RW * 2, rowH - 20, 34); ctx.fill(); ctx.stroke();
    const r = 46, pill = it.left && !acr, lw = pill ? 200 : 2 * r, tx0 = -RW + 24 + lw + 26;
    ctx.fillStyle = lit ? A : 'rgba(255,255,255,0.25)'; ctx.beginPath();
    if (pill) ctx.roundRect(-RW + 24, -52, lw, 104, 30); else ctx.arc(-RW + 24 + r, 0, r, 0, PI * 2); ctx.fill();
    if (acr) fitText(ctx, it.label.trim()[0].toUpperCase(), -RW + 24 + r, 4, 66, '#0d1230');
    else if (pill) fitText(ctx, it.left, -RW + 24 + lw / 2, 4, 70, '#0d1230', { maxW: lw - 20 });
    else { ctx.strokeStyle = '#0d1230'; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(-RW + 24 + r - r * 0.4, 4); ctx.lineTo(-RW + 24 + r - r * 0.08, r * 0.32); ctx.lineTo(-RW + 24 + r + r * 0.45, -r * 0.3); ctx.stroke(); }
    const mw = RW - 24 - tx0; let S = 74, ls; for (; S >= 56; S -= 2) { ctx.font = `900 ${S}px "Segoe UI", Arial`; ls = wrapTo(ctx, it.label, mw); if (ls.length <= 2 && ls.every((l) => ctx.measureText(l).width <= mw)) break; }
    S = max(56, S); ctx.font = `900 ${S}px "Segoe UI", Arial`; ls = wrapTo(ctx, it.label, mw); ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ls.forEach((l, k) => ctx.fillText(l, tx0, 4 + (k - (ls.length - 1) / 2) * S * 1.12)); ctx.textBaseline = 'alphabetic';
    ctx.restore();
  });
  ctx.restore();
}
// ---------- citation lue par la voix : plein ecran, les mots s'allument quand ils sont dits, zoom lent ----------
function quoteSetup(arg, words, dur) {
  const m = String(arg).match(/^\s*["“]([^"”]+)["”]\s*(.*)$/), text = (m ? m[1] : arg).trim(), author = m ? m[2].trim() : '', qw = text.split(/\s+/), n = (x) => String(x).toLowerCase().replace(/[^a-z0-9']/g, '');
  const t = qw.map(() => null); let j = 0;
  qw.forEach((q, i) => { const lim = i === 0 ? words.length : Math.min(words.length, j + 6); for (let k = j; k < lim; k++) { const a = n(q), b = n(words[k].w); if (a && (a === b || (a.length >= 4 && b.length >= 4 && a.slice(0, 4) === b.slice(0, 4)))) { t[i] = words[k].s; j = k + 1; break; } } });
  const anchors = t.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0);
  if (anchors.length < 3) return { sync: false };
  for (let i = 0; i < qw.length; i++) if (t[i] == null) {
    const p = anchors.filter((x) => x < i).pop(), q = anchors.find((x) => x > i);
    t[i] = p == null ? t[q] - 0.25 * (q - i) : q == null ? t[p] + 0.3 * (i - p) : t[p] + (t[q] - t[p]) * (i - p) / (q - p);
  }
  return { sync: true, qw, t, author };
}
function drawQuote(ctx, Q, lt, dur, api) {
  const A = api.accent || '#5b8cff', q = ease(lt / 0.35), z = 1 + 0.07 * clamp(lt / max(2, dur));
  ctx.save(); ctx.globalAlpha = q;
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d1230'); g.addColorStop(1, '#202c72'); ctx.fillStyle = g; ctx.fillRect(-W, -300, W * 3, H + 600);
  ctx.translate(540, 900); ctx.scale(z, z); ctx.translate(-540, -900);
  ctx.font = '900 380px Georgia, serif'; ctx.fillStyle = A; ctx.globalAlpha = q * 0.9; ctx.textAlign = 'center'; ctx.fillText('\u201C', 540, 560); ctx.globalAlpha = q;
  const FSZ = 84; ctx.font = `900 ${FSZ}px "Segoe UI", Arial`; const sp = ctx.measureText(' ').width, lines = []; let cur = [], cw = 0;
  Q.qw.forEach((wd, i) => { const ww = ctx.measureText(wd).width; if (cur.length && cw + sp + ww > 900) { lines.push(cur); cur = []; cw = 0; } cw += (cur.length ? sp : 0) + ww; cur.push({ wd, i, ww }); }); if (cur.length) lines.push(cur);
  const lh = 112, y0 = 900 - ((lines.length - 1) / 2) * lh;
  lines.forEach((ln, li) => {
    const tw = ln.reduce((a2, x) => a2 + x.ww, 0) + sp * (ln.length - 1); let x = 540 - tw / 2;
    ln.forEach((it) => {
      const lit = lt >= Q.t[it.i], age = lt - Q.t[it.i], cur2 = lit && age < 0.45, bump = cur2 ? 1 + 0.12 * (1 - age / 0.45) : 1;
      ctx.save(); ctx.translate(x + it.ww / 2, y0 + li * lh); ctx.scale(bump, bump); ctx.font = `900 ${FSZ}px "Segoe UI", Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = cur2 ? A : lit ? '#ffffff' : 'rgba(255,255,255,0.3)'; if (cur2) { ctx.shadowColor = A; ctx.shadowBlur = 36; } ctx.fillText(it.wd, 0, 0); ctx.restore(); x += it.ww + sp;
    });
  });
  if (Q.author) { const a2 = ease((lt - (Q.t[Q.t.length - 1] + 0.2)) / 0.4); ctx.globalAlpha = q * a2; fitText(ctx, '\u2014 ' + Q.author, 540, y0 + lines.length * lh + 30, 72, A, { maxW: 900 }); }
  ctx.restore();
}
function drawTag(ctx, text, api) {
  const A = api.accent || '#5b8cff'; ctx.save(); ctx.font = '900 60px "Segoe UI", Arial'; const wd = ctx.measureText(text).width + 90;
  ctx.fillStyle = A; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(540 - wd / 2, 70, wd, 96, 48); ctx.fill(); ctx.stroke();
  fitText(ctx, text, 540, 120, 60, '#0d1230'); ctx.restore();
}
// ---------- telephone : le stickman le tourne vers la camera, la camera entre dans l'ecran (bord visible), l'explication joue dedans, puis retour ----------
function drawPhoneZoom(ctx, pz, lt, dur, api, org) {
  const A = api.accent || '#5b8cff', s1 = min(0.9, dur * 0.15), s2 = s1 + 0.85, e2 = dur - 0.25, e1 = e2 - 0.85;
  const k = ease((lt - s1) / (s2 - s1)) * (1 - ease((lt - e1) / (e2 - e1)));
  const small = { x: org.x - 42, y: org.y - 80, w: 84, h: 150 }, big = { x: 190, y: 120, w: 700, h: 1230 };
  if (lt < s1 + 0.01 || k <= 0.001) { const pre = ease(lt / max(0.3, s1)) * (k > 0 || lt > e2 - 0.01 ? 0 : 1); if (pre > 0 && lt < s2) { ctx.save(); ctx.translate(small.x + small.w / 2, small.y + small.h / 2); ctx.scale(0.25 + 0.75 * pre, 1); ctx.fillStyle = '#101016'; ctx.strokeStyle = OUT; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(-small.w / 2, -small.h / 2, small.w, small.h, 16); ctx.fill(); ctx.stroke(); ctx.fillStyle = A; ctx.beginPath(); ctx.roundRect(-small.w / 2 + 7, -small.h / 2 + 9, small.w - 14, small.h - 18, 10); ctx.fill(); ctx.restore(); } return; }
  const m = ctx.getTransform(), dx = m.a * org.x + m.e, dy = m.d * org.y + m.f, sn = document.createElement('canvas'); sn.width = ctx.canvas.width; sn.height = ctx.canvas.height; sn.getContext('2d').drawImage(ctx.canvas, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.translate(dx, dy); ctx.scale(1 + 0.7 * k, 1 + 0.7 * k); ctx.translate(-dx, -dy); ctx.drawImage(sn, 0, 0); ctx.restore();   // le monde grossit vers le telephone
  ctx.fillStyle = `rgba(6,8,20,${0.62 * k})`; ctx.fillRect(-W, 0, W * 3, H);
  const r = { x: lerp(small.x, big.x, k), y: lerp(small.y, big.y, k), w: lerp(small.w, big.w, k), h: lerp(small.h, big.h, k) }, bz = lerp(7, 20, k);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40 * k; ctx.fillStyle = '#101016'; ctx.strokeStyle = OUT; ctx.lineWidth = 10; ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, lerp(16, 70, k)); ctx.fill(); ctx.stroke(); ctx.restore();   // bord du telephone toujours visible
  ctx.save(); ctx.beginPath(); ctx.roundRect(r.x + bz, r.y + bz, r.w - 2 * bz, r.h - 2 * bz, lerp(10, 54, k)); ctx.clip();
  const sc = (r.w - 2 * bz) / 540; ctx.translate(r.x + bz, r.y + bz); ctx.scale(sc, sc);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 540, 2200); ctx.fillStyle = '#f4f4f7'; ctx.fillRect(0, 0, 540, 130);
  const toM = pz.msgs.find((x2) => /^to\s*:/i.test(x2)), msgs = pz.msgs.filter((x2) => !/^to\s*:/i.test(x2)), who = (toM ? toM.replace(/^to\s*:\s*/i, '') : ((msgs.find((x2) => !/^(me|seen|typing)\s*:?/i.test(x2) && !KIND.test(x2)) || 'App:').split(':')[0].trim())) || 'App', FSP = 50;
  ctx.fillStyle = A; ctx.beginPath(); ctx.arc(76, 66, 36, 0, PI * 2); ctx.fill(); fitText(ctx, who.slice(0, 1).toUpperCase(), 76, 68, 40, '#fff');
  fitText(ctx, who, 130, 68, 46, '#15151c', { align: 'left', maxW: 380, weight: 800 });
  const step = max(0.5, (e1 - s2 - 0.6) / max(1, msgs.length)), hs = msgs.map((mm) => { ctx.save(); ctx.globalAlpha = 0; const h3 = msgBlock(ctx, 26, 0, 488, mm, A, FSP); ctx.restore(); return h3; });
  const tot = hs.reduce((a3, b3) => a3 + b3, 0), gap = clamp((970 - 130 - tot) / (msgs.length + 1), 30, 110); let y = 130 + max(gap, (970 - 130 - tot - gap * (msgs.length - 1)) / 2);
  msgs.forEach((mm, i) => { const born = /^typing\b/i.test(mm) ? s1 + 0.45 : s1 + i * min(step * 0.8, 0.12), pop = ease((lt - born + 0.15) / 0.2); if (pop > 0) { ctx.save(); ctx.globalAlpha = pop; ctx.translate(0, (1 - pop) * 30); msgBlock(ctx, 26, y, 488, mm, A, FSP, lt - born); ctx.restore(); } y += hs[i] + gap; });
  ctx.restore();
}
// ---------- image figee : couleurs eteintes, fleches et etiquettes qui nomment ce qui se passe ----------
function drawFreeze(ctx, fz, t, find, headOf) {
  const q = ease(t / 0.25), sn = document.createElement('canvas'); sn.width = ctx.canvas.width; sn.height = ctx.canvas.height; sn.getContext('2d').drawImage(ctx.canvas, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = `grayscale(${(0.92 * q).toFixed(2)}) contrast(${(1 + 0.12 * q).toFixed(2)}) brightness(${(1 - 0.14 * q).toFixed(2)})`; ctx.drawImage(sn, 0, 0); ctx.filter = 'none'; ctx.restore();
  if (t < 0.18) { ctx.fillStyle = `rgba(255,255,255,${0.55 * (1 - t / 0.18)})`; ctx.fillRect(-W, 0, W * 3, H); }
  fz.labels.forEach((lb, i) => {
    const a = find(lb.who) || find(Object.keys({})[0]); const hd = a ? headOf(a) : { x: 540, y: 800 }, kk = back((t - 0.25 - i * 0.4) / 0.3); if (kk <= 0) return;
    const side = i % 2 ? 1 : -1, lx = clamp(hd.x + side * 230, 300, 780), ly = clamp(hd.y - 230 - (i > 1 ? 150 : 0), 150, 1500);
    ctx.save(); ctx.strokeStyle = '#ff3b4d'; ctx.fillStyle = '#ff3b4d'; ctx.lineWidth = 12; ctx.lineCap = 'round';
    const ex = lerp(lx, hd.x, ease(kk)), ey = lerp(ly + 50, hd.y - 110, ease(kk)); ctx.beginPath(); ctx.moveTo(lx, ly + 50); ctx.lineTo(ex, ey); ctx.stroke();
    const an = Math.atan2(ey - (ly + 50), ex - lx); ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - 40 * cos(an - 0.45), ey - 40 * sin(an - 0.45)); ctx.lineTo(ex - 40 * cos(an + 0.45), ey - 40 * sin(an + 0.45)); ctx.closePath(); ctx.fill();   // fleche
    ctx.translate(lx, ly); ctx.scale(kk, kk); ctx.font = '900 54px "Segoe UI", Arial'; const wd = ctx.measureText(lb.text).width + 60; ctx.fillStyle = '#ff3b4d'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(-wd / 2, -44, wd, 88, 20); ctx.fill(); ctx.stroke(); fitText(ctx, lb.text, 0, 2, 54, '#ffffff'); ctx.restore();
  });
  ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(64, 70, 14, 50); ctx.fillRect(94, 70, 14, 50); ctx.restore();   // symbole pause
}
// ---------- retour en arriere : bandes VHS, lignes, REW ----------
function drawRewind(ctx, p, lt) {
  const cw = ctx.canvas.width, ch = ctx.canvas.height, sn = document.createElement('canvas'); sn.width = cw; sn.height = ch; sn.getContext('2d').drawImage(ctx.canvas, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < 7; i++) { const y = ((hh(floor(lt * 14) + i * 3) + 0.5) * ch) | 0, h = (0.02 + 0.05 * (hh(i + 40) + 0.5)) * ch, dx = hh(floor(lt * 20) + i) * 0.12 * cw; ctx.drawImage(sn, 0, y, cw, h, dx, y, cw, h); }
  ctx.fillStyle = 'rgba(70,90,255,0.13)'; ctx.fillRect(0, 0, cw, ch); ctx.fillStyle = 'rgba(0,0,0,0.16)'; for (let y = 0; y < ch; y += 9) ctx.fillRect(0, y, cw, 3);
  const by = ((lt * 0.9) % 1) * ch; ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(0, by, cw, ch * 0.04);
  ctx.restore();
  ctx.save(); ctx.font = '900 70px "Courier New", monospace'; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.shadowColor = '#000'; ctx.shadowBlur = 8; if (floor(lt * 4) % 2 === 0) ctx.fillText('\u25C4\u25C4 REW', 70, 170); ctx.font = '700 44px "Courier New", monospace'; ctx.fillText('00:0' + (floor((1 - p) * 9)) + ':' + String(floor((1 - p) * 99)).padStart(2, '0'), 70, 230); ctx.restore();
}
// ---------- ecran partage : deux moities qui jouent cote a cote (avant / apres) ----------
//   [world split GAUCHE :: plan, plan, plan :: DROITE :: plan, plan, plan]   (dans un plan, "," separe les elements)
function drawSplit(ctx, arg, lt, dur, api) {
  const parts = String(arg).replace(/^\s*split\s*/i, '').split('::').map((x) => x.trim()), sides = [{ label: parts[0], plan: parts[1] }, { label: parts[2], plan: parts[3] }], cols = ['#ff6b6b', '#5df2a0'];
  sides.forEach((sd, i) => { ctx.save(); ctx.beginPath(); ctx.rect(i * 540, 0, 540, H); ctx.clip(); ctx.translate(i * 540 - 270, 0); drawWorld(ctx, (sd.plan || 'street day').replace(/\s*,\s*/g, '; '), lt, dur, api); ctx.restore(); });
  ctx.save(); ctx.fillStyle = '#fff'; ctx.fillRect(534, 0, 12, H);
  sides.forEach((sd, i) => { ctx.font = '900 54px "Segoe UI", Arial'; const wd = min(500, ctx.measureText(sd.label || '').width + 50); ctx.fillStyle = cols[i]; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(i * 540 + 270 - wd / 2, 70, wd, 90, 30); ctx.fill(); ctx.stroke(); fitText(ctx, sd.label || '', i * 540 + 270, 116, 54, '#0d1230', { maxW: 480 }); });
  ctx.restore();
  return { captionY: 0.86 };
}

function shadow(ctx, x, y, r) { ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(x, y + 4, r, r * 0.16, 0, 0, PI * 2); ctx.fill(); ctx.restore(); }
// velo a l'echelle : roues a hauteur des hanches, selle sous le bassin, pieds sur les pedales (cinematique inverse), mains au guidon
const BW = 112, BL = 230;   // rayon des roues, empattement (unites du monde)
function rideBike(ctx, x, lt, flip, api, top = false) {
  const d = flip ? -1 : 1, ph = lt * 6.5, R = BW, rearX = x - d * BL / 2, frontX = x + d * BL / 2, ay = -R, crankX = x - d * 18, crankY = -R + 6, cr = 36;
  const seatX = x - d * 60, seatY = -R - 150, barX = x + d * 92, barY = -R - 175, col = api.accent || '#3a86ff', s = 1.5;
  if (top) { line(ctx, [[barX - d * 6, barY + 30], [barX, barY], [barX - d * 30, barY - 6]], OUT, 9); return; }
  for (const wx of [rearX, frontX]) { circ(ctx, wx, ay, R, 'rgba(0,0,0,0)', 9); circ(ctx, wx, ay, R - 9, 'rgba(0,0,0,0)', 3); for (let k = 0; k < 8; k++) { const a = ph * d + k * PI / 4; line(ctx, [[wx, ay], [wx + cos(a) * (R - 10), ay + sin(a) * (R - 10)]], '#888', 2.5); } circ(ctx, wx, ay, 9, '#ddd', 4); }
  line(ctx, [[rearX, ay], [crankX, crankY], [seatX, seatY + 22], [rearX, ay]], col, 13);   // triangle arriere
  line(ctx, [[crankX, crankY], [barX - d * 12, barY + 40], [seatX + d * 4, seatY + 26]], col, 13);   // tube diagonal et horizontal
  line(ctx, [[barX - d * 12, barY + 40], [frontX, ay]], col, 13);   // fourche
  line(ctx, [[barX - d * 12, barY + 40], [barX, barY]], OUT, 9);   // potence
  box(ctx, seatX - 34, seatY + 8, 68, 16, OUT, 8, 0);   // selle
  ctx.strokeStyle = '#444'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse((rearX + crankX) / 2, (ay + crankY) / 2, abs(crankX - rearX) / 2 + 22, 24, 0, 0, PI * 2); ctx.stroke();   // chaine
  const pedal = (o) => [crankX + d * cos(ph + o) * cr, crankY + sin(ph + o) * cr];
  for (const o of [0, PI]) { const [px, py] = pedal(o); line(ctx, [[crankX, crankY], [px, py]], '#333', 6); box(ctx, px - 16, py - 4, 32, 9, '#222', 3, 2); }
  circ(ctx, crankX, crankY, 14, '#555', 4);
  // pose : hanche sur la selle ; jambes et bras calcules pour toucher pedales et guidon (angles depuis la verticale basse, positif = vers l'avant)
  const ik = (dx, dy, l1, l2) => { const dist = min(l1 + l2 - 0.5, Math.hypot(dx, dy)), th = Math.atan2(dx, dy), b = Math.acos(clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1)), gm = Math.acos(clamp((l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2), -1, 1)); return [th + b, -(PI - gm)]; };
  const hipX = seatX, hipY = seatY, leg = (o) => { const [px, py] = pedal(o); return ik(d * (px - hipX) / s, (py - 12 - hipY) / s, 56, 52); };
  const [lh, lk] = leg(0), [rh, rk] = leg(PI), lean = 0.55, sh = [sin(lean) * 112, -cos(lean) * 112], arm = [sh[0] - sin(lean) * 12, sh[1] + cos(lean) * 12];
  const [as, ae] = ik((d * (barX - hipX)) / s - arm[0], (barY - hipY) / s - arm[1], 48, 46);
  return { gy: hipY, pose: { hipY: 0, lh, lk, rh, rk, ls: as - ae * 0.2, le: -ae * 0.6 - 0.05, rs: as, re: -ae, lean, drop: 0 }, ...{} };
}

// ---------- vue subjective : le telephone dans les deux mains (cam pov ; chat ... ; type ...) ----------
function bubble(ctx, x, y, maxW, txt, mine, accent, fs = 34) {
  ctx.font = `700 ${fs}px "Segoe UI", Arial`; const words = txt.split(' '), lines = []; let cur = '', pd = fs * 0.65, lh = fs * 1.25;
  for (const wd of words) { const tst = cur ? cur + ' ' + wd : wd; if (ctx.measureText(tst).width > maxW - 2 * pd && cur) { lines.push(cur); cur = wd; } else cur = tst; } if (cur) lines.push(cur);
  const bw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 2 * pd), bh = lines.length * lh + fs * 0.8, bx = mine ? x + maxW - bw : x;
  ctx.fillStyle = mine ? accent : '#e9e9ee'; ctx.beginPath(); ctx.roundRect(bx, y, bw, bh, fs * 0.75); ctx.fill();
  ctx.fillStyle = mine ? '#fff' : '#15151c'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; lines.forEach((l, i) => ctx.fillText(l, bx + pd, y + fs * 0.4 + fs * 0.92 + i * lh));
  return bh;
}
// elements riches d'un ecran de telephone :  · "sub: texte" · "bar: Etiquette ~ 25" · "toggle: Etiquette ~ on" · "cal: v x . . . . ." (v fait, x rate, . vide)
const KIND = /^(big|sub|bar|toggle|cal)\s*:\s*(.*)$/i;
function wrapTo(ctx, txt, maxW) { const out = []; let cur = ''; for (const wd of String(txt).split(' ')) { const t2 = cur ? cur + ' ' + wd : wd; if (ctx.measureText(t2).width > maxW && cur) { out.push(cur); cur = wd; } else cur = t2; } if (cur) out.push(cur); return out; }
function msgBlock(ctx, x, y, maxW, raw, acc, fs, t = 9) {
  if (/^seen\s*:/i.test(raw)) { ctx.font = `700 ${fs * 0.72}px "Segoe UI", Arial`; ctx.fillStyle = '#7d808d'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillText('Seen ' + String(raw).replace(/^seen\s*:\s*/i, ''), x + maxW - 8, y + fs * 0.72); return fs * 0.95; }
  if (/^typing\b/i.test(raw)) { const on = t < 1.2 || t > 1e8 ? 1 : 0, cyc = t < 0.7; ctx.save(); ctx.globalAlpha *= (t > 1e8 ? 1 : cyc ? 1 : 0); const bw = fs * 2.2, bh = fs * 1.2; ctx.fillStyle = '#e9e9ee'; ctx.beginPath(); ctx.roundRect(x, y, bw, bh, bh / 2); ctx.fill(); for (let i = 0; i < 3; i++) { ctx.fillStyle = `rgba(110,113,125,${0.45 + 0.55 * Math.max(0, Math.sin(t * 7 - i * 0.9))})`; ctx.beginPath(); ctx.arc(x + bw / 2 + (i - 1) * fs * 0.45, y + bh / 2, fs * 0.15, 0, PI * 2); ctx.fill(); } ctx.restore(); return bh; }
  const m = String(raw).match(KIND);
  if (!m) return bubble(ctx, x, y, maxW, String(raw).replace(/^[^:]{1,20}:\s*/, ''), /^me\s*:/i.test(raw), acc, fs);
  const kind = m[1].toLowerCase(), [a = '', b = '', c = ''] = m[2].split('~').map((q) => q.trim()), cx = x + maxW / 2, FONT2 = '"Segoe UI", Arial';
  if (kind === 'big') {
    const col = b || '#e5383b'; let S = fs * 2.5, lines;
    for (; S > fs * 1.5; S -= 4) { ctx.font = `900 ${S}px ${FONT2}`; lines = wrapTo(ctx, a, maxW - 40); if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= maxW - 40)) break; }
    ctx.font = `900 ${S}px ${FONT2}`; lines = wrapTo(ctx, a, maxW - 40); const h = lines.length * S * 1.08 + fs * 1.1, k2 = Math.min(1, Math.max(0, t / 0.4));
    ctx.save(); ctx.globalAlpha *= k2; ctx.fillStyle = col + '22'; ctx.strokeStyle = col; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(x, y, maxW, h, 36); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; lines.forEach((l, i) => ctx.fillText(l, cx, y + fs * 0.55 + S * 0.86 + i * S * 1.08)); ctx.restore(); return h;
  }
  if (kind === 'sub') {
    ctx.font = `800 ${fs}px ${FONT2}`; const lines = wrapTo(ctx, a, maxW - 20), h = lines.length * fs * 1.25 + fs * 0.4;
    ctx.fillStyle = b || '#2c2e3a'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; lines.forEach((l, i) => ctx.fillText(l, cx, y + fs * 0.2 + fs * 0.95 + i * fs * 1.25)); return h;
  }
  if (kind === 'bar') {
    const pct = Math.max(0, Math.min(100, parseFloat(b) || 0)), fill = pct / 100 * Math.min(1, Math.max(0, t / 0.9)), h = fs * 2.3, bh = fs * 0.8;
    ctx.font = `800 ${fs}px ${FONT2}`; ctx.fillStyle = '#15151c'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(a, x + 6, y + fs * 0.95); ctx.textAlign = 'right'; ctx.fillStyle = acc; ctx.fillText(Math.round(fill * 100) + '%', x + maxW - 6, y + fs * 0.95);
    ctx.fillStyle = '#e3e4ea'; ctx.beginPath(); ctx.roundRect(x, y + fs * 1.3, maxW, bh, bh / 2); ctx.fill(); ctx.fillStyle = c || acc; ctx.beginPath(); ctx.roundRect(x, y + fs * 1.3, Math.max(bh, maxW * fill), bh, bh / 2); ctx.fill(); return h;
  }
  if (kind === 'toggle') {
    const on = !/^off$/i.test(b), h = fs * 2.2, sw = fs * 2.4, sh = fs * 1.3, k3 = Math.min(1, Math.max(0, (t - 0.5) / 0.3)), p2 = on ? k3 : 0;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#d0d2da'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(x, y, maxW, h, 30); ctx.fill(); ctx.stroke();
    ctx.font = `800 ${fs}px ${FONT2}`; ctx.fillStyle = '#15151c'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(a, x + 26, y + h / 2 + 2); ctx.textBaseline = 'alphabetic';
    const sx = x + maxW - 26 - sw, sy = y + (h - sh) / 2; ctx.fillStyle = p2 > 0.5 ? '#22b573' : '#c3c5cf'; ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, sh / 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sx + sh / 2 + (sw - sh) * p2, sy + sh / 2, sh / 2 - 6, 0, PI * 2); ctx.fill(); return h;
  }
  // cal : une semaine
  const st = (a || 'v x . . . . .').split(/\s+/), DAYS = 'MTWTFSS', d = Math.min(fs * 1.5, maxW / 7 - 6), h = fs * 0.95 + d + fs * 0.7;
  st.slice(0, 7).forEach((s2, i) => {
    const px = x + (i + 0.5) * maxW / 7, py = y + fs * 0.95 + d / 2, ok = /^[v✓]$/i.test(s2), no = /^[x✗]$/i.test(s2), pp = Math.min(1, Math.max(0, (t - i * 0.12) / 0.3));
    ctx.font = `800 ${fs * 0.85}px ${FONT2}`; ctx.fillStyle = '#5a5d6b'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(DAYS[i], px, y + fs * 0.8);
    ctx.save(); ctx.translate(px, py); ctx.scale(pp, pp); ctx.fillStyle = ok ? '#22b573' : no ? '#e5383b' : '#e3e4ea'; ctx.beginPath(); ctx.arc(0, 0, d / 2, 0, PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = d * 0.13; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (ok) { ctx.beginPath(); ctx.moveTo(-d * 0.2, 0); ctx.lineTo(-d * 0.05, d * 0.15); ctx.lineTo(d * 0.24, -d * 0.16); ctx.stroke(); }
    if (no) { ctx.beginPath(); ctx.moveTo(-d * 0.18, -d * 0.18); ctx.lineTo(d * 0.18, d * 0.18); ctx.moveTo(d * 0.18, -d * 0.18); ctx.lineTo(-d * 0.18, d * 0.18); ctx.stroke(); }
    ctx.restore();
  });
  return h;
}
function phonePOV(ctx, lt, dur, w, api) {
  const msgs = w.chat || [], typed = w.typing || '', acc = api.accent || '#5b8cff', SK = api.skin || '#fdf3e1', O = api.outline || OUT;
  const PX = 220, PY = 330, PW = 640, PH = 1100, FS = 58, oy = (1 - ease(lt / 0.45)) * 900;   // le telephone monte dans le cadre
  ctx.save(); ctx.translate(0, oy);
  ctx.fillStyle = '#101016'; ctx.strokeStyle = O; ctx.lineWidth = 10; ctx.beginPath(); ctx.roundRect(PX - 22, PY - 22, PW + 44, PH + 44, 70); ctx.fill(); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.roundRect(PX, PY, PW, PH, 52); ctx.clip();
  ctx.fillStyle = '#ffffff'; ctx.fillRect(PX, PY, PW, PH);
  const who = ((msgs.find((m) => !/^(me|seen|typing)\s*:?/i.test(m) && !KIND.test(m)) || 'Chat:').split(':')[0].trim()) || 'Chat';
  ctx.fillStyle = '#f4f4f7'; ctx.fillRect(PX, PY, PW, 150); ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(PX + 80, PY + 92, 36, 0, PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '800 40px "Segoe UI", Arial'; ctx.textAlign = 'center'; ctx.fillText(who.slice(0, 1).toUpperCase(), PX + 80, PY + 106);
  ctx.fillStyle = '#15151c'; ctx.textAlign = 'left'; ctx.font = '800 46px "Segoe UI", Arial'; ctx.fillText(who, PX + 135, PY + 108);
  // messages qui arrivent un par un, puis clavier, texte tape lettre par lettre, envoi
  const kbAt = 0.5 + msgs.length * 0.95, sentAt = kbAt + 0.5 + typed.length / 16;
  const kb = typed ? ease((lt - kbAt) / 0.35) * (1 - ease((lt - sentAt - 0.3) / 0.35)) : 0, KBH = 430;
  const nIn = msgs.filter((_, j) => lt > 0.5 + j * 0.95).length;
  const shown = msgs.slice(0, nIn).map((m, i) => ({ raw: m, born: 0.5 + i * 0.95 }));
  if (typed && lt > sentAt) shown.push({ raw: 'me: ' + typed, born: sentAt });
  const hs = shown.map((m) => { ctx.save(); ctx.globalAlpha = 0; const hgt = msgBlock(ctx, PX + 26, 0, PW - 52, m.raw, acc, FS); ctx.restore(); return hgt; });
  const total = hs.reduce((a2, b2) => a2 + b2 + 22, 0), room = PH - 180 - 110 - kb * KBH;
  let y = Math.min(PY + 180, PY + 180 + room - total);
  shown.forEach((m, i) => { const pop = ease((lt - m.born) / 0.25); ctx.save(); ctx.globalAlpha = pop; ctx.translate(0, (1 - pop) * 30); msgBlock(ctx, PX + 26, y, PW - 52, m.raw, acc, FS, lt - m.born); ctx.restore(); y += hs[i] + 22; });
  const by = PY + PH - 110 - kb * KBH; ctx.fillStyle = '#f4f4f7'; ctx.fillRect(PX, by, PW, 110 + kb * KBH);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#d0d0d8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(PX + 22, by + 22, PW - 130, 66, 33); ctx.fill(); ctx.stroke();
  const nType = typed && lt > kbAt + 0.4 && lt < sentAt ? Math.min(typed.length, Math.floor((lt - kbAt - 0.4) * 16)) : 0;
  ctx.fillStyle = '#15151c'; ctx.font = '500 30px "Segoe UI", Arial'; ctx.textAlign = 'left'; ctx.fillText(typed.slice(Math.max(0, nType - 22), nType) + (nType && floor(lt * 2) % 2 ? '|' : ''), PX + 46, by + 66);
  ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(PX + PW - 58, by + 55, 34, 0, PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(PX + PW - 72, by + 40); ctx.lineTo(PX + PW - 40, by + 55); ctx.lineTo(PX + PW - 72, by + 70); ctx.closePath(); ctx.fill();
  if (kb > 0.01) {
    const ky = by + 110, rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'], kw = (PW - 40) / 10, hit = nType > 0 ? typed[nType - 1].toUpperCase() : '';
    ctx.fillStyle = '#d5d7de'; ctx.fillRect(PX, ky, PW, KBH);
    rows.forEach((r, ri) => [...r].forEach((ch, ci) => { const x = PX + 20 + ci * kw + ri * kw * 0.5, yy = ky + 24 + ri * 100; ctx.fillStyle = ch === hit ? acc : '#fff'; ctx.beginPath(); ctx.roundRect(x + 3, yy, kw - 6, 82, 10); ctx.fill(); ctx.fillStyle = ch === hit ? '#fff' : '#15151c'; ctx.font = '600 32px "Segoe UI", Arial'; ctx.textAlign = 'center'; ctx.fillText(ch, x + kw / 2, yy + 54); }));
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(PX + 120, ky + 330, PW - 240, 70, 10); ctx.fill(); ctx.textAlign = 'left';
  }
  ctx.restore();
  // deux bras du stickman qui tiennent le telephone : manches de sa couleur, mains rondes, pouces qui tapent
  const typing = nType > 0, tap = typing ? abs(sin(lt * 18)) : 0, BODY = api.body || acc;
  for (const sd of [-1, 1]) {
    const hx = sd < 0 ? PX - 4 : PX + PW + 4, hy = PY + PH - 70, mine = typing && (sd < 0) === (floor(lt * 9) % 2 === 0);
    const tube = (pts, wd, col) => { line(ctx, pts, O, wd + 18); line(ctx, pts, col, wd); };
    tube([[hx + sd * 40, hy + 60], [hx + sd * 210, hy + 520], [hx + sd * 260, H + 120]], 150, BODY);   // manche
    ctx.save(); ctx.globalAlpha = 0.3; line(ctx, [[hx + sd * 10, hy + 80], [hx + sd * 170, hy + 520]], '#ffffff', 26); ctx.restore();   // reflet de la manche
    circ(ctx, hx + sd * 10, hy + 40, 78, SK, 10);   // main ronde qui serre le bord
    const tx = hx - sd * (58 + (mine ? 34 * tap : 0)), ty = hy - 60 - (mine ? 24 * tap : 0);
    circ(ctx, tx, ty, 36, SK, 9);   // pouce sur l'ecran
  }
  ctx.restore();
}
