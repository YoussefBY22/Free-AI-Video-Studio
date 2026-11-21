// Dictée vocale locale : addDictee(textarea) ajoute un bouton micro sous n'importe quel champ de texte.
// Le son est enregistré dans la page (MediaRecorder), envoyé à /api/dictee et transcrit par Whisper sur le PC (0 token).
function addDictee(ta) {
  const bar = document.createElement('div');
  bar.className = 'dicteeBar'; bar.style.cssText = 'display:flex;align-items:center;gap:8px;margin:4px 0';
  const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = '🎙 Dicter'; btn.title = 'Parle, puis reclique pour arrêter : le texte est écrit à l\'endroit du curseur';
  const msg = document.createElement('span'); msg.className = 'hint'; msg.style.margin = '0';
  bar.append(btn, msg); ta.insertAdjacentElement('afterend', bar);
  let mr = null, chunks = [], t0 = 0, tick = null, busy = false, pos = [0, 0];
  const say = (m, err) => { msg.textContent = m; msg.style.color = err ? '#ff9b9b' : ''; };
  async function send(blob, ext) {
    busy = true; btn.disabled = true; btn.textContent = '🎙 Dicter';
    const t = Date.now(), timer = setInterval(() => say(`Transcription sur ton PC · 0 token… ${Math.round((Date.now() - t) / 1000)} s (la première fois, compte une dizaine de secondes)`), 500);
    try {
      const r = await fetch('/api/dictee?ext=' + ext, { method: 'POST', body: blob });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Erreur');
      const txt = (j.text || '').trim();
      if (!txt) say('Rien compris : réessaie en parlant plus fort ou plus près du micro.', true);
      else {
        const v = ta.value, [a, b] = pos, pre = v.slice(0, a), post = v.slice(b);
        const ins = (pre && !/\s$/.test(pre) ? ' ' : '') + txt + (post && !/^\s/.test(post) ? ' ' : '');
        ta.value = pre + ins + post; ta.selectionStart = ta.selectionEnd = a + ins.length; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.focus();
        say(`Texte ajouté (langue ${j.language}, ${j.seconds} s sur ton PC, 0 token).`);
      }
    } catch (e) { say('Erreur : ' + e.message, true); }
    clearInterval(timer); busy = false; btn.disabled = false;
  }
  btn.onclick = async () => {
    if (busy) return;
    if (mr) { mr.stop(); return; }
    pos = [ta.selectionStart ?? ta.value.length, ta.selectionEnd ?? ta.value.length];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true } });
      mr = new MediaRecorder(stream); chunks = []; t0 = Date.now();
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = () => { stream.getTracks().forEach((x) => x.stop()); clearInterval(tick); const type = mr.mimeType; mr = null; btn.classList.remove('main'); send(new Blob(chunks, { type }), /ogg/.test(type) ? 'ogg' : /mp4/.test(type) ? 'm4a' : 'webm'); };
      mr.start(); btn.textContent = '■ Arrêter'; btn.classList.add('main');
      tick = setInterval(() => say(`J'écoute… ${Math.round((Date.now() - t0) / 1000)} s (reclique pour arrêter)`), 300); say('J\'écoute…');
    } catch (e) { say('Micro indisponible (' + e.message + '). Autorise le micro pour cette page.', true); }
  };
  return bar;
}
