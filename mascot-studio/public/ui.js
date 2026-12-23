// Composants communs à toutes les pages (refonte du 23/12/2026, méthode de la Trésorerie) :
// icônes au trait, bulle d'aide « ? » au clic, menu « ⋯ », formats de nombres, cartes de chiffres et graphiques SVG.
// Aucune librairie, aucun token : tout est dessiné dans le navigateur.
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- icônes : un seul jeu, trait 1,75, couleur du texte ----------
  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v11.5h13V9"/>',
    film: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M7.5 3v18M16.5 3v18M3 8h4.5M3 16h4.5M16.5 8H21M16.5 16H21M3 12h18"/>',
    scissors: '<circle cx="6" cy="6" r="2.8"/><circle cx="6" cy="18" r="2.8"/><path d="M20 4 8.2 15.8M14.4 14.4 20 20M8.2 8.2 11.5 11.5"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.7-1 1.2-1.9l-.4-.8c-.5-1 .2-2.3 1.4-2.3H17a4 4 0 0 0 4-4c0-5-4-9-9-9z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="15" cy="7.8" r="1"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    tv: '<rect x="3" y="6.5" width="18" height="13" rx="2"/><path d="m8 2.5 4 4 4-4"/>',
    send: '<path d="M20.5 3.5 10 14"/><path d="m20.5 3.5-6.5 17-4-6.5-6.5-4z"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    merge: '<rect x="3" y="7" width="7" height="10" rx="1.5"/><rect x="14" y="7" width="7" height="10" rx="1.5"/><path d="M10 12h4"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 1h14v-3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.5"/><path d="M12 17h.01"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    more: '<circle cx="5.5" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    play: '<path d="M7.5 4.5v15l12-7.5z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    copy: '<rect x="9" y="9" width="11.5" height="11.5" rx="2"/><path d="M5.5 15H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h8.5A1.5 1.5 0 0 1 15 5v.5"/>',
    folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>',
    external: '<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
    trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.9 12.5a1.5 1.5 0 0 0 1.5 1.5h6.2a1.5 1.5 0 0 0 1.5-1.5L17.5 7"/>',
    left: '<path d="m14.5 18-6-6 6-6"/>',
    right: '<path d="m9.5 18 6-6-6-6"/>',
    down: '<path d="m6 9.5 6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    alert: '<path d="M10.3 4 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    edit: '<path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    up: '<path d="M7 17 17 7M8.5 7H17v8.5"/>',
    dn: '<path d="M7 7l10 10M17 8.5V17H8.5"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
    heartf: '<path fill="currentColor" d="M12 20s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
    volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 7.6-1.7"/>',
    music: '<path d="M9 18V5.5l11-2v12.5"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
    spark: '<path d="M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M5.6 5.6l2.5 2.5M15.9 15.9l2.5 2.5M5.6 18.4l2.5-2.5M15.9 8.1l2.5-2.5"/>',
    cut: '<path d="M6 3v18M18 3v18M6 12h12"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
    list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r=".9"/><circle cx="4.8" cy="12" r=".9"/><circle cx="4.8" cy="17.5" r=".9"/>',
    drag: '<circle cx="9" cy="6" r="1" fill="currentColor"/><circle cx="15" cy="6" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="18" r="1" fill="currentColor"/><circle cx="15" cy="18" r="1" fill="currentColor"/>',
    hd: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9v6M11 9v6M7 12h4M14.5 9v6h1.5a3 3 0 0 0 0-6z"/>',
    disk: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 6a8.6 8.6 0 0 1 1.4-.1c6 0 9.5 6.1 9.5 6.1a16 16 0 0 1-2.6 3.3M6.5 7.1C4 8.7 2.5 12 2.5 12s3.5 6.5 9.5 6.5c1.6 0 3-.4 4.2-1"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.8-4M4 4v4h4M4 13a8 8 0 0 0 14.8 4M20 20v-4h-4"/>',
    bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  };
  const icon = (name, size = 16, cls = '') => `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

  // ---------- nombres et dates (français, jamais coupés) ----------
  const k = (n) => {
    if (n == null || Number.isNaN(n)) return '—';
    const a = Math.abs(n);
    if (a >= 1e6) return (n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: a >= 1e7 ? 0 : 1 }) + ' M';
    if (a >= 1e3) return (n / 1e3).toLocaleString('fr-FR', { maximumFractionDigits: a >= 1e4 ? 0 : 1 }) + ' k';
    return n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  };
  const pct = (n, d = 0) => (n == null ? '—' : n.toLocaleString('fr-FR', { maximumFractionDigits: d }) + ' %');
  const signed = (n, d = 0) => (n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('fr-FR', { maximumFractionDigits: d }));
  const size = (n) => (n >= 1e9 ? (n / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Go' : Math.round(n / 1e6).toLocaleString('fr-FR') + ' Mo');
  const dshort = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '');
  const dlong = (t) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const hm = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  // ---------- bulle « ? » : survol (souris), clic ou toucher ; Échap ou clic ailleurs ferme ----------
  const aide = (text, size = 14) => `<button type="button" class="aide" data-aide="${esc(text)}" aria-label="Aide : ${esc(text)}">${icon('help', size)}</button>`;
  let bubble = null, pinned = false, owner = null;
  function openAide(btn) {
    if (!bubble) { bubble = document.createElement('div'); bubble.className = 'aide-bulle'; bubble.setAttribute('role', 'tooltip'); document.body.appendChild(bubble); }
    owner = btn;
    bubble.innerHTML = btn.dataset.aideHtml ? btn.dataset.aideHtml : esc(btn.dataset.aide);
    bubble.hidden = false;
    const r = btn.getBoundingClientRect(), w = Math.min(300, innerWidth - 16);
    bubble.style.maxWidth = w + 'px';
    const bw = Math.min(w, bubble.offsetWidth || w), below = r.bottom + 140 < innerHeight;
    bubble.style.left = Math.min(Math.max(8, r.left + r.width / 2 - bw / 2), innerWidth - bw - 8) + 'px';
    bubble.style.top = (below ? r.bottom + 6 : r.top - 6) + 'px';
    bubble.style.transform = below ? '' : 'translateY(-100%)';
  }
  function closeAide() { if (bubble) bubble.hidden = true; pinned = false; owner = null; }
  document.addEventListener('pointerover', (e) => { const b = e.target.closest?.('.aide'); if (b && e.pointerType === 'mouse' && !pinned) openAide(b); });
  document.addEventListener('pointerout', (e) => { const b = e.target.closest?.('.aide'); if (b && e.pointerType === 'mouse' && !pinned && !b.contains(e.relatedTarget)) closeAide(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.aide');
    if (b) { e.preventDefault(); e.stopPropagation(); if (pinned && owner === b) closeAide(); else { openAide(b); pinned = true; } return; }
    if (bubble && !bubble.hidden && !e.target.closest('.aide-bulle')) closeAide();
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeAide(); closeMenus(); } });
  addEventListener('scroll', () => { if (!pinned) closeAide(); }, true);

  // ---------- menu « ⋯ » : <div class="menu"><button data-menu>…</button><div class="menu-list" hidden>…</div></div> ----------
  const more = (items, label = 'Plus d\'actions') => `<div class="menu"><button type="button" class="ibtn" data-menu aria-label="${esc(label)}" title="${esc(label)}">${icon('more', 18)}</button><div class="menu-list" hidden>${items.filter(Boolean).join('')}</div></div>`;
  const mi = (attrs, ic, label, cls = '') => `<button type="button" class="mi ${cls}" ${attrs}>${ic ? icon(ic, 15) : ''}<span>${esc(label)}</span></button>`;
  function closeMenus(except) { document.querySelectorAll('.menu-list:not([hidden])').forEach((l) => { if (l !== except) l.hidden = true; }); }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-menu]');
    if (t) {
      const list = t.parentElement.querySelector('.menu-list'); closeMenus(list); list.hidden = !list.hidden;
      if (!list.hidden) { const r = t.getBoundingClientRect(); list.style.top = ''; list.classList.toggle('up', r.bottom + list.offsetHeight + 12 > innerHeight); list.classList.toggle('left', r.right - list.offsetWidth < 8); }
      return;
    }
    if (!e.target.closest('.menu-list')) closeMenus(); else if (e.target.closest('.mi')) setTimeout(() => closeMenus(), 0);
  });

  // ---------- petit message en bas de l'écran ----------
  function toast(msg, kind = '') {
    let box = document.querySelector('.toasts'); if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; box.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 250); }, kind === 'err' ? 6000 : 2600);
  }
  async function copy(text, btn) {
    try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch {} t.remove(); }
    toast('Copié');
    if (btn) { btn.classList.add('done'); setTimeout(() => btn.classList.remove('done'), 1200); }
  }

  // ---------- carte de chiffre clé ----------
  // variation : { valeur: '+12 %', sens: 'positif'|'negatif'|'neutre', libelle: 'vs 30 j avant' }
  function stat({ label, value, unit = '', hint = '', variation = null, main = false, alert = false, ic = '', help = '', href = '' }) {
    const v = variation ? `<span class="var ${variation.sens}">${variation.sens === 'positif' ? icon('up', 12) : variation.sens === 'negatif' ? icon('dn', 12) : ''}${esc(variation.valeur)}</span>` : '';
    const foot = v || hint ? `<div class="stat-f">${v}<span>${esc(variation?.libelle || hint)}</span></div>` : '';
    const tag = href ? 'a' : 'div';
    return `<${tag} class="stat${main ? ' main' : ''}${alert ? ' alert' : ''}"${href ? ` href="${href}"` : ''}><div class="stat-t"><span class="stat-l" title="${esc(label)}">${esc(label)}</span>${help ? aide(help, 13) : ''}${ic ? `<span class="stat-i">${icon(ic, 16)}</span>` : ''}</div><div class="stat-v">${esc(value)}${unit ? `<small>${esc(unit)}</small>` : ''}</div>${foot}</${tag}>`;
  }
  // variation en % entre deux totaux (null si pas de base)
  function variation(now, before, libelle, inverse = false) {
    if (!before) return now ? { valeur: 'nouveau', sens: 'neutre', libelle } : null;
    const p = Math.round(((now - before) / before) * 100);
    const sens = p === 0 ? 'neutre' : (p > 0) !== inverse ? 'positif' : 'negatif';
    return { valeur: signed(p) + ' %', sens, libelle };
  }

  // ---------- graduations « rondes » ----------
  function ticks(min, max, n = 4) {
    if (max === min) max = min + 1;
    const raw = (max - min) / n, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) || raw;
    const out = []; for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step + step / 2; v += step) out.push(+v.toFixed(6));
    return out;
  }

  // ---------- courbe d'évolution avec dégradé (redessinée à chaque changement de largeur) ----------
  // pts : [{ t: horodatage ou libellé, v: nombre, label: texte de l'axe }], opt : { h, fmt, color, onPick(i), name }
  let gid = 0;
  function area(el, pts, opt = {}) {
    const H = opt.h || 220, fmt = opt.fmt || k, color = opt.color || 'var(--accent)', id = 'g' + ++gid;
    el.classList.add('chart-area'); el.style.height = H + 'px';
    let hover = null;
    function draw() {
      const W = el.clientWidth; if (!W) return;
      if (!pts.length) { el.innerHTML = `<div class="chart-empty">${esc(opt.empty || 'Aucune donnée')}</div>`; return; }
      const m = { t: 12, b: 26, l: 44, r: 12 }, l = W - m.l - m.r, h = H - m.t - m.b;
      const vals = pts.map((p) => p.v), g = ticks(Math.min(0, ...vals), Math.max(...vals, 1)), y0 = g[0], y1 = g[g.length - 1];
      const x = (i) => m.l + (pts.length === 1 ? l / 2 : (i / (pts.length - 1)) * l), y = (v) => m.t + h - ((v - y0) / (y1 - y0 || 1)) * h;
      const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
      const fill = `${line}L${x(pts.length - 1).toFixed(1)},${m.t + h}L${x(0).toFixed(1)},${m.t + h}Z`;
      const every = Math.max(1, Math.ceil((pts.length * 56) / l));
      const xl = pts.map((p, i) => (i % every === 0 || i === pts.length - 1) && !(i !== pts.length - 1 && pts.length - 1 - i < every) ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}">${esc(p.label)}</text>` : '').join('');
      const a = hover == null ? null : hover;
      el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(opt.name || 'Évolution')}">
        <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity=".3"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
        ${g.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${m.l - 8}" y="${y(v)}" text-anchor="end" dominant-baseline="middle">${esc(fmt(v))}</text>`).join('')}
        <path d="${fill}" fill="url(#${id})"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        ${pts.length <= 45 ? pts.map((p, i) => (p.v ? `<circle cx="${x(i)}" cy="${y(p.v)}" r="2.5" fill="${color}"/>` : '')).join('') : ''}
        ${a != null ? `<line x1="${x(a)}" x2="${x(a)}" y1="${m.t}" y2="${m.t + h}" class="cross"/><circle cx="${x(a)}" cy="${y(pts[a].v)}" r="4.5" fill="${color}" stroke="var(--panel)" stroke-width="2"/>` : ''}
        ${xl}<rect x="${m.l}" y="0" width="${l}" height="${H}" fill="transparent" class="hit"${opt.onPick ? ' style="cursor:pointer"' : ''}/></svg>
        ${a != null ? `<div class="chart-tip" style="left:${Math.min(Math.max(x(a), 70), W - 70)}px"><span>${esc(pts[a].tip || pts[a].label)}</span><b>${esc(fmt(pts[a].v))}${opt.unit ? ' ' + esc(opt.unit) : ''}</b></div>` : ''}`;
      const hit = el.querySelector('.hit');
      const at = (e) => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX - r.left - m.l) / l) * (pts.length - 1)))); };
      hit.onpointermove = (e) => { const i = at(e); if (i !== hover) { hover = i; draw(); } };
      hit.onpointerleave = () => { hover = null; draw(); };
      if (opt.onPick) hit.onclick = (e) => opt.onPick(at(e));
    }
    if (el._ro) el._ro.disconnect();
    el._ro = new ResizeObserver(() => draw()); el._ro.observe(el);
    draw();
  }

  // ---------- répartition : barre empilée puis liste (nuances d'une seule couleur, la plus grosse part en premier) ----------
  function repartition(data, opt = {}) {
    const fmt = opt.fmt || k, color = opt.color || 'var(--accent)', max = opt.max || 6;
    const sorted = data.filter((d) => d.v > 0).sort((a, b) => (a.rest ? 1 : 0) - (b.rest ? 1 : 0) || b.v - a.v);
    if (!sorted.length) return `<div class="chart-empty">${esc(opt.empty || 'Aucune donnée')}</div>`;
    const vis = sorted.slice(0, max), rest = sorted.slice(max).reduce((s, d) => s + d.v, 0);
    const parts = rest ? [...vis, { label: 'Autres', v: rest, rest: true }] : vis, tot = parts.reduce((s, d) => s + d.v, 0);
    const shade = (d, i) => d.color || (d.rest ? 'var(--faint)' : `color-mix(in oklab, ${color} ${Math.max(30, 100 - i * (70 / Math.max(1, parts.length - 1)))}%, var(--panel))`);
    return `<div class="rep"><div class="rep-bar" role="img" aria-label="Répartition">${parts.map((d, i) => `<span title="${esc(d.label)} : ${esc(fmt(d.v))}" style="width:${(d.v / tot) * 100}%;background:${shade(d, i)}"></span>`).join('')}</div>
      <ul class="rep-list">${parts.map((d, i) => `<li${d.href ? ` data-href="${esc(d.href)}"` : ''}><i style="background:${shade(d, i)}"></i><span class="rl" title="${esc(d.label)}">${esc(d.label)}</span><span class="rp">${Math.round((d.v / tot) * 100)} %</span><b>${esc(fmt(d.v))}</b></li>`).join('')}</ul></div>`;
  }

  // ---------- barres horizontales classées ----------
  function hbars(data, opt = {}) {
    const fmt = opt.fmt || k;
    if (!data.length) return `<div class="chart-empty">${esc(opt.empty || 'Aucune donnée')}</div>`;
    const m = Math.max(1, ...data.map((d) => d.v || 0));
    return `<ul class="hbars">${data.map((d) => `<li><div class="hb-t"><span title="${esc(d.label)}">${esc(d.label)}</span><b>${d.v == null ? '<span class="faint">—</span>' : esc(fmt(d.v))}</b></div><div class="hb-b"><i style="width:${((d.v || 0) / m) * 100}%;${d.color ? 'background:' + d.color : ''}"></i></div></li>`).join('')}</ul>`;
  }

  // ---------- barre d'avancement (seuil de monétisation, disque…) ----------
  const progress = (value, max, alert = false) => `<div class="prog${alert ? ' alert' : ''}"><i style="width:${Math.min(100, max ? (value / max) * 100 : 0)}%"></i></div>`;

  // ---------- en-tête de page : titre, « ? », faits courts, actions qui passent à la ligne ----------
  const pageHead = ({ title, help = '', meta = '', actions = '', back = null }) => `<div class="pagehead"><div class="ph-t">${back ? `<a class="ph-back" href="${esc(back.href)}">${icon('left', 14)}${esc(back.label)}</a>` : ''}<div class="ph-h"><h1>${esc(title)}</h1>${help ? aide(help) : ''}</div>${meta ? `<p class="ph-m">${meta}</p>` : ''}</div>${actions ? `<div class="ph-a">${actions}</div>` : ''}</div>`;

  window.UI = { esc, icon, aide, more, mi, toast, copy, stat, variation, area, repartition, hbars, progress, pageHead, ticks, k, pct, signed, size, dshort, dlong, hm, closeMenus };
})();
