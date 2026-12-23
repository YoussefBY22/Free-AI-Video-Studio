// Consommation Claude d'une vidéo, écrite de la même façon sur toutes les pages (bibliothèque, Modifier, Bible de chaîne).
// u = contenu de output/<id>/usage.json (ou champ conso de videos.json) ; by = qui a écrit le script (toi, auto, Claude).
(() => {
  const tok = (u) => u?.tokens?.total ?? ((u?.tokens?.input || 0) + (u?.tokens?.output || 0));
  const pts = (w) => (w && w.before != null && w.after != null ? w.after - w.before : null);
  const k = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' k' : String(n));
  const sign = (n) => (n >= 0 ? '+' : '') + n;
  const claudeWorked = (u) => u && (String(u.by || '').toLowerCase() !== 'toi') && tok(u) > 0;
  window.Conso = {
    tokens: tok, points: pts,
    // { kind: 'claude' | 'main' | 'inconnu', text, title }
    of(u, by) {
      if (u && claudeWorked(u)) {
        const f = pts(u.five_hour), w0 = pts(u.weekly);
        // semaine : la valeur relevée si elle existe, sinon estimée (1 point des 5 h ≈ 0,15 point de la semaine)
        const w = w0 != null ? w0 : f != null ? Math.round(f * 15) / 100 : null;
        const est = u.estimated || u._est;
        const fr = (n) => (n >= 0 ? '+' : '') + String(Math.round(n * 10) / 10).replace('.', ',');
        const text = f != null || w != null
          ? (est ? 'Estimation · ' : '') + [f != null && `5 h : ${fr(f)} %`, w != null && `semaine : ${fr(w)} %`, `${k(tok(u))} tokens`].filter(Boolean).join(' · ')
          : `${k(tok(u))} tokens · % non relevés (mesure faite sans les limites)`;
        const title = [est && 'Estimation : conso d’un lot répartie à parts égales entre ses vidéos (pas mesurée vidéo par vidéo)', f != null && w0 == null && 'Semaine estimée : 1 point des 5 h ≈ 0,15 point de la semaine', u.model && 'Modèle : ' + u.model, u.at && 'Mesuré le ' + new Date(u.at).toLocaleDateString('fr-FR'), ...(u.activities || []).map((a) => `${a.label} : ${k(a.tokens || 0)} tokens`)].filter(Boolean).join(' · ');
        return { kind: 'claude', text, title };
      }
      if (u || (by && by !== 'Claude' && by !== 'inconnu')) return { kind: 'main', text: '0 token : faite sur ton PC, sans Claude', title: 'Aucune étape confiée à Claude' };
      return { kind: 'inconnu', text: 'Conso non mesurée pour cette vidéo', title: "Aucun fichier usage.json : la consommation de Claude n'a pas été relevée pour cette vidéo" };
    },
    html(u, by) { const c = this.of(u, by); const esc = (s) => String(s).replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x])); return `<span class="conso ${c.kind}" title="${esc(c.title)}">${esc(c.text)}</span>`; },
    // total et moyenne sur une liste d'usages (seules les vidéos mesurées comptent dans la moyenne)
    sum(list) {
      const m = list.filter(claudeWorked), s = { videos: m.length, tokens: 0, five: 0, week: 0 };
      for (const u of m) { s.tokens += tok(u); s.five += pts(u.five_hour) || 0; s.week += pts(u.weekly) ?? (pts(u.five_hour) != null ? pts(u.five_hour) * 0.15 : 0); }
      return s;
    },
    k,
    fr: (n) => (n >= 0 ? '+' : '') + String(Math.round(n * 10) / 10).replace('.', ','),
    // repère les conso d'un lot partagées à parts égales : au moins 3 vidéos, même total, mesurées à moins de 5 min d'écart
    markEstimates(list) {
      const g = {};
      for (const u of list) if (u && u.at && tok(u)) (g[tok(u)] = g[tok(u)] || []).push(u);
      for (const arr of Object.values(g)) if (arr.length >= 3) { const t = arr.map((u) => +new Date(u.at)); if (Math.max(...t) - Math.min(...t) < 300000) arr.forEach((u) => { u._est = true; }); }
      return list;
    },
  };
})();
