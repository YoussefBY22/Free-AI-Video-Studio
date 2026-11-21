// Sous-titres et incrustations (HTML par-dessus la scene), partages par les styles qui ne sont pas en blocs 3D.
const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function createHud(sb) {
  const chunks = [];
  for (const l of [...sb.lines, ...(sb.captions || [])]) {   // repliques, puis sous-titres libres de l'editeur
    let cur = [];
    const flush = () => { if (cur.length) { chunks.push({ words: cur, s: cur[0].s, e: cur[cur.length - 1].e, free: !l.speaker }); cur = []; } };
    for (const w of l.words || []) {
      if (!w.w) continue;
      const len = cur.reduce((n, x) => n + x.w.length + 1, 0);
      if (cur.length >= 3 || len + w.w.length > 16) flush();
      cur.push(w);
      if (/[.!?,;:]$/.test(w.w)) flush();
    }
    flush();
  }
  chunks.sort((a, b) => a.s - b.s);
  for (const kind of [false, true]) {   // chaque sorte (voix, texte libre) tient jusqu'au groupe suivant de la meme sorte
    const g = chunks.filter((c) => c.free === kind);
    for (let i = 0; i < g.length; i++) g[i].hold = Math.min(g[i].e + 0.35, g[i + 1] ? g[i + 1].s : Infinity);
  }

  const capEl = $('caption'), ovEl = $('overlays');
  let ovShot = -1, capChunk = null, nodes = [];
  const fmt = (v) => Math.round(v).toLocaleString('en-US');

  function build(shot) {
    ovEl.innerHTML = ''; nodes = [];
    for (const o of shot.overlays || []) {
      const el = document.createElement('div');
      el.className = 'ov ov-' + o.type;
      if (o.type === 'badge' || o.type === 'title') el.textContent = o.text;
      else if (o.type === 'notif') { el.innerHTML = '<div class="ic"></div><div><b>Notification</b><span></span></div>'; el.querySelector('span').textContent = o.text; }
      else if (o.type === 'counter') el.innerHTML = '<span></span>';
      else if (o.type === 'chart') {
        const r = rng(shot.overlays.indexOf(o) * 31 + 11); let y = 82; const pts = [];
        for (let i = 0; i <= 14; i++) { y -= 2 + r() * 7 - (i % 4 === 2 ? 6 : 0); pts.push(`${6 + i * 6.3},${clamp(y, 8, 90)}`); }
        el.innerHTML = `<div class="lb"></div><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts.join(' ')}" pathLength="100" /></svg>`;
        el.querySelector('.lb').textContent = o.text || 'Growth';
      } else if (o.type === 'checklist') {
        for (const it of o.items) { const row = document.createElement('div'); row.className = 'row'; row.innerHTML = '<i></i><span></span>'; row.querySelector('span').textContent = it; el.appendChild(row); }
      }
      ovEl.appendChild(el); nodes.push({ o, el });
    }
  }

  function update(t, shot) {
    const idx = sb.shots.indexOf(shot);
    if (idx !== ovShot) { ovShot = idx; build(shot); }
    const lt = t - shot.start, dur = shot.end - shot.start;
    nodes.forEach(({ o, el }, i) => {
      const a = ease((lt - 0.12 - i * 0.12) / 0.28);
      el.style.opacity = a;
      el.style.transform = `translateY(${(1 - a) * -3}rem) scale(${0.9 + 0.1 * a})`;
      if (o.type === 'counter') {
        const k = clamp((lt - 0.35) / Math.max(0.8, Math.min(2.6, dur - 0.9)));
        el.firstChild.textContent = `${o.prefix || ''}${fmt(lerp(o.from, o.to, 1 - Math.pow(1 - k, 3)))}${o.suffix ? ' ' + o.suffix : ''}`;
      } else if (o.type === 'chart') {
        el.querySelector('polyline').style.strokeDashoffset = 100 - 100 * ease((lt - 0.4) / Math.max(1, Math.min(2.2, dur - 0.6)));
      } else if (o.type === 'checklist') {
        const step = Math.max(0.5, (dur - 0.6) / (o.items.length + 0.5));
        [...el.children].forEach((row, j) => row.classList.toggle('on', o.times && o.times[j] != null ? t >= o.times[j] : lt > 0.5 + step * j));
      }
    });
    const on = (c) => t >= c.s - 0.02 && t < c.hold;
    const ch = chunks.find((c) => c.free && on(c)) || chunks.find(on);   // un texte libre passe devant le sous-titre de la voix
    if (ch !== capChunk) {
      capChunk = ch; capEl.innerHTML = '';
      if (ch) for (const w of ch.words) { const s = document.createElement('span'); s.textContent = w.w; capEl.appendChild(s); capEl.appendChild(document.createTextNode(' ')); }
    }
    if (ch) {
      [...capEl.querySelectorAll('span')].forEach((s, i) => s.classList.toggle('on', t >= ch.words[i].s - 0.02));
      capEl.style.transform = `translateX(-50%) scale(${1 + 0.14 * (1 - ease((t - ch.s) / 0.12))})`;
    }
  }
  return { update };
}
