// Liste deroulante avec recherche, commune a toutes les pages (remplace les rangees de pastilles).
// makeCombo(input, { items: [[valeur, libelle, compteur?]], value, onChange, placeholder })
// Renvoie { set(items), value() }. Le champ affiche le libelle choisi ; taper filtre la liste ; Entree choisit, Echap ferme.
window.makeCombo = function makeCombo(input, opt) {
  const wrap = document.createElement('div'); wrap.className = 'combo';
  input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
  const list = document.createElement('div'); list.className = 'list'; list.hidden = true; wrap.appendChild(list);
  let items = opt.items || [], cur = opt.value ?? '', act = 0, shown = [];
  input.autocomplete = 'off'; if (opt.placeholder) input.placeholder = opt.placeholder;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const label = () => (items.find((i) => i[0] === cur) || [, ''])[1];
  function draw(filter) {
    const q = norm(filter || '');
    shown = items.filter((i) => !q || norm(i[1]).includes(q));
    act = Math.max(0, Math.min(act, shown.length - 1));
    list.innerHTML = shown.map((i, k) => `<div data-k="${k}" class="${k === act ? 'act' : ''}">${esc(i[1])}${i[2] != null ? `<span>${i[2]}</span>` : ''}</div>`).join('') || '<div style="cursor:default;color:var(--mute)">Aucun résultat</div>';
  }
  function open() { act = Math.max(0, items.findIndex((i) => i[0] === cur)); input.value = ''; input.placeholder = label() || opt.placeholder || ''; draw(''); list.hidden = false; list.querySelector('.act')?.scrollIntoView({ block: 'nearest' }); }
  function close() { list.hidden = true; input.value = label(); input.placeholder = opt.placeholder || ''; }
  function pick(i) { if (!i) return; cur = i[0]; close(); input.blur(); opt.onChange && opt.onChange(cur); }
  input.addEventListener('focus', open);
  input.addEventListener('click', () => { if (list.hidden) open(); });
  input.addEventListener('input', () => { act = 0; draw(input.value); list.hidden = false; });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); act = (act + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length); draw(input.value); list.querySelector('.act')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[act]); }
    else if (e.key === 'Escape') { close(); input.blur(); }
  });
  list.addEventListener('mousedown', (e) => { const d = e.target.closest('[data-k]'); if (d) { e.preventDefault(); pick(shown[+d.dataset.k]); } });
  input.addEventListener('blur', () => setTimeout(close, 120));
  close();
  return { set(newItems, value) { items = newItems; if (value !== undefined) cur = value; if (list.hidden) close(); else draw(input.value); }, value: () => cur };
};
