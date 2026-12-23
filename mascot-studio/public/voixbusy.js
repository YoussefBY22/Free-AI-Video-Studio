// Barre « fabrication en cours » + bouton Annuler, commune aux pages Créer un vocal et Jeu des voix.
// Elle n'apparaît que quand le PC fabrique une voix ; « Annuler » arrête la voix en cours et vide la file d'attente.
(() => {
  const css = document.createElement('style');
  css.textContent = `#vbBusy{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:12px;background:var(--ctl);border:1px solid var(--accent);border-radius:12px;padding:10px 14px;margin:12px 0}
#vbBusy[hidden]{display:none}#vbBusy .t{flex:1;font-size:13.5px}
#vbBusy button{background:#3a1d1d;border-color:#7a2e2e;color:#ffb4b4}html.light #vbBusy button{background:#fde8e8;border-color:#f3b4b4;color:#a11}`;
  document.head.appendChild(css);
  const bar = document.createElement('div');
  bar.id = 'vbBusy'; bar.hidden = true;
  bar.innerHTML = '<span class="t"></span><button type="button">Annuler</button>';
  const main = document.querySelector('main') || document.body;
  main.insertBefore(bar, main.querySelector('.subtabs')?.nextSibling || main.firstChild);
  let t = 0;
  async function poll() {
    clearTimeout(t);
    let s = null; try { s = await (await fetch('/api/voix/file')).json(); } catch {}
    const busy = s && (s.running || s.waiting || s.prep?.state === 'running');
    bar.hidden = !busy;
    if (busy) bar.querySelector('.t').textContent = s.prep?.state === 'running' ? `${s.prep.step} : ${s.prep.done} / ${s.prep.total || '…'}` : `Fabrication d'une voix sur ton PC${s.waiting ? ` · ${s.waiting} en attente` : ''}`;
    t = setTimeout(poll, busy ? 2000 : 6000);
  }
  bar.querySelector('button').onclick = async () => {
    try { await fetch('/api/voix/annuler', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); } catch {}
    bar.querySelector('.t').textContent = 'Arrêté.'; setTimeout(poll, 800);
  };
  window.vbBusyPoll = () => setTimeout(poll, 500);   // à appeler juste après le lancement d'une fabrication
  poll();
})();
