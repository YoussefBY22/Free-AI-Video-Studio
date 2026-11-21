// Style "pixel" : jeu de role retro. Tout est dessine sur une petite image de 135 x 240 points, agrandie 8 fois sans lissage.
// La boite de dialogue du jeu sert de sous-titre : le texte s'y ecrit au rythme de la voix.
const LW = 135, LH = 240, VY = 20, VH = 130;   // image logique ; la vue du jeu commence a y = 20 et fait 130 de haut
const { sin, cos, abs, max, min, PI, floor, round } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const parts = (arg) => String(arg || '').split(';').map((s) => s.trim()).filter(Boolean);
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export const SCENES = ['title', 'road', 'town', 'battle', 'shop', 'chest', 'levelup', 'quest', 'map', 'castle', 'cave', 'win', 'gameover'];
const C = { sky: '#5c94fc', grass: '#38a838', grass2: '#2c8c2c', path: '#d8b060', water: '#3c6cd8', wood: '#8a5a2c', dark: '#1a1c2c', white: '#f4f4f4', gold: '#f8d038', red: '#d83a3a', stone: '#8b8fa3', stone2: '#5d6176', night: '#18142c', box: '#10122a', green: '#58d858', pink: '#f878a8' };

// ---------- lutins, ecrits en lettres : une lettre = une couleur ----------
const HERO = ['....hhhh....', '...hhhhhh...', '...hsssshh..', '...sesses...', '...ssssss...', '....ssss....', '..tttttttt..', '.stttttttts.', '.sttyyyytts.', '..tttttttt..', '..pppppppp..'];
const LEGS = [['..pp....pp..', '..bb....bb..'], ['...pp..pp...', '...bb..bb...'], ['..pp....pp..', '.bb......bb.']];
const SLIME = ['.....gggggg.....', '...gggggggggg...', '..gggggggggggg..', '.gggwwggggwwggg.', '.gggwkggggwkggg.', 'gggggggggggggggg', 'ggggggkkkkgggggg', 'gggggggggggggggg', '.gggggggggggggg.', '..dddddddddddd..'];
const COIN = ['.yyyy.', 'yyoyyy', 'yoyyyy', 'yoyyyy', 'yyoyyy', '.yyyy.'];
const HEART = ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'];
const PAL = { h: '#5a3a1a', s: '#f8c8a0', e: '#1a1c2c', t: '#3a6cd8', y: '#f8d038', p: '#2c3a6a', b: '#5a3a1a', g: '#58d858', d: '#2c8c2c', w: '#f4f4f4', k: '#1a1c2c', o: '#c88a10', r: '#d83a3a' };
function sprite(g, rows, x, y, pal = PAL, flip = false, scale = 1) {
  x = round(x); y = round(y);
  rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const ch = row[flip ? row.length - 1 - i : i]; if (ch !== '.') { g.fillStyle = pal[ch] || '#f0f'; g.fillRect(x + i * scale, y + j * scale, scale, scale); } } });
}
function hero(g, x, y, t, moving, pal, flip) { const f = moving ? floor(t * 8) % 2 ? 1 : 2 : 0; sprite(g, [...HERO, ...LEGS[f]], x, y - 13 + (moving && f === 1 ? -1 : 0), pal, flip); }
const R = (g, col, x, y, w, h) => { g.fillStyle = col; g.fillRect(round(x), round(y), round(w), round(h)); };
function tree(g, x, y) { R(g, C.wood, x + 4, y + 9, 3, 6); R(g, C.grass2, x + 1, y + 3, 9, 7); R(g, C.grass2, x + 3, y, 5, 4); R(g, '#48c048', x + 3, y + 3, 3, 3); }
function house(g, x, y, roof = C.red) { R(g, '#f0e0b0', x, y + 8, 22, 12); for (let i = 0; i < 5; i++) R(g, roof, x - 2 + i * 2, y + 6 - i * 2, 26 - i * 4, 2); R(g, C.wood, x + 9, y + 13, 5, 7); R(g, C.sky, x + 2, y + 11, 5, 4); R(g, C.sky, x + 16, y + 11, 5, 4); }
function grass(g, scroll = 0) { R(g, C.grass, 0, 0, LW, VH); const r = rng(11); for (let i = 0; i < 46; i++) { const x = ((r() * 190 - scroll) % 190 + 190) % 190 - 20, y = r() * VH; R(g, C.grass2, x, y, 2, 1); R(g, C.grass2, x + 1, y - 1, 1, 1); } }

