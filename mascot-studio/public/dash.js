// Tableau de bord (Accueil), refait le 23/12/2026 sur le modèle de la Trésorerie :
// cartes de chiffres avec variation, courbe d'évolution à dégradé, répartitions, « à faire », vidéos récentes.
// 0 token : toutes les données sont déjà sur le PC.
(async () => {
  const { esc, icon, k } = UI, $ = (id) => document.getElementById(id);
  const DAY = 864e5, day0 = (t) => new Date(new Date(t).toDateString()).getTime(), today = day0(Date.now());
  const get = (u, d) => fetch(u).then((r) => r.json()).catch(() => d);
  const [lib, dsh, ch, pub, pend] = await Promise.all([get('/api/lib/mascot', []), get('/api/lib/dashboard', { usage: [], tips: [], disk: {} }), get('/api/chan/state', { channels: [] }), get('/api/pub/state', { items: [] }), get('/api/requests/pending', { total: 0, videos: [] })]);
  const chans = ch.channels || [], cname = Object.fromEntries(chans.map((c) => [c.id, c.name]));
  // une vidéo sans étiquette de chaîne est rattachée par le videos.json de sa chaîne (page Bible)
  const bibles = await Promise.all(chans.map((c) => get('/api/bible/state?id=' + c.id, null)));
  bibles.forEach((b, i) => (b?.videos || []).forEach((v) => { const p = lib.find((x) => x.id === v.id); if (p && !p.channel) p.channel = chans[i].id; }));
  // conso : vidéos présentes, clips et vidéos mises à la corbeille (la conso ne disparaît pas avec la vidéo)
  const UE = (dsh.usage || []).filter((u) => u.at).map((u) => ({ id: u.id, kind: u.kind, deleted: !!u.deleted, title: u.name, usage: u }));
  Conso.markEstimates(UE.map((e) => e.usage));
  const tok = (u) => Conso.tokens(u) || 0, wk = (u) => Conso.points(u?.weekly) ?? (Conso.points(u?.five_hour) || 0) * 0.15, fv = (u) => Conso.points(u?.five_hour) || 0;
  const firstDay = day0(Math.min(...lib.map((p) => p.created).filter(Boolean), ...UE.map((e) => +new Date(e.usage.at)), Date.now()));
  let period = +(localStorage.getItem('dash-period3') ?? 30), metric = localStorage.getItem('dash-metric') || 'videos', pick = null;

  const span = () => period || Math.max(7, Math.round((today - firstDay) / DAY) + 1);
  // série par jour, se terminant aujourd'hui ; offset = périodes en arrière (pour la variation)
  function series(n, list, dateOf, valOf, offset = 0) {
    const a = Array(n).fill(0), end = today - offset * n * DAY;
    for (const x of list) { const t = dateOf(x); if (!t) continue; const i = n - 1 - Math.round((end - day0(t)) / DAY); if (i >= 0 && i < n) a[i] += valOf(x) || 0; }
    return a;
  }
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  const fr1 = (n) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  const thumbOf = (p) => (p.renders || []).some((r) => r.cover) ? `<img src="/output/${encodeURIComponent(p.id)}/cover.jpg" alt="" loading="lazy">` : p.videos?.[0] ? `<video src="${esc(p.videos[0].url)}#t=0.5" muted preload="metadata"></video>` : '';
  const finished = new Set(lib.filter((p) => (p.videos || []).some((v) => /_final\.mp4$/.test(v.name))).map((p) => p.id));
  const inPub = new Set((pub.items || []).map((i) => i.project));

  function draw() {
    const n = span(), libT = (p) => p.created, useT = (e) => e.usage.at;
    const vids = series(n, lib, libT, () => 1), vidsB = series(n, lib, libT, () => 1, 1);
    const toks = series(n, UE, useT, (e) => tok(e.usage)), weeks = series(n, UE, useT, (e) => wk(e.usage)), weeksB = series(n, UE, useT, (e) => wk(e.usage), 1);
    const perTxt = period ? `${period} derniers jours` : `depuis le ${UI.dshort(firstDay)}`, vsTxt = period ? `vs ${period} j avant` : '';
    const drafts = (pub.items || []).filter((i) => i.state === 'draft').length, sent = (pub.items || []).filter((i) => i.state === 'sent').length;
    const ready = [...finished].filter((id) => !inPub.has(id)).length;
    const views = chans.reduce((s, c) => s + (c.m?.views || 0), 0), subs = chans.reduce((s, c) => s + (c.m?.subs || 0), 0), anyStats = chans.some((c) => c.m?.views != null);

    // ----- en-tête -----
    $('dHead').innerHTML = UI.pageHead({
      title: 'Tableau de bord', meta: esc(UI.dlong(Date.now()).replace(/^./, (c) => c.toUpperCase())),
      help: 'Ce qui se passe dans le studio : vidéos fabriquées, publications, consommation de Claude et vues des chaînes. Les flèches comparent la période choisie à la période d’avant.',
      actions: `<div class="segbtn" id="dPer">${[[7, '7 j'], [30, '30 j'], [90, '90 j'], [0, 'Tout']].map(([d, l]) => `<button data-p="${d}" class="${d === period ? 'on' : ''}">${l}</button>`).join('')}</div><a href="/mascotte"><button class="main">${icon('plus')}Nouvelle vidéo</button></a>`,
    });
    $('dPer').onclick = (e) => { const b = e.target.closest('[data-p]'); if (!b) return; period = +b.dataset.p; localStorage.setItem('dash-period3', period); pick = null; draw(); };

    // ----- cartes de chiffres -----
    const w = sum(weeks);
    $('dStats').innerHTML = [
      UI.stat({ label: 'Vidéos fabriquées', value: k(sum(vids)), variation: period ? UI.variation(sum(vids), sum(vidsB), vsTxt) : null, hint: perTxt, main: true, ic: 'film', href: '/mascotte' }),
      UI.stat({ label: 'À publier', value: String(drafts + ready), hint: `${drafts} à valider · ${ready} pas encore en file`, ic: 'send', href: '/publier', help: 'Publications à valider dans la file, plus les vidéos finies (rendu final) qui ne sont dans aucune publication.' }),
      UI.stat({ label: 'Conso Claude', value: fr1(w) + ' %', unit: 'semaine', variation: period ? UI.variation(Math.round(w * 10), Math.round(sum(weeksB) * 10), vsTxt, true) : null, hint: k(sum(toks)) + ' tokens', ic: 'bolt', help: 'Points de la limite hebdomadaire de ton abonnement utilisés sur la période (estimés quand seul le chiffre des 5 h est connu). Fabriquer sur ton PC ne coûte rien : seuls les scripts écrits par Claude comptent.' }),
      UI.stat({ label: 'Vues des chaînes', value: anyStats ? k(views) : '—', hint: anyStats ? `${k(subs)} abonnés · ${sent} publiée${sent > 1 ? 's' : ''}` : 'Pas encore relevées', ic: 'eye', href: '/chaines' }),
    ].join('');

    // ----- courbe d'évolution -----
    const M = { videos: ['Vidéos fabriquées', vids, (v) => k(v), 'var(--accent)', 'vidéo(s)', `${k(sum(vids))}<small>vidéos</small>`], tokens: ['Tokens Claude', toks, (v) => k(v), 'var(--tok)', 'tokens', `${k(sum(toks))}<small>tokens</small>`] }[metric];
    $('dCurve').innerHTML = `<div class="ch"><div><h2>Évolution ${UI.aide('Survole la courbe pour lire un jour, clique pour voir ce qui a été fait ce jour-là.')}</h2><p>${esc(M[0])} par jour · ${perTxt}</p></div>
      <div class="segbtn" id="dMet">${[['videos', 'Vidéos'], ['tokens', 'Tokens']].map(([m, l]) => `<button data-m="${m}" class="${m === metric ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="big"><b>${M[5]}</b>${metric === 'videos' && period ? `<span class="stat-f">${(() => { const v = UI.variation(sum(vids), sum(vidsB), vsTxt); return v ? `<span class="var ${v.sens}">${v.valeur}</span><span>${esc(v.libelle)}</span>` : ''; })()}</span>` : ''}</div><div id="dArea"></div>`;
    $('dMet').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; metric = b.dataset.m; localStorage.setItem('dash-metric', metric); draw(); };
    const pts = M[1].map((v, i) => { const t = today - (n - 1 - i) * DAY; return { v, label: UI.dshort(t), tip: UI.dlong(t) }; });
    UI.area($('dArea'), pts, { h: 240, fmt: M[2], color: M[3], unit: M[4], name: M[0], onPick: (i) => { pick = today - (n - 1 - i) * DAY; dayDetail(); } });

    // ----- vidéos par chaîne -----
    const byCh = {}; for (const p of lib) { const key = p.channel && cname[p.channel] ? p.channel : ''; byCh[key] = (byCh[key] || 0) + 1; }
    const parts = Object.entries(byCh).map(([id, v]) => ({ label: id ? cname[id] : 'Sans chaîne', v, rest: !id, href: id ? '/chaines/' + id : '' }));
    const byStyle = {}; const SN = { stick: 'Stickman', blocks: 'Blocs 3D', motion: 'Motion design', board: 'Tableau blanc', toon: 'Cartoon', story: 'Histoire', silent: 'Film muet', silent2: 'Film muet 2', pixel: 'Jeu pixel', diorama: 'Diorama', cine: 'Cinéma 3D', cinema: 'Cinéma' };
    for (const p of lib) { const s = SN[p.style] || p.style || 'Autre'; byStyle[s] = (byStyle[s] || 0) + 1; }
    $('dChan').innerHTML = `<div class="ch"><div><h2>Vidéos par chaîne</h2><p>${lib.length} vidéos au total</p></div><a class="lnk" href="/chaines">Chaînes ${icon('right', 12)}</a></div>${UI.repartition(parts, { empty: 'Pas encore de vidéo' })}
      <div class="ch" style="margin:24px 0 16px"><div><h2>Par style</h2></div></div>${UI.repartition(Object.entries(byStyle).map(([label, v]) => ({ label, v })), { max: 4 })}`;
    $('dChan').querySelectorAll('[data-href]').forEach((li) => { li.onclick = () => { location.href = li.dataset.href; }; });

    // ----- à faire -----
    const todo = [];
    if (drafts) todo.push(['/publier#queue', 'send', drafts > 1 ? 'Publications à valider' : 'Publication à valider', drafts, true]);
    if (ready) todo.push(['/publier#new', 'film', ready > 1 ? 'Vidéos finies pas encore en file' : 'Vidéo finie pas encore en file', ready]);
    if (pend.total) todo.push([`/mascotte?v=${encodeURIComponent(pend.videos[0]?.id || '')}`, 'edit', 'Demandes en attente pour Claude', pend.total, false, 'Dis à Claude « traite mes demandes » à ta prochaine session (tokens).']);
    const used = dsh.disk?.total ? 100 * (1 - dsh.disk.free / dsh.disk.total) : 0;
    if (used > 90) todo.push(['#dDisk', 'alert', 'Disque presque plein', Math.round(used) + ' %', true]);
    const noStats = chans.filter((c) => c.status && c.status.ok === false).length;
    if (noStats) todo.push(['/chaines', 'tv', noStats > 1 ? 'Chaînes sans relevé de vues' : 'Chaîne sans relevé de vues', noStats]);
    $('dTodo').innerHTML = `<div class="ch"><h2>À faire</h2></div><ul class="todo">${todo.length ? todo.map(([h, ic, l, v, grave, help]) => `<li><a href="${h}" class="${grave ? 'grave' : ''}">${icon(ic, 16)}<span>${esc(l)}${help ? ' ' + UI.aide(help, 13) : ''}</span><b>${esc(String(v))}</b></a></li>`).join('') : `<li class="ok">${icon('check', 16)}Rien en attente</li>`}</ul>
      ${(dsh.tips || []).length ? `<p class="mute" style="font-size:12.5px;margin:12px 0 0;display:flex;gap:6px;align-items:center">Conseils ${UI.aide((dsh.tips || []).map((t) => t.text).join(' · '))}</p>` : ''}`;

    // ----- vues par chaîne -----
    $('dViews').innerHTML = `<div class="ch"><div><h2>Vues par chaîne</h2><p>${anyStats ? 'Relevé du jour' : 'Relevé automatique une fois par jour'}</p></div><a class="lnk" href="/chaines">Détail ${icon('right', 12)}</a></div>`
      + (anyStats ? UI.hbars(chans.map((c) => ({ label: c.name, v: c.m?.views ?? null })).sort((a, b) => (b.v || 0) - (a.v || 0)))
        : `<div class="chart-empty" style="flex-direction:column;gap:12px">Aucune vue relevée pour l'instant.<a href="/chaines"><button class="sm">Voir les chaînes</button></a></div>`);

    // ----- disque -----
    const d = dsh.disk || {};
    $('dDisk').innerHTML = `<div class="ch"><div><h2>Espace disque</h2><p>${UI.size(d.free || 0)} libres sur ${UI.size(d.total || 0)}</p></div>${UI.more([UI.mi('data-open="mascot"', 'folder', 'Dossier des vidéos'), UI.mi('data-open="sounds"', 'folder', 'Dossier des sons'), UI.mi('data-open="extras"', 'folder', 'Dossier intro / outro'), UI.mi('data-open="trash"', 'trash', 'Corbeille du studio')], 'Ouvrir un dossier')}</div>
      <div class="disk-top"><span class="mute">Disque utilisé</span><b${used > 90 ? ' style="color:var(--err)"' : ''}>${Math.round(used)} %</b></div>${UI.progress(used, 100, used > 90)}
      <div style="margin-top:20px">${UI.repartition([{ label: 'Vidéos animées', v: d.mascot || 0 }, { label: 'Clipping', v: d.clip || 0 }, { label: 'Corbeille', v: d.trash || 0 }, { label: 'Cache des voix', v: d.cache || 0 }, { label: 'Sons', v: d.sounds || 0 }], { fmt: UI.size })}</div>`;

    // ----- vidéos récentes -----
    const recent = [...lib].sort((a, b) => b.created - a.created).slice(0, 6);
    $('dRecent').innerHTML = `<div class="ch"><div><h2>Vidéos récentes</h2></div><a class="lnk" href="/mascotte">Toutes ${icon('right', 12)}</a></div>
      ${recent.length ? `<div class="rec">${recent.map((p) => `<a href="/mascotte?v=${encodeURIComponent(p.id)}"><div class="th">${thumbOf(p)}</div><span class="t">${esc(p.title)}</span><span class="m">${p.channel && cname[p.channel] ? esc(cname[p.channel]) : esc(SN[p.style] || p.style || '')} · ${Math.round(p.duration || 0)} s</span></a>`).join('')}</div>` : '<div class="empty">Pas encore de vidéo.</div>'}`;

    // ----- historique de la conso -----
    hist();
    if (pick != null) dayDetail(); else $('dDay').hidden = true;
  }

  function dayDetail() {
    const box = $('dDay'), made = lib.filter((p) => day0(p.created) === pick), used = UE.filter((e) => day0(e.usage.at) === pick);
    const tt = used.reduce((s, e) => s + tok(e.usage), 0), ww = used.reduce((s, e) => s + wk(e.usage), 0);
    box.hidden = false;
    box.innerHTML = `<div class="ch"><div><h2>${esc(UI.dlong(pick).replace(/^./, (c) => c.toUpperCase()))}</h2><p>${made.length} vidéo${made.length > 1 ? 's' : ''} fabriquée${made.length > 1 ? 's' : ''} · ${used.length ? `Claude : ${k(tt)} tokens, ${fr1(ww)} % de la semaine` : '0 token'}</p></div><button class="ibtn" id="dDayX" aria-label="Fermer">${icon('x', 16)}</button></div>
      <div class="detail-list">${[...made.map((p) => `<a href="/mascotte?v=${encodeURIComponent(p.id)}"><span>${esc(p.title)}</span><span class="mute num">${UI.hm(p.created)}</span>${Conso.html(p.usage, p.script_by)}</a>`),
        ...used.filter((e) => !made.some((p) => p.id === e.id)).map((e) => `<div class="dl"><span>${esc(e.title)}${e.deleted ? ' <span class="faint">(à la corbeille)</span>' : ''}</span><span class="mute num">${UI.hm(e.usage.at)}</span>${Conso.html(e.usage, 'Claude')}</div>`)].join('') || '<div class="empty">Rien ce jour-là.</div>'}</div>`;
    $('dDayX').onclick = () => { pick = null; box.hidden = true; };
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  let hq = '';
  function hist() {
    const box = $('dHist'), wasOpen = box.querySelector('details')?.open;
    const us = [...UE].sort((a, b) => new Date(b.usage.at) - new Date(a.usage.at));
    const rows = us.filter((e) => !hq || (e.title + ' ' + e.kind).toLowerCase().includes(hq.toLowerCase()));
    box.innerHTML = `<details${wasOpen ? ' open' : ''}><summary>${icon('down', 16)}Historique de la consommation <span class="n">${us.length}</span> ${UI.aide('Chaque travail confié à Claude, avec ce qu’il a coûté. Le reste tourne sur ton PC (0 token). « Estimation » = conso d’un lot partagée entre ses vidéos.')}</summary>
      <div class="toolbar" style="margin:16px 0 8px"><input type="search" id="hq" placeholder="Chercher une vidéo" value="${esc(hq)}"><span class="count">${rows.length} / ${us.length}</span></div>
      <div class="tblWrap"><table class="tbl"><thead><tr><th>Date</th><th>Type</th><th>Vidéo</th><th>Consommation</th></tr></thead><tbody>${rows.slice(0, 100).map((e) => `<tr><td class="mute">${new Date(e.usage.at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(e.kind)}</td><td style="white-space:normal;min-width:180px">${esc(e.title)}${e.deleted ? ' <span class="faint">(corbeille)</span>' : ''}</td><td style="white-space:normal;min-width:220px">${Conso.html(e.usage, 'Claude')}</td></tr>`).join('')}</tbody></table></div></details>`;
    const q = $('hq'); q.oninput = () => { hq = q.value; const pos = q.selectionStart; hist(); const n = $('hq'); n.focus(); n.setSelectionRange(pos, pos); };
  }

  document.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]'); if (!b) return;
    const kind = b.dataset.open;
    fetch('/api/lib/reveal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(kind === 'mascot' ? { kind, id: lib[0]?.id || '' } : { kind }) });
  });
  draw();
})();