export function createStage(canvas, sb) {
  const ctx = canvas.getContext('2d');
  const lo = document.createElement('canvas'); lo.width = LW; lo.height = LH; const g = lo.getContext('2d');
  let cw = 1080, ch = 1920;
  function resize(w, h) { cw = w; ch = h; canvas.width = w; canvas.height = h; }
  // police pixel 5 x 7, dessinee point par point (une colonne = un octet, de l'espace a Z)
  const FONT = '000000000000005F00000007000700147F147F14242A7F2A12231308646236495522500005030000001C2241000041221C0014083E081408083E080800503000000808080808006060000020100804023E5149453E00427F400042615149462141454B311814127F1027454545393C4A49493001710905033649494936064949291E003636000000563600000814224100141414141400412214080201510906324979413E7E1111117E7F494949363E414141227F4141221C7F494949417F090909013E4149497A7F0808087F00417F41002040413F017F081422417F404040407F020C027F7F0408107F3E4141413E7F090909063E4151215E7F09192946464949493101017F01013F4040403F1F2040201F3F4038403F631408146307087008076151494543';
  const clean = (str) => String(str).toUpperCase().replace(/[‘’]/g, "'").replace(/[^ -Z]/g, ' ');
  const scaleOf = (px) => (px >= 12 ? 2 : 1);
  function measure(str, px = 8) { return clean(str).length * 6 * scaleOf(px); }
  function text(str, x, y, col = C.white, px = 8, align = 'left', shadow = C.dark) {
    str = clean(str); const k = scaleOf(px), w = str.length * 6 * k, x0 = round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x), y0 = round(y) + 2;
    for (const [dx, dy, c] of shadow ? [[k, k, shadow], [0, 0, col]] : [[0, 0, col]]) {
      g.fillStyle = c;
      for (let n = 0; n < str.length; n++) { const o = (str.charCodeAt(n) - 32) * 10; for (let i = 0; i < 5; i++) { const bits = parseInt(FONT.substr(o + i * 2, 2), 16); for (let j = 0; j < 7; j++) if (bits & (1 << j)) g.fillRect(x0 + (n * 6 + i) * k + dx, y0 + j * k + dy, k, k); } }
    }
    return w;
  }
  function frame(x, y, w, h, fill = C.box) { R(g, C.white, x, y, w, h); R(g, C.dark, x + 1, y + 1, w - 2, h - 2); R(g, fill, x + 2, y + 2, w - 4, h - 4); }
  function bar(x, y, w, k, col) { R(g, C.dark, x, y, w, 4); R(g, col, x + 1, y + 1, round((w - 2) * clamp(k)), 2); }

  const S = {
    title(lt, dur, arg, t) {
      R(g, C.night, 0, 0, LW, VH); const r = rng(5); for (let i = 0; i < 40; i++) if ((floor(t * 2) + i) % 5) R(g, C.white, r() * LW, r() * 80, 1, 1);
      R(g, '#2a2450', 0, 92, LW, 38); for (let i = 0; i < 7; i++) R(g, '#3a3470', i * 22 - 4, 84 - (i % 3) * 6, 18, 20);
      const words = String(arg || sb.title || '').toUpperCase().split(/\s+/), lines = []; let cur = '';
      for (const w of words) { const tt = cur ? cur + ' ' + w : w; if (cur && measure(tt, 13) > 125) { lines.push(cur); cur = w; } else cur = tt; } if (cur) lines.push(cur);
      lines.slice(0, 4).forEach((l, i) => text(l, 67, 16 + i * 19 + round(2 * sin(t * 2 + i)), C.gold, 13, 'center', C.red));
      if (floor(t * 2) % 2) text('PRESS START', 67, 112, C.white, 8, 'center');
    },
    road(lt, dur, arg, t) { grass(g, t * 26); R(g, C.path, 0, 74, LW, 16); for (let i = 0; i < 6; i++) { const x = ((i * 34 - t * 26) % 204 + 204) % 204 - 20; tree(g, x, 30 + (i % 2) * 8); tree(g, x + 14, 100 + (i % 3) * 5); } hero(g, 60, 84, t, true); },
    town(lt, dur, arg, t) {
      grass(g); R(g, C.path, 0, 78, LW, 14); R(g, C.path, 58, 40, 14, 50); house(g, 12, 34); house(g, 96, 36, '#3a6cd8'); house(g, 54, 14, '#a85ad8'); tree(g, 2, 96); tree(g, 118, 100);
      const hx = 20 + 70 * clamp(lt / max(2, dur - 0.5)); hero(g, hx, 88, t, lt < dur - 0.5);
      hero(g, 100, 110 + round(sin(t * 2)), t, false, { ...PAL, t: '#d83a3a', h: '#f8d038' }, true);
    },
    castle(lt, dur, arg, t) {
      R(g, C.sky, 0, 0, LW, 70); grass(g); R(g, C.sky, 0, 0, LW, 60); R(g, C.stone, 30, 26, 75, 50); R(g, C.stone2, 30, 70, 75, 6);
      for (const x of [26, 96]) { R(g, C.stone, x, 12, 14, 64); for (let i = 0; i < 3; i++) R(g, C.stone, x - 1 + i * 6, 8, 4, 4); R(g, C.red, x + 7, 2 + (floor(t * 4) % 2), 6, 4); R(g, C.dark, x + 6, 0, 1, 10); }
      for (let i = 0; i < 9; i++) R(g, C.stone, 31 + i * 9, 22, 5, 4); R(g, C.dark, 60, 52, 15, 24); R(g, C.wood, 62, 54, 11, 22); R(g, C.path, 60, 76, 15, 54);
      hero(g, 61, 124 - 40 * clamp(lt / max(2, dur - 0.4)), t, lt < dur - 0.4);
    },
    cave(lt, dur, arg, t) {
      R(g, '#20182c', 0, 0, LW, VH); const r = rng(9); for (let i = 0; i < 26; i++) R(g, '#34284a', r() * LW, r() * VH, 4 + r() * 8, 3 + r() * 5);
      R(g, '#4a3a2a', 0, 96, LW, 34); for (const x of [18, 108]) { R(g, C.wood, x, 60, 2, 10); R(g, floor(t * 8) % 2 ? C.gold : '#f88038', x - 1, 55, 4, 5); }
      hero(g, 24 + 60 * clamp(lt / max(2, dur - 0.4)), 104, t, lt < dur - 0.4);
    },
    // combat : le monster porte le nom donne dans le script (DEBT, DOUBT...), sa barre de vie descend
    battle(lt, dur, arg, t) {
      for (let j = 0; j < VH; j += 4) R(g, j % 8 ? '#241c44' : '#2c2454', 0, j, LW, 4);
      const [name, move] = parts(arg), hit = floor(lt / 1.1), flash = lt % 1.1 < 0.12 && lt > 0.3, hp = clamp(1 - lt / max(1.5, dur - 0.3));
      R(g, '#3a3068', 70, 44, 50, 6); sprite(g, SLIME, 79 + (flash ? 2 : 0), 20 + round(3 * abs(sin(t * 3))), flash ? { ...PAL, g: C.white, d: C.white } : { ...PAL, g: '#b858d8', d: '#783898' }, false, 2);
      frame(4, 4, 62, 20); text((name || 'MONSTER').toUpperCase().slice(0, 11), 8, 5, C.white, 8); bar(8, 16, 54, hp, hp > 0.4 ? C.green : C.red);
      R(g, '#3a3068', 10, 100, 44, 6); sprite(g, [...HERO, ...LEGS[0]], 20 + (lt % 1.1 < 0.25 && lt > 0.3 ? 8 : 0), 62, PAL, false, 3);
      if (lt % 1.1 < 0.5 && lt > 0.3) text('-' + (12 + (hit * 7) % 20), 100, 14 - round((lt % 1.1) * 16), C.gold, 10, 'center');
      frame(56, 96, 75, 30); text('>' + (move || 'ATTACK').toUpperCase().slice(0, 10), 60, 98, C.gold, 8); text(' RUN', 60, 110, C.white, 8);
    },
    shop(lt, dur, arg, t) {
      R(g, '#6a4a2c', 0, 0, LW, VH); for (let j = 0; j < VH; j += 12) R(g, '#5a3a20', 0, j, LW, 1); R(g, C.wood, 0, 62, LW, 16); R(g, '#a8763c', 0, 62, LW, 3);
      hero(g, 60, 62, t, false, { ...PAL, t: '#38a838', h: '#8b8fa3' });
      const items = parts(arg).slice(0, 3);
      items.forEach((it, i) => { const [n, p] = it.split('='), x = 6 + i * 43, a = clamp((lt - 0.3 - i * 0.4) / 0.3); if (a <= 0) return; frame(x, 84, 40, 40); R(g, [C.red, C.sky, C.gold][i % 3], x + 15, 90, 10, 10); text((n || '').trim().toUpperCase().slice(0, 7), x + 20, 103, C.white, 7, 'center'); if (p) text(p.trim().slice(0, 7), x + 20, 112, C.gold, 7, 'center'); });
      text('SHOP', 67, 6, C.gold, 12, 'center');
    },
    chest(lt, dur, arg, t) {
      S.cave(0, 99, '', t); R(g, '#20182c', 0, 0, LW, 96); const open = lt > 0.8, r = rng(21);
      const cx = 52, cy = 78; R(g, '#8a5a2c', cx, cy, 30, 18); R(g, C.gold, cx, cy + 6, 30, 2); R(g, C.gold, cx + 13, cy + 4, 4, 7);
      if (!open) { R(g, '#a8763c', cx, cy - 8, 30, 9); R(g, C.gold, cx, cy - 2, 30, 2); }
      else { R(g, '#a8763c', cx - 1, cy - 20, 32, 6); R(g, C.gold, cx + 2, cy - 2, 26, 3); for (let i = 0; i < 12; i++) { const u = ((lt - 0.8) * 0.9 + r()) % 1, a = -PI / 2 + (r() - 0.5) * 2; sprite(g, COIN, cx + 12 + cos(a) * u * 60, cy - 6 + sin(a) * u * 70 + u * u * 50, PAL); } text(String(arg || '+100 GOLD').toUpperCase(), 67, 26 + round(2 * sin(t * 4)), C.gold, 12, 'center'); }
      hero(g, 20, 104, t, false);
    },
    levelup(lt, dur, arg, t) {
      R(g, '#1c2c5c', 0, 0, LW, VH); for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2 + t; R(g, i % 2 ? C.gold : '#f8f0a0', 67 + cos(a) * (30 + 8 * sin(t * 3)), 50 + sin(a) * (30 + 8 * sin(t * 3)), 2, 2); }
      sprite(g, [...HERO, ...LEGS[0]], 49, 28 - round(4 * abs(sin(t * 5))), PAL, false, 3);
      if (floor(t * 4) % 4) text('LEVEL UP!', 67, 4, C.gold, 13, 'center', C.red);
      parts(arg).slice(0, 3).forEach((s, i) => { if (lt > 0.6 + i * 0.5) text(s.toUpperCase().slice(0, 22), 67, 88 + i * 13, i % 2 ? C.green : C.white, 9, 'center'); });
    },
    quest(lt, dur, arg, t) {
      grass(g); tree(g, 8, 20); tree(g, 112, 26); tree(g, 20, 100); tree(g, 104, 104); const k = clamp(lt / 0.35), hh = round(70 * k);
      R(g, '#e8d8a0', 14, 65 - hh / 2, 107, hh); R(g, C.wood, 10, 65 - hh / 2 - 4, 115, 5); R(g, C.wood, 10, 65 + hh / 2 - 1, 115, 5);
      if (k >= 1) { text('NEW QUEST', 67, 36, C.red, 10, 'center', null); const words = String(arg || '').toUpperCase().split(/\s+/), lines = []; let cur = ''; for (const w of words) { const tt = cur ? cur + ' ' + w : w; if (cur && measure(tt, 8) > 98) { lines.push(cur); cur = w; } else cur = tt; } if (cur) lines.push(cur); lines.slice(0, 4).forEach((l, i) => text(l, 67, 52 + i * 10, C.dark, 8, 'center', null)); }
    },
    map(lt, dur, arg, t) {
      R(g, C.water, 0, 0, LW, VH); for (let i = 0; i < 12; i++) R(g, '#5c8cf0', (i * 37 + floor(t * 3) * 2) % LW, 8 + (i * 23) % VH, 4, 1);
      for (const [x, y, w, h] of [[8, 14, 60, 44], [58, 40, 66, 50], [18, 76, 56, 44]]) { R(g, C.path, x - 1, y - 1, w + 2, h + 2); R(g, C.grass, x, y, w, h); }
      tree(g, 14, 20); tree(g, 100, 46); tree(g, 26, 96); R(g, C.stone, 44, 24, 10, 10); R(g, C.stone2, 46, 20, 6, 4);
      const P = [[24, 104], [50, 62], [86, 70], [104, 50]], names = parts(arg).slice(0, 4), n = max(1, names.length), go = clamp((lt - 0.4) / max(1, dur - 1.2)) * (n - 1);
      for (let i = 0; i < n - 1; i++) for (let u = 0; u <= 1; u += 0.12) if (i + u <= go) R(g, C.white, P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u, 2, 2);
      names.forEach((nm, i) => { R(g, i <= go + 0.05 ? C.red : C.dark, P[i][0] - 2, P[i][1] - 2, 5, 5); if (i <= go + 0.05) text(nm.toUpperCase().slice(0, 10), P[i][0], P[i][1] - 13, C.white, 7, 'center'); });
      const i = min(n - 2, floor(go)), u = n > 1 ? go - i : 0, hx = n > 1 ? P[i][0] + (P[i + 1][0] - P[i][0]) * u : P[0][0], hy = n > 1 ? P[i][1] + (P[i + 1][1] - P[i][1]) * u : P[0][1];
      hero(g, hx - 6, hy + 2, t, go < n - 1);
    },
    win(lt, dur, arg, t) {
      R(g, C.sky, 0, 0, LW, VH); R(g, C.grass, 0, 96, LW, 34); const r = rng(77); for (let i = 0; i < 26; i++) { const u = (t * 0.4 + r()) % 1; R(g, [C.red, C.gold, C.green, C.pink, C.white][i % 5], r() * LW, u * 110, 2, 2); }
      sprite(g, [...HERO, ...LEGS[0]], 49, 54 - round(8 * abs(sin(t * 5))), PAL, false, 3); sprite(g, COIN, 64, 34 - round(8 * abs(sin(t * 5))), PAL, false, 1);
      { const w = String(arg || 'YOU WIN!').slice(0, 20); text(w, 67, 8 + round(2 * sin(t * 4)), C.gold, w.length <= 11 ? 13 : 8, 'center', C.red); }
    },
    gameover(lt, dur, arg, t) { R(g, '#0c0c14', 0, 0, LW, VH); text('GAME OVER', 67, 38, C.red, 14, 'center'); if (arg && lt > 0.8) text(String(arg).toUpperCase().slice(0, 22), 67, 66, C.white, 8, 'center'); if (floor(t * 2) % 2 && lt > 1.4) text('TRY AGAIN?', 67, 96, C.gold, 9, 'center'); },
  };

  function renderAt(t) {
    t = clamp(t, 0, sb.duration);
    const si = sb.shots.findIndex((s) => t < s.end), idx = si === -1 ? sb.shots.length - 1 : si, shot = sb.shots[idx];
    const lt = t - shot.start, dur = shot.end - shot.start, tq = floor(t * 15) / 15;   // le jeu avance par a-coups, comme une vieille console
    R(g, C.dark, 0, 0, LW, LH);
    g.save(); g.beginPath(); g.rect(0, VY, LW, VH); g.clip(); g.translate(0, VY);
    (S[shot.scene] || S.road)(lt, dur, shot.scene ? shot.sceneArg || '' : sb.title || '', tq, idx);
    g.restore();
    R(g, C.white, 0, VY - 1, LW, 1); R(g, C.white, 0, VY + VH, LW, 1);
    // bandeau du haut : vies, niveau, or (l'or monte a chaque plan)
    for (let i = 0; i < 3; i++) sprite(g, HEART, 4 + i * 9, 7, PAL);
    text('LV ' + (1 + floor(idx / 2)), 67, 4, C.white, 8, 'center'); sprite(g, COIN, 96, 7, PAL); text(String(120 + idx * 85).padStart(4, '0'), 104, 4, C.gold, 8);
    // boite de dialogue : le texte de la replique en cours, ecrit au rythme de la voix
    const mine = sb.lines.filter((l) => l.shot === idx), line = mine.filter((l) => t >= l.start - 0.05).pop() || mine[0];
    frame(3, VY + VH + 6, LW - 6, 62);
    if (line) {
      const words = (line.words || []).filter((w) => w.w), shown = words.filter((w) => t >= w.s - 0.02).length;
      const pages = [[]]; let rows = [''];
      for (const w of words) { const cur = rows[rows.length - 1], tt = cur ? cur + ' ' + w.w : w.w; if (cur && measure(tt.toUpperCase(), 8) > LW - 16) { if (rows.length === 4) { pages.push([]); rows = ['']; } else rows.push(''); } rows[rows.length - 1] = (rows[rows.length - 1] ? rows[rows.length - 1] + ' ' : '') + w.w; pages[pages.length - 1] = rows.map((x) => x); }
      let count = 0, page = 0; for (let p = 0; p < pages.length; p++) { const n = pages[p].join(' ').split(/\s+/).filter(Boolean).length; if (shown > count + n && p < pages.length - 1) { count += n; page = p + 1; } else { page = p; break; } }
      let left = shown - count;
      text(line.speaker === 'NARRATOR' ? 'GUIDE' : line.speaker.slice(0, 10), 8, VY + VH + 8, C.gold, 8);
      pages[page].forEach((row, i) => { const ws = row.split(/\s+/).filter(Boolean), vis = ws.slice(0, max(0, left)).join(' '); left -= ws.length; if (vis) text(vis.toUpperCase(), 8, VY + VH + 19 + i * 10, C.white, 8); });
      if (floor(t * 3) % 2) R(g, C.gold, LW - 12, VY + VH + 60, 4, 3);
    }
    // bas de l'ecran : la croix et les boutons d'une console
    const by = 226; R(g, '#2c2f48', 14, by - 6, 6, 18); R(g, '#2c2f48', 8, by, 18, 6); for (const [x, c] of [[104, C.red], [118, C.sky]]) { R(g, c, x, by, 8, 8); R(g, C.dark, x + 1, by + 6, 6, 1); }
    text('SELECT START', 62, by - 1, '#4a4e70', 7, 'center', null);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = C.dark; ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = false;
    const k = ch / LH, w = LW * k; ctx.drawImage(lo, (cw - w) / 2, 0, w, ch);
    ctx.fillStyle = 'rgba(0,0,0,.14)'; for (let y = 0; y < ch; y += max(2, round(k / 2)) * 2) ctx.fillRect(0, y, cw, max(1, round(k / 4)));   // lignes d'ecran cathodique
  }
  return { renderAt, resize };
}
